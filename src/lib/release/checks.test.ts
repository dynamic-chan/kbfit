import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import {
  checkAdMobAppIds,
  checkAdUnitIds,
  checkBlockedPermissions,
  checkDevOnlyEnv,
  checkExpoIapPinned,
  checkPackageName,
  checkPlayProductId,
  checkPrivacyPolicyUrl,
  checkReleaseSigning,
  checkVersions,
  hasBlocker,
  runReleaseChecks,
} from './checks.ts';

const REAL_APP_ID = 'ca-app-pub-1234567890123456~1234567890';
const REAL_BANNER = 'ca-app-pub-1234567890123456/1111111111';
const REAL_REWARDED = 'ca-app-pub-1234567890123456/2222222222';
const TEST_BANNER = 'ca-app-pub-3940256099942544/6300978111';

function goodAppJson(): Record<string, unknown> {
  return {
    expo: {
      version: '1.0.0',
      android: {
        package: 'com.acme.kbfit',
        versionCode: 3,
        blockedPermissions: ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
      },
      plugins: ['expo-router', ['react-native-google-mobile-ads', { androidAppId: REAL_APP_ID }]],
    },
    'react-native-google-mobile-ads': { android_app_id: REAL_APP_ID },
  };
}

function goodEnv(): Record<string, string | undefined> {
  return {
    EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID: REAL_BANNER,
    EXPO_PUBLIC_ADMOB_REWARDED_UNIT_ID: REAL_REWARDED,
    EXPO_PUBLIC_PRIVACY_POLICY_URL: 'https://kbfit.example.org/privacy',
    EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID: 'kbfit_premium_unlock',
  };
}

const GOOD_PKG = { dependencies: { 'expo-iap': '6.0.2' } };

const GRADLE_DEBUG = `
android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}
`;

test('a) com.example 패키지는 blocker, 실제 패키지는 통과', () => {
  const bad = checkPackageName({ expo: { android: { package: 'com.example.kbfit' } } });
  assert.equal(bad.ok, false);
  assert.equal(bad.severity, 'blocker');
  assert.equal(checkPackageName({ expo: { android: { package: 'COM.Example.app' } } }).ok, false);
  assert.equal(checkPackageName({ expo: { android: {} } }).ok, false);
  assert.equal(checkPackageName({}).ok, false);
  assert.equal(checkPackageName(goodAppJson()).ok, true);
  assert.equal(checkPackageName({ expo: { android: { package: 'com.examplecorp.kbfit' } } }).ok, true);
});

test('b) 광고 단위 ID: 없음/형식 오류/테스트 ID 는 blocker', () => {
  assert.equal(checkAdUnitIds(goodEnv()).ok, true);
  assert.equal(checkAdUnitIds(goodEnv()).severity, 'blocker');

  const noBanner = { ...goodEnv(), EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID: undefined };
  const r1 = checkAdUnitIds(noBanner);
  assert.equal(r1.ok, false);
  assert.match(r1.message, /BANNER/);

  const noRewarded = { ...goodEnv(), EXPO_PUBLIC_ADMOB_REWARDED_UNIT_ID: '   ' };
  const r2 = checkAdUnitIds(noRewarded);
  assert.equal(r2.ok, false);
  assert.match(r2.message, /REWARDED/);

  const badFormat = { ...goodEnv(), EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID: 'ca-app-pub-123/456' };
  const r3 = checkAdUnitIds(badFormat);
  assert.equal(r3.ok, false);
  assert.match(r3.message, /형식/);

  const testId = { ...goodEnv(), EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID: TEST_BANNER };
  const r4 = checkAdUnitIds(testId);
  assert.equal(r4.ok, false);
  assert.match(r4.message, /테스트/);

  // 앞뒤 공백은 앱과 같이 제거해서 판정한다
  assert.equal(checkAdUnitIds({ ...goodEnv(), EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID: `  ${REAL_BANNER}  ` }).ok, true);
});

test('c) AdMob 앱 ID: 테스트/없음/형식 오류는 blocker, 두 곳 모두 실제 값이면 통과', () => {
  assert.equal(checkAdMobAppIds(goodAppJson()).ok, true);

  const testPlugin = goodAppJson();
  (testPlugin.expo as { plugins: unknown[] }).plugins = [['react-native-google-mobile-ads', { androidAppId: 'ca-app-pub-3940256099942544~3347511713' }]];
  const r1 = checkAdMobAppIds(testPlugin);
  assert.equal(r1.ok, false);
  assert.equal(r1.severity, 'blocker');
  assert.match(r1.message, /androidAppId/);

  const testTop = goodAppJson();
  testTop['react-native-google-mobile-ads'] = { android_app_id: 'ca-app-pub-3940256099942544~3347511713' };
  const r2 = checkAdMobAppIds(testTop);
  assert.equal(r2.ok, false);
  assert.match(r2.message, /android_app_id/);

  const noTop = goodAppJson();
  delete noTop['react-native-google-mobile-ads'];
  assert.equal(checkAdMobAppIds(noTop).ok, false);

  const noPlugin = goodAppJson();
  (noPlugin.expo as { plugins: unknown[] }).plugins = ['expo-router'];
  assert.equal(checkAdMobAppIds(noPlugin).ok, false);

  const badFormat = goodAppJson();
  badFormat['react-native-google-mobile-ads'] = { android_app_id: 'not-an-id' };
  assert.equal(checkAdMobAppIds(badFormat).ok, false);

  assert.equal(checkAdMobAppIds(null).ok, false);
});

test('d) 방침 URL: 없음/http/잘못된 값은 blocker, https 는 통과', () => {
  assert.equal(checkPrivacyPolicyUrl(goodEnv()).ok, true);
  assert.equal(checkPrivacyPolicyUrl(goodEnv()).severity, 'blocker');
  assert.equal(checkPrivacyPolicyUrl({}).ok, false);
  assert.equal(checkPrivacyPolicyUrl({ EXPO_PUBLIC_PRIVACY_POLICY_URL: '' }).ok, false);
  assert.equal(checkPrivacyPolicyUrl({ EXPO_PUBLIC_PRIVACY_POLICY_URL: 'http://kbfit.example.org/p' }).ok, false);
  assert.equal(checkPrivacyPolicyUrl({ EXPO_PUBLIC_PRIVACY_POLICY_URL: 'javascript:alert(1)' }).ok, false);
  assert.equal(checkPrivacyPolicyUrl({ EXPO_PUBLIC_PRIVACY_POLICY_URL: 'https://localhost/p' }).ok, false);
  assert.equal(checkPrivacyPolicyUrl({ EXPO_PUBLIC_PRIVACY_POLICY_URL: 'https://192.168.0.1/p' }).ok, false);
});

test('e) Play 상품 ID: 미설정/형식 오류는 warning, 지정하면 통과', () => {
  const unset = checkPlayProductId({});
  assert.equal(unset.ok, false);
  assert.equal(unset.severity, 'warning');
  assert.match(unset.message, /kbfit_premium/);
  assert.equal(checkPlayProductId({ EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID: 'Bad Id!' }).ok, false);
  assert.equal(checkPlayProductId({ EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID: 'kbfit_premium_unlock' }).ok, true);
});

test('f) expo-iap: 고정 버전만 통과, ^/~ 또는 없음은 warning', () => {
  assert.equal(checkExpoIapPinned(GOOD_PKG).ok, true);
  const caret = checkExpoIapPinned({ dependencies: { 'expo-iap': '^6.0.2' } });
  assert.equal(caret.ok, false);
  assert.equal(caret.severity, 'warning');
  assert.equal(checkExpoIapPinned({ dependencies: { 'expo-iap': '~6.0.2' } }).ok, false);
  assert.equal(checkExpoIapPinned({ dependencies: { 'expo-iap': '>=6.0.0' } }).ok, false);
  assert.equal(checkExpoIapPinned({ dependencies: { 'expo-iap': 'latest' } }).ok, false);
  assert.equal(checkExpoIapPinned({ dependencies: {} }).ok, false);
  assert.equal(checkExpoIapPinned(undefined).ok, false);
  assert.equal(checkExpoIapPinned({ devDependencies: { 'expo-iap': '6.0.2-rc.1' } }).ok, true);
});

test('g) blockedPermissions: 3개가 모두 있어야 통과', () => {
  assert.equal(checkBlockedPermissions(goodAppJson()).ok, true);

  const two = goodAppJson();
  (two.expo as { android: { blockedPermissions: string[] } }).android.blockedPermissions = ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO'];
  const r = checkBlockedPermissions(two);
  assert.equal(r.ok, false);
  assert.equal(r.severity, 'blocker');
  assert.match(r.message, /SYSTEM_ALERT_WINDOW/);

  const none = goodAppJson();
  delete (none.expo as { android: Record<string, unknown> }).android.blockedPermissions;
  assert.equal(checkBlockedPermissions(none).ok, false);

  const short = goodAppJson();
  (short.expo as { android: { blockedPermissions: string[] } }).android.blockedPermissions = ['CAMERA', 'RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW'];
  assert.equal(checkBlockedPermissions(short).ok, true);

  assert.equal(checkBlockedPermissions({ expo: { android: { blockedPermissions: 'CAMERA' } } }).ok, false);
});

test('h) 개발 전용 환경 변수가 있으면 blocker (이름만 보고하고 값은 노출하지 않는다)', () => {
  assert.equal(checkDevOnlyEnv(goodEnv()).ok, true);
  assert.equal(checkDevOnlyEnv({ EXPO_PUBLIC_FAKE_BILLING: '' }).ok, true);
  for (const key of ['EXPO_PUBLIC_BILLING_IMPL', 'EXPO_PUBLIC_FAKE_BILLING', 'EXPO_PUBLIC_ADS_DEBUG_GEOGRAPHY']) {
    const r = checkDevOnlyEnv({ ...goodEnv(), [key]: 'secret-value-123' });
    assert.equal(r.ok, false, key);
    assert.equal(r.severity, 'blocker');
    assert.match(r.message, new RegExp(key));
    assert.doesNotMatch(r.message + r.evidence, /secret-value-123/);
  }
});

test('i) version / versionCode 없으면 warning, 메시지에 업로드마다 증가 안내', () => {
  assert.equal(checkVersions(goodAppJson()).ok, true);

  const noCode = checkVersions({ expo: { version: '1.0.0', android: {} } });
  assert.equal(noCode.ok, false);
  assert.equal(noCode.severity, 'warning');
  assert.match(noCode.message, /versionCode/);
  assert.match(noCode.message, /업로드마다/);

  const noVersion = checkVersions({ expo: { android: { versionCode: 2 } } });
  assert.equal(noVersion.ok, false);
  assert.match(noVersion.message, /version/);

  assert.equal(checkVersions({ expo: { version: '1.0.0', android: { versionCode: 0 } } }).ok, false);
  assert.equal(checkVersions({ expo: { version: '1.0.0', android: { versionCode: '2' } } }).ok, false);
  assert.equal(checkVersions({}).ok, false);
});

test('j) 서명: android/ 없음은 warning(미확인), debug 키는 blocker', () => {
  const missing = checkReleaseSigning(null);
  assert.equal(missing.ok, false);
  assert.equal(missing.severity, 'warning');
  assert.match(missing.message, /미확인/);

  const debug = checkReleaseSigning(GRADLE_DEBUG);
  assert.equal(debug.ok, false);
  assert.equal(debug.severity, 'blocker');
  assert.match(debug.message, /debug/);
});

test('j) 서명: 업로드 키 설정은 통과, 주석 처리된 debug 는 무시, signingConfig 없음은 blocker', () => {
  const release = GRADLE_DEBUG.replace(
    /release \{[\s\S]*?minifyEnabled false/,
    "release {\n            signingConfig signingConfigs.release\n            minifyEnabled false",
  );
  const ok = checkReleaseSigning(release);
  assert.equal(ok.ok, true);
  assert.match(ok.evidence, /signingConfigs\.release/);

  const commented = GRADLE_DEBUG.replace(
    /release \{[\s\S]*?minifyEnabled false/,
    "release {\n            // signingConfig signingConfigs.debug\n            signingConfig signingConfigs.upload\n            minifyEnabled false",
  );
  assert.equal(checkReleaseSigning(commented).ok, true);

  const none = GRADLE_DEBUG.replace(
    /release \{[\s\S]*?minifyEnabled false/,
    'release {\n            minifyEnabled false',
  );
  const r = checkReleaseSigning(none);
  assert.equal(r.ok, false);
  assert.equal(r.severity, 'blocker');

  const kts = GRADLE_DEBUG.replace(/release \{[\s\S]*?minifyEnabled false/, 'release {\n            signingConfig = signingConfigs.getByName("debug")\n            minifyEnabled false');
  assert.equal(checkReleaseSigning(kts).ok, false);

  // debug 빌드 타입의 debug 서명은 정상이다(release 블록만 본다)
  const onlyDebugType = 'buildTypes {\n debug {\n signingConfig signingConfigs.debug\n }\n release {\n signingConfig signingConfigs.upload\n }\n}';
  assert.equal(checkReleaseSigning(onlyDebugType).ok, true);

  const noBlock = checkReleaseSigning('android { }');
  assert.equal(noBlock.ok, false);
  assert.equal(noBlock.severity, 'warning');
});

test('runReleaseChecks: 모두 정상이면 blocker 없음, 현재 저장소 같은 입력이면 blocker 있음', () => {
  const goodGradle = GRADLE_DEBUG.replace(/release \{[\s\S]*?minifyEnabled false/, 'release {\n signingConfig signingConfigs.upload\n minifyEnabled false');
  const all = runReleaseChecks({ appJson: goodAppJson(), env: goodEnv(), packageJson: GOOD_PKG, buildGradleText: goodGradle });
  assert.equal(all.length, 10);
  assert.deepEqual(all.filter((r) => !r.ok), []);
  assert.equal(hasBlocker(all), false);

  const ids = new Set(all.map((r) => r.id));
  assert.equal(ids.size, all.length);

  const bad = runReleaseChecks({ appJson: goodAppJson(), env: {}, packageJson: GOOD_PKG, buildGradleText: null });
  assert.equal(hasBlocker(bad), true);

  // warning 만 있으면 blocker 가 아니다
  const warnOnly = runReleaseChecks({ appJson: goodAppJson(), env: { ...goodEnv(), EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID: undefined }, packageJson: { dependencies: { 'expo-iap': '^6.0.2' } }, buildGradleText: null });
  assert.equal(warnOnly.filter((r) => !r.ok).length, 3);
  assert.equal(hasBlocker(warnOnly), false);
});

// 프로퍼티 기반 서명(plugins/withReleaseSigning.js 적용 결과)
const pluginRequire = createRequire(import.meta.url);
const { applyReleaseSigning } = pluginRequire('../../../plugins/releaseSigning.js') as { applyReleaseSigning: (s: string) => { contents: string; status: string } };
const ALL_NAMES = ['KBFIT_UPLOAD_STORE_FILE', 'KBFIT_UPLOAD_STORE_PASSWORD', 'KBFIT_UPLOAD_KEY_ALIAS', 'KBFIT_UPLOAD_KEY_PASSWORD'];

test('j) 서명: 플러그인 적용 build.gradle 은 프로퍼티 4개가 모두 있을 때만 통과(이름만 본다)', () => {
  const applied = applyReleaseSigning(GRADLE_DEBUG);
  assert.equal(applied.status, 'applied');
  const gradle = applied.contents;

  const unchecked = checkReleaseSigning(gradle);
  assert.equal(unchecked.ok, false);
  assert.equal(unchecked.severity, 'warning');
  assert.match(unchecked.message, /미확인/);

  const none = checkReleaseSigning(gradle, { names: [], sources: ['~/.gradle/gradle.properties'] });
  assert.equal(none.ok, false);
  assert.equal(none.severity, 'blocker');
  for (const n of ALL_NAMES) assert.ok(none.message.includes(n), n);

  const some = checkReleaseSigning(gradle, { names: ALL_NAMES.slice(0, 3), sources: ['a'] });
  assert.equal(some.ok, false);
  assert.equal(some.severity, 'blocker');
  assert.ok(some.message.includes('KBFIT_UPLOAD_KEY_PASSWORD'));
  assert.equal(some.message.includes('KBFIT_UPLOAD_STORE_FILE,'), false);

  const all = checkReleaseSigning(gradle, { names: ALL_NAMES, sources: ['a', 'b'] });
  assert.equal(all.ok, true);
  assert.match(all.message, /유효성은 이 점검이 보지 않는다/);
  assert.match(all.evidence, /a, b/);
});

test('j) 서명: runReleaseChecks 는 uploadSigningProperties 를 전달한다', () => {
  const gradle = applyReleaseSigning(GRADLE_DEBUG).contents;
  const base = { appJson: goodAppJson(), env: goodEnv(), packageJson: GOOD_PKG, buildGradleText: gradle };
  assert.equal(hasBlocker(runReleaseChecks({ ...base, uploadSigningProperties: { names: [], sources: [] } })), true);
  assert.equal(hasBlocker(runReleaseChecks({ ...base, uploadSigningProperties: { names: ALL_NAMES, sources: [] } })), false);
});
