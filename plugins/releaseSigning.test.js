'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MARKER, UPLOAD_PROPERTY_NAMES, applyReleaseSigning } = require('./releaseSigning');

// expo prebuild(SDK 57) 가 만든 android/app/build.gradle 의 관련 부분을 그대로 옮긴 샘플.
const TEMPLATE = `apply plugin: "com.android.application"

def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()

react {
    // signingConfigs { fake } buildTypes { release { signingConfig signingConfigs.debug } }
    autolinkLibrariesWithApp()
}

android {
    ndkVersion rootProject.ext.ndkVersion

    namespace 'com.example.kbfit'
    defaultConfig {
        applicationId 'com.example.kbfit'
        buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL", "\\"\${findProperty('reactNativeReleaseLevel') ?: 'stable'}\\""
    }
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'
            shrinkResources enableShrinkResources.toBoolean()
        }
    }
    androidResources {
        ignoreAssetsPattern '!.svn:!.git'
    }
}

dependencies {
    implementation("com.facebook.react:react-android")
}
`;

const RELEASE_OPEN = '        release {\n            // Caution';
const RELEASE_LINE = 'signingConfig signingConfigs.debug\n            def enableShrinkResources';

function count(text, needle) {
  return text.split(needle).length - 1;
}

test('템플릿에 적용: 헤더, signingConfigs.release, 조건부 release signingConfig 가 들어간다', () => {
  const r = applyReleaseSigning(TEMPLATE);
  assert.equal(r.status, 'applied');
  assert.deepEqual(r.warnings, []);
  const out = r.contents;

  for (const name of UPLOAD_PROPERTY_NAMES) assert.ok(out.includes(name), name);
  assert.equal(count(out, MARKER), 3);

  // 헤더는 android { 앞에 있어야 한다(android 블록 안의 클로저에서 def 변수를 쓰기 때문)
  assert.ok(out.indexOf('def kbfitUploadSigning') < out.indexOf('\nandroid {'));
  // signingConfigs 안, debug 뒤에 release 설정
  const body = out.slice(out.indexOf('\nandroid {'));
  const sc = body.slice(body.indexOf('signingConfigs {'), body.indexOf('buildTypes {'));
  assert.match(sc, /debug \{[\s\S]*?\}\s*\n\s*\/\/ KBFIT_RELEASE_SIGNING[^\n]*\n\s*if \(kbfitUploadSigning\) \{\s*\n\s*release \{/);
  assert.match(sc, /storeFile file\(kbfitUploadProps\['KBFIT_UPLOAD_STORE_FILE'\]\)/);
  // buildTypes.release 만 바뀌고 debug 빌드 타입은 그대로
  const bt = body.slice(body.indexOf('buildTypes {'));
  assert.match(bt, /debug \{\s*\n\s*signingConfig signingConfigs\.debug\s*\n\s*\}/);
  assert.match(bt, /release \{[\s\S]*?signingConfig\(kbfitUploadSigning \? signingConfigs\.release : signingConfigs\.debug\)/);
  // 주석 안의 가짜 buildTypes/signingConfig 는 건드리지 않는다
  assert.ok(out.includes('// signingConfigs { fake } buildTypes { release { signingConfig signingConfigs.debug } }'));
  // 나머지 줄은 보존
  assert.ok(out.includes("// Caution! In production, you need to generate your own keystore file."));
  assert.ok(out.includes("shrinkResources enableShrinkResources.toBoolean()"));
  assert.ok(out.includes('implementation("com.facebook.react:react-android")'));
});

test('비밀값이 결과에 들어가지 않는다: 프로퍼티 이름만 있고 값/리터럴 비밀번호는 없다', () => {
  const out = applyReleaseSigning(TEMPLATE).contents;
  // 새로 추가된 줄만 본다(원문 debug 키의 'android' 비밀번호는 템플릿 기본값)
  const added = out.split('\n').filter((l) => !TEMPLATE.split('\n').includes(l)).join('\n');
  assert.doesNotMatch(added, /storePassword\s+['"]/);
  assert.doesNotMatch(added, /keyPassword\s+['"]/);
  assert.doesNotMatch(added, /\.jks|\.keystore/);
});

test('경고는 프로퍼티가 없을 때만 나가도록 release 태스크 요청 조건과 부정 조건이 있다', () => {
  const out = applyReleaseSigning(TEMPLATE).contents;
  assert.match(out, /if \(!kbfitUploadSigning && gradle\.startParameter\.taskNames\.any/);
  assert.match(out, /logger\.warn\("KBFIT WARNING: release build is signed with the DEBUG key/);
  // 프로퍼티 값은 로그에 쓰지 않고 누락된 이름 목록만 쓴다
  assert.match(out, /Missing Gradle properties: \$\{kbfitMissingUploadKeys\.join\(', '\)\}/);
  assert.doesNotMatch(out, /logger\.\w+\([^)\n]*kbfitUploadProps/);
});

test('멱등: 두 번, 세 번 적용해도 같은 결과이고 표식이 늘지 않는다', () => {
  const once = applyReleaseSigning(TEMPLATE);
  const twice = applyReleaseSigning(once.contents);
  assert.equal(twice.status, 'already-applied');
  assert.equal(twice.contents, once.contents);
  assert.deepEqual(twice.warnings, []);
  const thrice = applyReleaseSigning(twice.contents);
  assert.equal(thrice.contents, once.contents);
  assert.equal(count(thrice.contents, MARKER), 3);
  assert.equal(count(thrice.contents, 'def kbfitUploadKeys'), 1);
});

test('CRLF 템플릿은 CRLF 로 유지되고 LF 만 섞이지 않는다', () => {
  const crlf = TEMPLATE.replace(/\n/g, '\r\n');
  const r = applyReleaseSigning(crlf);
  assert.equal(r.status, 'applied');
  assert.equal(r.contents.replace(/\r\n/g, '').includes('\n'), false);
  assert.match(r.contents, /signingConfig\(kbfitUploadSigning \? signingConfigs\.release : signingConfigs\.debug\)\r\n/);
  assert.equal(applyReleaseSigning(r.contents).status, 'already-applied');
});

test('들여쓰기가 탭이어도 적용된다', () => {
  const tabs = TEMPLATE.replace(/^ {4}/gm, '\t').replace(/^ {8}/gm, '\t\t').replace(/^ {12}/gm, '\t\t\t');
  const r = applyReleaseSigning(tabs);
  assert.equal(r.status, 'applied');
  assert.match(r.contents, /\n\t {4}if \(kbfitUploadSigning\) \{/);
});

test('예상과 다른 템플릿: 던지지 않고 원문 그대로 + 경고', () => {
  const noAndroid = 'apply plugin: "com.android.application"\n';
  const noSigningConfigs = TEMPLATE.replace('    signingConfigs {\n        debug {', '    somethingElse {\n        debug {');
  const noRelease = TEMPLATE.replace(RELEASE_OPEN, RELEASE_OPEN.replace('release', 'staging'));
  const alreadyUpload = TEMPLATE.replace(RELEASE_LINE, 'signingConfig signingConfigs.upload\n            def enableShrinkResources');
  const kts = TEMPLATE.replace(RELEASE_LINE, 'signingConfig = signingConfigs.getByName("debug")\n            def enableShrinkResources');
  const unbalanced = TEMPLATE + '\nandroid {\n';

  for (const [name, text] of Object.entries({ noAndroid, noSigningConfigs, noRelease, alreadyUpload, kts })) {
    assert.notEqual(text, TEMPLATE, name);
    let r;
    assert.doesNotThrow(() => {
      r = applyReleaseSigning(text);
    }, name);
    assert.equal(r.status, 'skipped', name);
    assert.equal(r.contents, text, name);
    assert.equal(r.warnings.length, 1, name);
    assert.match(r.warnings[0], /적용하지 못했다/, name);
  }
  // 짝이 안 맞는 중괄호도 던지지 않는다
  assert.doesNotThrow(() => applyReleaseSigning(unbalanced));
  assert.doesNotThrow(() => applyReleaseSigning(''));
  assert.doesNotThrow(() => applyReleaseSigning(undefined));
  assert.equal(applyReleaseSigning(undefined).status, 'skipped');
});

test('일부만 수정하지 않는다: 실패하면 세 곳 모두 원문(표식 0개)', () => {
  const noRelease = TEMPLATE.replace(RELEASE_OPEN, RELEASE_OPEN.replace('release', 'staging'));
  assert.notEqual(noRelease, TEMPLATE);
  const r = applyReleaseSigning(noRelease);
  assert.equal(r.status, 'skipped');
  assert.equal(count(r.contents, MARKER), 0);
});
