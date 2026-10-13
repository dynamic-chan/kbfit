// 빌드 환경 값(EXPO_PUBLIC_*)에서 광고 설정을 읽는다. 값은 저장소에 없다(.env.local 등 커밋되지 않는 파일이나 EAS 환경 변수로 주입).
// `process.env.EXPO_PUBLIC_X` 는 정적 점 표기로 써야 Metro가 치환한다(구조 분해/대괄호 표기 금지).
import { resolveAdUnitId } from './adUnitId';
import { getAdsSdk } from './sdk';

/** 배너 광고 단위 ID. 기본(개발/릴리스 모두)은 Google 공식 테스트 ID. SDK가 없으면 null. */
export function getBannerUnitId(): string | null {
  const sdk = getAdsSdk();
  if (!sdk) return null;
  return resolveAdUnitId(process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID, sdk.TestIds.BANNER);
}

/**
 * 개발 빌드 전용: 동의 양식을 EEA 로 흉내 낸다(EXPO_PUBLIC_ADS_DEBUG_GEOGRAPHY=EEA).
 * 릴리스(__DEV__ false)에서는 값이 있어도 무시한다. 에뮬레이터는 UMP 테스트 기기로 자동 등록된다(라이브러리 문서).
 */
export function getConsentDebugGeography(): 'EEA' | undefined {
  if (!__DEV__) return undefined;
  return process.env.EXPO_PUBLIC_ADS_DEBUG_GEOGRAPHY === 'EEA' ? 'EEA' : undefined;
}

/**
 * 리워드 광고 단위 ID. 기본(개발/릴리스 모두)은 Google 공식 테스트 ID(TestIds.REWARDED).
 * 실제 ID 는 EXPO_PUBLIC_ADMOB_REWARDED_UNIT_ID 로만 주입한다(저장소에 두지 않는다). SDK 가 없으면 null.
 */
export function getRewardedUnitId(): string | null {
  const sdk = getAdsSdk();
  if (!sdk) return null;
  return resolveAdUnitId(process.env.EXPO_PUBLIC_ADMOB_REWARDED_UNIT_ID, sdk.TestIds.REWARDED);
}
