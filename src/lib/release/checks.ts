// 출시 전 점검 (순수 함수). 파일/환경을 읽는 일은 scripts/release-check.mjs 가 하고, 여기는 값만 받아 판정한다.
// 네이티브/RN import 금지: node --test 와 node 스크립트에서 .ts 를 그대로 import 한다(타입 제거 방식).
// 출력은 개발자용이라 한국어다(앱 사용자에게 보이는 문자열이 아니므로 i18n 대상이 아니다).
// 서명 키(keystore, 비밀번호)는 읽지 않는다. 입력으로 받는 gradle 텍스트는 비밀이 아닌 템플릿 파일이다.
import { resolveAdUnitId } from '../ads/adUnitId.ts';
import { isValidPlayProductId } from '../billing/productId.ts';
import { parsePolicyUrl } from '../settings/settings.ts';
import { missingUploadPropertyNames } from './signing.ts';

export type Severity = 'blocker' | 'warning';

export type CheckResult = {
  id: string;
  /** 이 항목이 통과하지 못했을 때의 심각도(통과해도 값은 유지된다) */
  severity: Severity;
  ok: boolean;
  message: string;
  /** 판정에 쓴 값/위치. 비밀값은 넣지 않는다. */
  evidence: string;
};

export type ReleaseCheckInput = {
  /** app.json 파싱 결과(최상위 객체, `expo` 키 포함) */
  appJson: unknown;
  /** process.env 형태. 값이 undefined 일 수 있다. */
  env: Record<string, string | undefined>;
  /** package.json 파싱 결과 */
  packageJson: unknown;
  /** android/app/build.gradle 텍스트. android/ 가 없으면 null (미확인). */
  buildGradleText: string | null;
  /**
   * 업로드 키 Gradle 프로퍼티(KBFIT_UPLOAD_*)가 설정된 이름 목록과 확인한 출처 설명. 값은 담지 않는다.
   * 없으면(undefined) 확인하지 않은 것이다. 프로퍼티 기반 서명(plugins/withReleaseSigning.js)일 때만 쓴다.
   */
  uploadSigningProperties?: { names: string[]; sources: string[] };
};

/** Google 공식 테스트 게시자 ID(광고 단위, 앱 ID 모두 이 숫자를 포함한다) */
export const GOOGLE_TEST_PUBLISHER_ID = '3940256099942544';

const BANNER_ENV = 'EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID';
const REWARDED_ENV = 'EXPO_PUBLIC_ADMOB_REWARDED_UNIT_ID';
const POLICY_ENV = 'EXPO_PUBLIC_PRIVACY_POLICY_URL';
const PRODUCT_ENV = 'EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID';
const DEV_ONLY_ENVS = ['EXPO_PUBLIC_BILLING_IMPL', 'EXPO_PUBLIC_FAKE_BILLING', 'EXPO_PUBLIC_ADS_DEBUG_GEOGRAPHY'] as const;
const REQUIRED_BLOCKED_PERMISSIONS = ['CAMERA', 'RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW'] as const;
const ADS_PLUGIN = 'react-native-google-mobile-ads';
/** AdMob 앱 ID 형식: ca-app-pub-<게시자 16자리>~<앱 10자리> */
const APP_ID_PATTERN = /^ca-app-pub-\d{16}~\d{10}$/;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

function expoOf(appJson: unknown): Obj {
  return isObj(appJson) && isObj(appJson.expo) ? appJson.expo : {};
}

function androidOf(appJson: unknown): Obj {
  const expo = expoOf(appJson);
  return isObj(expo.android) ? expo.android : {};
}

/** 환경 값: 문자열이고 공백 제거 후 비어 있지 않을 때만 값으로 본다. */
function envValue(env: Record<string, string | undefined>, key: string): string | undefined {
  const v = env[key];
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t === '' ? undefined : t;
}

function result(id: string, severity: Severity, problems: string[], okMessage: string, evidence: string): CheckResult {
  return {
    id,
    severity,
    ok: problems.length === 0,
    message: problems.length === 0 ? okMessage : problems.join(' / '),
    evidence,
  };
}

// a) 패키지명
export function checkPackageName(appJson: unknown): CheckResult {
  const pkg = str(androidOf(appJson).package)?.trim();
  const evidence = `app.json expo.android.package = ${pkg === undefined ? '(없음)' : JSON.stringify(pkg)}`;
  const problems: string[] = [];
  if (pkg === undefined || pkg === '') {
    problems.push('android.package 가 없다. Play 업로드와 AdMob 앱 등록에 최종 패키지명이 필요하다');
  } else if (/^com\.example(\.|$)/i.test(pkg)) {
    problems.push('com.example.* 는 임시값이다. Play 에 올릴 수 없고, 업로드 후에는 패키지명을 바꿀 수 없다');
  }
  return result('package-name', 'blocker', problems, '패키지명이 com.example.* 가 아니다', evidence);
}

// b) 광고 단위 ID 환경 변수
export function checkAdUnitIds(env: Record<string, string | undefined>): CheckResult {
  const problems: string[] = [];
  const shown: string[] = [];
  for (const key of [BANNER_ENV, REWARDED_ENV]) {
    const raw = envValue(env, key);
    if (raw === undefined) {
      shown.push(`${key}=(없음)`);
      problems.push(`${key} 가 없다. 앱은 없으면 Google 테스트 광고 ID 로 대체하므로 실제 광고가 나가지 않는다`);
      continue;
    }
    shown.push(`${key}=${raw}`);
    if (raw.includes(GOOGLE_TEST_PUBLISHER_ID)) {
      problems.push(`${key} 가 Google 테스트 ID 다(${GOOGLE_TEST_PUBLISHER_ID} 포함)`);
    } else if (resolveAdUnitId(raw, '') === '') {
      problems.push(`${key} 형식이 틀리다(ca-app-pub-<16자리>/<10자리> 필요). 앱은 형식이 틀리면 테스트 ID 로 대체한다`);
    }
  }
  return result('ad-unit-ids', 'blocker', problems, '배너/리워드 광고 단위 ID 가 실제 값 형식이다', shown.join(', '));
}

// c) AdMob 앱 ID (app.json 두 곳)
export function checkAdMobAppIds(appJson: unknown): CheckResult {
  const problems: string[] = [];
  const shown: string[] = [];

  const check = (label: string, value: string | undefined) => {
    shown.push(`${label}=${value === undefined ? '(없음)' : value}`);
    if (value === undefined || value.trim() === '') {
      problems.push(`${label} 가 없다. 값이 없으면 앱이 시작 시 종료되거나 빌드가 실패한다`);
    } else if (value.includes(GOOGLE_TEST_PUBLISHER_ID)) {
      problems.push(`${label} 가 Google 테스트 앱 ID 다(${GOOGLE_TEST_PUBLISHER_ID} 포함)`);
    } else if (!APP_ID_PATTERN.test(value.trim())) {
      problems.push(`${label} 형식이 틀리다(ca-app-pub-<16자리>~<10자리> 필요)`);
    }
  };

  const plugins = expoOf(appJson).plugins;
  let pluginAppId: string | undefined;
  if (Array.isArray(plugins)) {
    for (const p of plugins) {
      if (Array.isArray(p) && p[0] === ADS_PLUGIN && isObj(p[1])) {
        pluginAppId = str(p[1].androidAppId);
        break;
      }
    }
  }
  check('plugins[react-native-google-mobile-ads].androidAppId', pluginAppId);

  const top = isObj(appJson) && isObj(appJson[ADS_PLUGIN]) ? (appJson[ADS_PLUGIN] as Obj) : {};
  check(`최상위 '${ADS_PLUGIN}'.android_app_id`, str(top.android_app_id));

  return result('admob-app-id', 'blocker', problems, 'AdMob 앱 ID 가 실제 값이다(플러그인 옵션과 최상위 키 모두)', shown.join(', '));
}

// d) 개인정보처리방침 URL
export function checkPrivacyPolicyUrl(env: Record<string, string | undefined>): CheckResult {
  const raw = envValue(env, POLICY_ENV);
  const evidence = `${POLICY_ENV}=${raw === undefined ? '(없음)' : raw}`;
  const problems: string[] = [];
  if (raw === undefined) {
    problems.push(`${POLICY_ENV} 가 없다. Play 는 방침 URL 이 필요하고, 앱의 방침 링크 행도 숨겨진다`);
  } else if (parsePolicyUrl(raw) === null) {
    problems.push('방침 URL 이 https 형식이 아니거나 허용되지 않는 호스트다(앱이 이 값을 거부해 링크를 숨긴다)');
  }
  return result('privacy-policy-url', 'blocker', problems, '개인정보처리방침 URL 이 유효한 https 주소다', evidence);
}

// e) Play 상품 ID
export function checkPlayProductId(env: Record<string, string | undefined>): CheckResult {
  const raw = envValue(env, PRODUCT_ENV);
  const evidence = `${PRODUCT_ENV}=${raw === undefined ? '(없음)' : raw}`;
  const problems: string[] = [];
  if (raw === undefined) {
    problems.push(`${PRODUCT_ENV} 가 없다. 기본 임시값 kbfit_premium 이 쓰인다. Play Console 에 등록한 실제 상품 ID 와 같은지 확인`);
  } else if (!isValidPlayProductId(raw)) {
    problems.push('상품 ID 형식이 틀려 앱이 기본 임시값 kbfit_premium 으로 되돌아간다');
  }
  return result('play-product-id', 'warning', problems, 'Play 상품 ID 가 빌드 설정으로 지정돼 있다(Play Console 등록 여부는 미확인)', evidence);
}

// f) expo-iap 고정 버전
export function checkExpoIapPinned(packageJson: unknown): CheckResult {
  const pj = isObj(packageJson) ? packageJson : {};
  const deps = isObj(pj.dependencies) ? pj.dependencies : {};
  const dev = isObj(pj.devDependencies) ? pj.devDependencies : {};
  const version = str(deps['expo-iap']) ?? str(dev['expo-iap']);
  const evidence = `package.json expo-iap = ${version === undefined ? '(없음)' : JSON.stringify(version)}`;
  const problems: string[] = [];
  if (version === undefined) {
    problems.push('expo-iap 가 package.json 에 없다');
  } else if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version.trim())) {
    problems.push('expo-iap 버전이 고정(^/~ 없음)이 아니다. 결제 라이브러리는 패치 버전 변경도 동작이 달라질 수 있어 고정을 권장한다');
  }
  return result('expo-iap-pinned', 'warning', problems, 'expo-iap 버전이 고정돼 있다', evidence);
}

// g) 차단 권한
export function checkBlockedPermissions(appJson: unknown): CheckResult {
  const raw = androidOf(appJson).blockedPermissions;
  const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  const normalized = new Set(list.map((p) => p.trim().replace(/^android\.permission\./, '')));
  const missing = REQUIRED_BLOCKED_PERMISSIONS.filter((p) => !normalized.has(p));
  const evidence = `app.json expo.android.blockedPermissions = ${JSON.stringify(list)}`;
  const problems =
    missing.length === 0
      ? []
      : [`blockedPermissions 에 ${missing.join(', ')} 가 없다. 이 앱은 해당 권한이 필요 없고, 라이브러리 기본값이 추가해 심사/사용자 신뢰 문제가 된다`];
  return result('blocked-permissions', 'blocker', problems, 'CAMERA, RECORD_AUDIO, SYSTEM_ALERT_WINDOW 가 모두 차단돼 있다', evidence);
}

// h) 개발 전용 환경 변수
export function checkDevOnlyEnv(env: Record<string, string | undefined>): CheckResult {
  const set = DEV_ONLY_ENVS.filter((k) => envValue(env, k) !== undefined);
  // 값은 보여 주지 않고 이름만 쓴다.
  const evidence = `설정된 개발 전용 변수: ${set.length === 0 ? '(없음)' : set.join(', ')}`;
  const problems =
    set.length === 0 ? [] : [`개발 전용 환경 변수가 설정돼 있다: ${set.join(', ')}. 릴리스 빌드 셸/.env 에서 제거한다(가짜 결제/광고 디버그가 섞일 수 있다)`];
  return result('dev-only-env', 'blocker', problems, '개발 전용 환경 변수가 설정돼 있지 않다', evidence);
}

// i) 버전
export function checkVersions(appJson: unknown): CheckResult {
  const version = str(expoOf(appJson).version)?.trim();
  const code = androidOf(appJson).versionCode;
  const evidence = `app.json version=${version === undefined ? '(없음)' : JSON.stringify(version)}, android.versionCode=${code === undefined ? '(없음)' : JSON.stringify(code)}`;
  const problems: string[] = [];
  if (version === undefined || version === '') {
    problems.push('expo.version 이 없다');
  }
  if (code === undefined) {
    problems.push('android.versionCode 가 없다(기본값 1). Play 업로드마다 versionCode 를 이전보다 크게 올려야 한다');
  } else if (typeof code !== 'number' || !Number.isInteger(code) || code < 1) {
    problems.push('android.versionCode 는 1 이상의 정수여야 한다. Play 업로드마다 이전보다 크게 올려야 한다');
  }
  return result('version', 'warning', problems, 'version 과 android.versionCode 가 있다(업로드마다 versionCode 증가는 직접 확인)', evidence);
}

/** 주석을 제거한다(문자열 안의 // 는 고려하지 않는다: 템플릿 파일 용도). */
function stripGradleComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

/** `name {` 블록의 내용(바깥 중괄호 제외)을 찾는다. 없으면 null. from 이후에서 찾는다. */
function findBlock(text: string, name: string, from = 0): { body: string; end: number } | null {
  const re = new RegExp(`(^|[^\\w.])${name}\\s*\\{`, 'g');
  re.lastIndex = from;
  const m = re.exec(text);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return { body: text.slice(open + 1, i), end: i };
    }
  }
  return null;
}

// j) 릴리스 서명 설정(템플릿 텍스트만 본다. 키 파일/비밀번호는 읽지 않는다)
export function checkReleaseSigning(
  buildGradleText: string | null,
  uploadSigningProperties?: { names: string[]; sources: string[] },
): CheckResult {
  const path = 'android/app/build.gradle';
  if (buildGradleText === null) {
    return {
      id: 'release-signing',
      severity: 'warning',
      ok: false,
      message: '미확인: android/ 가 없다. expo prebuild 후 릴리스 서명이 debug 키가 아닌지 다시 확인해야 한다(prebuild 템플릿은 release 에 debug 키를 쓴다. app.json plugins 에 ./plugins/withReleaseSigning 이 있으면 prebuild 가 프로퍼티 기반 서명으로 바꾼다)',
      evidence: `${path} 없음`,
    };
  }
  const text = stripGradleComments(buildGradleText);
  const buildTypes = findBlock(text, 'buildTypes');
  const release = buildTypes ? findBlock(buildTypes.body, 'release') : null;
  if (!release) {
    return {
      id: 'release-signing',
      severity: 'warning',
      ok: false,
      message: '미확인: build.gradle 에서 buildTypes.release 블록을 찾지 못했다. 파일 구조가 달라졌으니 직접 확인한다',
      evidence: `${path} buildTypes.release 블록 없음`,
    };
  }
  // plugins/withReleaseSigning.js 가 넣는 형태: signingConfig(cond ? signingConfigs.release : signingConfigs.debug)
  // 프로퍼티가 모두 있을 때만 업로드 키, 아니면 debug 키이므로 프로퍼티 존재 여부로 판정한다(이름만 본다).
  const conditional = /signingConfig\s*\(?\s*\w+\s*\?\s*signingConfigs\s*\.\s*(\w+)\s*:\s*signingConfigs\s*\.\s*debug\b/.exec(release.body);
  if (conditional && conditional[1] !== 'debug' && text.includes('KBFIT_UPLOAD_')) {
    const branch = conditional[1];
    const where = `${path} buildTypes.release: 프로퍼티 기반(signingConfigs.${branch} 또는 debug)`;
    if (!uploadSigningProperties) {
      return {
        id: 'release-signing',
        severity: 'warning',
        ok: false,
        message: '미확인: release 서명이 Gradle 프로퍼티 KBFIT_UPLOAD_* 4개에 달려 있다. 프로퍼티 설정 여부를 확인하지 못했다. 하나라도 없으면 debug 키로 서명된다',
        evidence: where,
      };
    }
    const missing = missingUploadPropertyNames(uploadSigningProperties.names);
    const checked = `확인한 곳: ${uploadSigningProperties.sources.length === 0 ? '(없음)' : uploadSigningProperties.sources.join(', ')}`;
    if (missing.length > 0) {
      return {
        id: 'release-signing',
        severity: 'blocker',
        ok: false,
        message: `release 서명용 Gradle 프로퍼티가 없다: ${missing.join(', ')}. 4개가 모두 있어야 업로드 키로 서명하고, 아니면 debug 키로 서명돼 Play 에 올릴 수 없다. -P 로 주입하면 이 점검은 볼 수 없다`,
        evidence: `${where}. 설정된 이름: ${uploadSigningProperties.names.length === 0 ? '(없음)' : uploadSigningProperties.names.join(', ')}. ${checked}`,
      };
    }
    return {
      id: 'release-signing',
      severity: 'blocker',
      ok: true,
      message: 'release 서명용 Gradle 프로퍼티 4개의 이름이 모두 설정돼 있다. 키 파일 존재/비밀번호/별칭의 유효성은 이 점검이 보지 않는다',
      evidence: `${where}. ${checked}`,
    };
  }
  const m = /signingConfig\s*=?\s*signingConfigs\s*(?:\.\s*(?:getByName\(\s*["'](\w+)["']\s*\)|(\w+))|\[\s*["'](\w+)["']\s*\])/.exec(release.body);
  if (!m) {
    return {
      id: 'release-signing',
      severity: 'blocker',
      ok: false,
      message: 'release 빌드 타입에 signingConfig 가 없다. 서명되지 않은 빌드는 Play 에 올릴 수 없다. 업로드 키 서명을 연결한다',
      evidence: `${path} buildTypes.release 에 signingConfig 없음`,
    };
  }
  const name = m[1] ?? m[2] ?? m[3];
  if (name === 'debug') {
    return {
      id: 'release-signing',
      severity: 'blocker',
      ok: false,
      message: 'release 가 debug 키로 서명된다(prebuild 템플릿 기본값). Play 업로드 키 서명으로 바꿔야 한다(app.json plugins 에 ./plugins/withReleaseSigning 을 넣고 expo prebuild --clean). 키 파일/비밀번호는 저장소에 넣지 않는다',
      evidence: `${path} buildTypes.release: signingConfig signingConfigs.debug`,
    };
  }
  return {
    id: 'release-signing',
    severity: 'blocker',
    ok: true,
    message: `release 가 debug 가 아닌 서명 설정(${name})을 쓴다. 키 자체의 유효성은 이 점검이 보지 않는다`,
    evidence: `${path} buildTypes.release: signingConfig signingConfigs.${name}`,
  };
}

/** 모든 점검을 실행한다. 순서는 표시 순서다. */
export function runReleaseChecks(input: ReleaseCheckInput): CheckResult[] {
  return [
    checkPackageName(input.appJson),
    checkAdUnitIds(input.env),
    checkAdMobAppIds(input.appJson),
    checkPrivacyPolicyUrl(input.env),
    checkPlayProductId(input.env),
    checkExpoIapPinned(input.packageJson),
    checkBlockedPermissions(input.appJson),
    checkDevOnlyEnv(input.env),
    checkVersions(input.appJson),
    checkReleaseSigning(input.buildGradleText, input.uploadSigningProperties),
  ];
}

/** 통과하지 못한 blocker 가 하나라도 있는가 (종료 코드 판정) */
export function hasBlocker(results: CheckResult[]): boolean {
  return results.some((r) => !r.ok && r.severity === 'blocker');
}
