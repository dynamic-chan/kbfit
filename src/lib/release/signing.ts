// 업로드 키 Gradle 프로퍼티의 "이름 존재" 판정 (순수 함수). 값은 읽어 반환하거나 출력하지 않는다.
// 이름 목록은 plugins/releaseSigning.js 의 UPLOAD_PROPERTY_NAMES 와 같아야 한다(테스트가 비교한다).
// Gradle 은 프로퍼티를 ~/.gradle/gradle.properties(또는 $GRADLE_USER_HOME/gradle.properties), -P,
// 환경 변수 ORG_GRADLE_PROJECT_<이름> 으로 받는다. 여기서는 파일 텍스트와 환경 변수만 본다(-P 는 볼 수 없다).

export const UPLOAD_PROPERTY_NAMES = [
  'KBFIT_UPLOAD_STORE_FILE',
  'KBFIT_UPLOAD_STORE_PASSWORD',
  'KBFIT_UPLOAD_KEY_ALIAS',
  'KBFIT_UPLOAD_KEY_PASSWORD',
] as const;

const NAME_SET: ReadonlySet<string> = new Set(UPLOAD_PROPERTY_NAMES);

/**
 * gradle.properties 텍스트에서 업로드 키 프로퍼티 이름 중 값이 비어 있지 않게 설정된 것을 찾는다.
 * 주석(#, !) 줄은 무시한다. 값은 캡처하지 않는다(공백이 아닌 문자가 뒤따르는지만 본다).
 */
export function uploadPropertyNamesFromProperties(text: string): string[] {
  const found = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_.]+)\s*[=:]\s*(?=\S)/.exec(line);
    if (m && NAME_SET.has(m[1])) found.add(m[1]);
  }
  return UPLOAD_PROPERTY_NAMES.filter((n) => found.has(n));
}

/**
 * 환경 변수에서 업로드 키 프로퍼티 이름을 찾는다. `ORG_GRADLE_PROJECT_<이름>` 만 Gradle 프로퍼티가 된다.
 * 일반 `KBFIT_UPLOAD_*` 환경 변수는 build.gradle 이 읽지 않으므로 인정하지 않는다.
 * 값이 비어 있지 않은 것만 센다. 값은 반환하지 않는다.
 */
export function uploadPropertyNamesFromEnv(env: Record<string, string | undefined>): string[] {
  return UPLOAD_PROPERTY_NAMES.filter((n) => {
    const v = env[`ORG_GRADLE_PROJECT_${n}`];
    return typeof v === 'string' && v.trim() !== '';
  });
}

/** 여러 출처의 이름을 합쳐 중복 없이 정해진 순서로 돌려준다. */
export function mergeUploadPropertyNames(...lists: string[][]): string[] {
  const set = new Set(lists.flat());
  return UPLOAD_PROPERTY_NAMES.filter((n) => set.has(n));
}

export function missingUploadPropertyNames(present: readonly string[]): string[] {
  return UPLOAD_PROPERTY_NAMES.filter((n) => !present.includes(n));
}
