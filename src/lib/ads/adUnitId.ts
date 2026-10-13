// 광고 단위 ID 선택 (docs/scope.md 기능 2, docs/data.md 4-2). 순수 함수.
// 기본값은 항상 Google 공식 테스트 ID. 실제 ID는 빌드 환경 값(EXPO_PUBLIC_*)으로만 주입하고 저장소에는 넣지 않는다.
// 주의: EXPO_PUBLIC_ 값은 번들에 평문으로 들어간다(광고 단위 ID는 비밀값이 아니다). `process.env.EXPO_PUBLIC_X`는
// 정적으로 참조해야 치환되므로 읽는 쪽(adsEnv.ts)에서 읽어 이 함수에 값만 넘긴다.

/** AdMob 광고 단위 ID 형식: ca-app-pub-<게시자 16자리>/<단위 10자리> */
const AD_UNIT_ID_PATTERN = /^ca-app-pub-\d{16}\/\d{10}$/;

/**
 * 환경 값이 올바른 형식이면 그 값을, 비었거나 형식이 틀리면 테스트 ID를 돌려준다.
 * 외부 문자열이므로 앞뒤 공백을 제거하고 형식을 검증한다(잘못된 값이 SDK로 넘어가지 않게).
 */
export function resolveAdUnitId(raw: string | undefined, testId: string): string {
  if (typeof raw !== 'string') return testId;
  const trimmed = raw.trim();
  return AD_UNIT_ID_PATTERN.test(trimmed) ? trimmed : testId;
}
