// G(일괄 처리 안내)에서 리워드 광고 선택지를 어떻게 보여줄지 (docs/screens.md 2-4, docs/data.md 4-2). 순수 함수.
// 동의(canRequestAds)와 SDK 초기화가 모두 끝났을 때만 로드/표시한다(배너와 같은 정책).
import type { EntitlementState } from '../billing/entitlement.ts';

export type RewardedAvailability =
  /** 로드/표시해도 된다 */
  | 'ok'
  /** 아직 준비 중(프리미엄 판정, Play 확인, SDK 초기화 대기). 선택지 비활성 + `adLoading` */
  | 'loading'
  /** 동의 때문에 광고를 요청할 수 없다. 선택지 비활성 + `adConsentNeeded` */
  | 'consentNeeded'
  /** 광고를 쓸 수 없다(광고 SDK 없음 = Expo Go 등, 또는 이미 프리미엄). `adUnavailable` */
  | 'unavailable';

export type RewardedAvailabilityInput = {
  sdkAvailable: boolean;
  entitlement: EntitlementState;
  canRequestAds: boolean;
  adsInitialized: boolean;
};

export function decideRewardedAvailability(input: RewardedAvailabilityInput): RewardedAvailability {
  if (!input.sdkAvailable) return 'unavailable';
  const e = input.entitlement;
  if (e.status === 'premium') return 'unavailable'; // 프리미엄에는 광고 선택지가 없다(G 자체가 열리지 않는다)
  // 판정 전 / Play 확인 전(free+none)에는 광고 런타임이 시작되지 않는다(policy.adsAllowedFor). 기다린다.
  if (e.status === 'loading' || e.basis === 'none') return 'loading';
  if (!input.canRequestAds) return 'consentNeeded';
  if (!input.adsInitialized) return 'loading';
  return 'ok';
}

/** 광고 선택지(gateTrial 버튼)를 누를 수 있는가 */
export function canTapTrial(availability: RewardedAvailability, phase: 'idle' | 'loading' | 'ready' | 'failed' | 'showing'): boolean {
  return availability === 'ok' && phase === 'ready';
}
