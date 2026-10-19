// android/app/build.gradle 문자열에 릴리스 서명 설정을 끼워 넣는 순수 함수 (의존성 없음, node --test 로 테스트).
// plugins/withReleaseSigning.js 가 prebuild 때 이 함수를 호출한다.
//
// 동작: Gradle 프로퍼티 4개가 모두 있을 때만 signingConfigs.release 를 만들어 buildTypes.release 에 쓰고,
// 하나라도 없으면 지금처럼 debug 서명으로 두고 release 태스크를 요청했을 때 logger.warn 으로 경고한다.
// 비밀값(키 파일 경로, 비밀번호, 별칭)은 이 파일/저장소에 없다. 프로퍼티 이름만 있다.
'use strict';

/** 업로드 키 Gradle 프로퍼티 이름. scripts/release-check.mjs 와 src/lib/release/signing.ts 도 같은 이름을 쓴다. */
const UPLOAD_PROPERTY_NAMES = Object.freeze([
  'KBFIT_UPLOAD_STORE_FILE',
  'KBFIT_UPLOAD_STORE_PASSWORD',
  'KBFIT_UPLOAD_KEY_ALIAS',
  'KBFIT_UPLOAD_KEY_PASSWORD',
]);

/** 삽입 여부(멱등성) 판단용 표식. 삽입한 세 곳 모두에 들어간다. */
const MARKER = 'KBFIT_RELEASE_SIGNING';

/**
 * 주석과 문자열 내용을 같은 길이의 공백으로 바꾼 사본을 만든다(개행은 유지).
 * 사본에서 찾은 인덱스를 원문에 그대로 쓸 수 있다. 주석 안의 `{`/`signingConfig` 를 코드로 오인하지 않기 위함.
 * 지원: // 한 줄 주석, 블록 주석, '...' 와 "..." (백슬래시 이스케이프). 삼중 따옴표/슬래시 문자열은 다루지 않는다.
 */
function maskGradle(text) {
  const out = text.split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      let j = i;
      while (j < text.length && text[j] !== '\n') j++;
      blank(i, j);
      i = j;
    } else if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const j = end === -1 ? text.length : end + 2;
      blank(i, j);
      i = j;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch && text[j] !== '\n') {
        if (text[j] === '\\') j++;
        j++;
      }
      // 따옴표 자체는 남기고 내용만 지운다
      blank(i + 1, Math.min(j, text.length));
      i = j + 1;
    } else {
      i++;
    }
  }
  return out.join('');
}

/** masked 에서 openIdx 의 `{` 와 짝이 맞는 `}` 의 인덱스. 없으면 -1. */
function matchingBrace(masked, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < masked.length; i++) {
    if (masked[i] === '{') depth++;
    else if (masked[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * masked 의 [from, to) 범위에서 `name {` 블록을 찾는다. `.name {`(프로퍼티 접근)와 단어 중간은 제외.
 * 반환: { open, close } (각각 `{`, `}` 의 인덱스) 또는 null.
 */
function findBlock(masked, name, from, to) {
  const re = new RegExp(`(^|[^\\w.])${name}\\s*\\{`, 'g');
  re.lastIndex = from;
  const m = re.exec(masked);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  if (open >= to) return null;
  const close = matchingBrace(masked, open);
  if (close === -1 || close > to) return null;
  return { open, close };
}

function lineStartOf(text, idx) {
  return text.lastIndexOf('\n', idx - 1) + 1;
}

/** 파일 상단 helper (android { 블록 앞에 들어간다). 문자열 배열(줄 단위). */
function headerLines() {
  const names = UPLOAD_PROPERTY_NAMES.map((n) => `'${n}'`).join(', ');
  return [
    `// ${MARKER}: added by plugins/withReleaseSigning.js (expo prebuild). The upload key is NOT in the repo.`,
    '// Provide all four Gradle properties (~/.gradle/gradle.properties, $GRADLE_USER_HOME/gradle.properties, or -P) to sign release with your upload key.',
    `def kbfitUploadKeys = [${names}]`,
    'def kbfitMissingUploadKeys = kbfitUploadKeys.findAll { k -> !project.hasProperty(k) || project.property(k) == null || project.property(k).toString().trim().isEmpty() }',
    'def kbfitUploadSigning = kbfitMissingUploadKeys.isEmpty()',
    'def kbfitUploadProps = kbfitUploadSigning ? kbfitUploadKeys.collectEntries { k -> [(k): project.property(k).toString()] } : [:]',
    'if (!kbfitUploadSigning && gradle.startParameter.taskNames.any { t -> t.toString().toLowerCase().contains("release") }) {',
    '    logger.warn("")',
    '    logger.warn("=================================================================================")',
    '    logger.warn("KBFIT WARNING: release build is signed with the DEBUG key. Google Play will reject it.")',
    '    logger.warn("Missing Gradle properties: ${kbfitMissingUploadKeys.join(\', \')}")',
    '    logger.warn("Set all four KBFIT_UPLOAD_* properties to sign with your upload key (see docs/store/release-checklist.md).")',
    '    logger.warn("=================================================================================")',
    '    logger.warn("")',
    '}',
    '',
  ];
}

/** signingConfigs { } 안에 들어가는 release 설정 (줄 단위, 들여쓰기 제외). */
function signingConfigLines() {
  return [
    `// ${MARKER}: values come from Gradle properties, never from the repo`,
    'if (kbfitUploadSigning) {',
    '    release {',
    "        storeFile file(kbfitUploadProps['KBFIT_UPLOAD_STORE_FILE'])",
    "        storePassword kbfitUploadProps['KBFIT_UPLOAD_STORE_PASSWORD']",
    "        keyAlias kbfitUploadProps['KBFIT_UPLOAD_KEY_ALIAS']",
    "        keyPassword kbfitUploadProps['KBFIT_UPLOAD_KEY_PASSWORD']",
    '    }',
    '}',
  ];
}

/**
 * build.gradle 문자열에 릴리스 서명 설정을 적용한다.
 * 반환: { contents, status: 'applied' | 'already-applied' | 'skipped', warnings: string[] }
 * - 이미 적용돼 있으면(표식 존재) 원문을 그대로 돌려준다(멱등).
 * - 예상과 다른 템플릿이면 던지지 않고 원문 그대로 + warnings 를 돌려준다(전부 아니면 전무: 일부만 수정하지 않는다).
 */
function applyReleaseSigning(source) {
  if (typeof source !== 'string') {
    return { contents: source, status: 'skipped', warnings: ['build.gradle 내용이 문자열이 아니다. 릴리스 서명 설정을 적용하지 않았다.'] };
  }
  if (source.includes(MARKER)) {
    return { contents: source, status: 'already-applied', warnings: [] };
  }

  const skip = (reason) => ({
    contents: source,
    status: 'skipped',
    warnings: [`릴리스 서명 설정을 적용하지 못했다(${reason}). android/app/build.gradle 템플릿이 바뀌었는지 확인하고 직접 서명을 연결해야 한다. release 는 debug 키로 서명된다.`],
  });

  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const masked = maskGradle(source);

  // android { } 블록(최상위, 줄 시작)
  const androidRe = /^android\s*\{/m;
  const am = androidRe.exec(masked);
  if (!am) return skip('최상위 android { } 블록 없음');
  const androidOpen = am.index + am[0].length - 1;
  const androidClose = matchingBrace(masked, androidOpen);
  if (androidClose === -1) return skip('android { } 블록의 중괄호 짝이 맞지 않음');
  const androidStart = am.index;

  // signingConfigs { }
  const sc = findBlock(masked, 'signingConfigs', androidOpen + 1, androidClose);
  if (!sc) return skip('android.signingConfigs { } 블록 없음');
  const scCloseLineStart = lineStartOf(source, sc.close);
  if (masked.slice(scCloseLineStart, sc.close).trim() !== '') return skip('signingConfigs 닫는 중괄호가 줄 처음에 있지 않음');
  const scIndent = source.slice(scCloseLineStart, sc.close);
  if (/[^ \t]/.test(scIndent)) return skip('signingConfigs 닫는 중괄호 앞 들여쓰기를 해석하지 못함');

  // buildTypes { release { signingConfig signingConfigs.debug } }
  const bt = findBlock(masked, 'buildTypes', sc.close + 1, androidClose);
  if (!bt) return skip('android.buildTypes { } 블록 없음');
  const rel = findBlock(masked, 'release', bt.open + 1, bt.close);
  if (!rel) return skip('buildTypes.release { } 블록 없음');
  const relBody = masked.slice(rel.open + 1, rel.close);
  const lineRe = /\n([ \t]*)(signingConfig[ \t]+signingConfigs\.debug)[ \t]*(?=\r?\n)/;
  const lm = lineRe.exec(relBody);
  if (!lm) return skip('buildTypes.release 에서 `signingConfig signingConfigs.debug` 줄을 찾지 못함');
  const relLineIndent = lm[1];
  const relStart = rel.open + 1 + lm.index + 1 + relLineIndent.length;
  const relEnd = relStart + lm[2].length;
  // 정규식이 줄 앞뒤(\n, 공백)를 보장하므로 같은 줄에 다른 코드가 없다.

  // 뒤에서부터 적용해 앞쪽 인덱스를 유지한다.
  let out = source;
  const releaseLine = `${relLineIndent}// ${MARKER}: upload key when all KBFIT_UPLOAD_* Gradle properties are set, otherwise the DEBUG key (not uploadable to Play)${eol}${relLineIndent}signingConfig(kbfitUploadSigning ? signingConfigs.release : signingConfigs.debug)`;
  out = out.slice(0, relStart - relLineIndent.length) + releaseLine + out.slice(relEnd);

  const inner = `${scIndent}    `;
  const scInsert = signingConfigLines().map((l) => `${inner}${l}${eol}`).join('');
  out = out.slice(0, scCloseLineStart) + scInsert + out.slice(scCloseLineStart);

  const headerStart = lineStartOf(source, androidStart);
  const header = headerLines().map((l) => `${l}${eol}`).join('');
  out = out.slice(0, headerStart) + header + out.slice(headerStart);

  return { contents: out, status: 'applied', warnings: [] };
}

module.exports = { UPLOAD_PROPERTY_NAMES, MARKER, applyReleaseSigning, maskGradle };
