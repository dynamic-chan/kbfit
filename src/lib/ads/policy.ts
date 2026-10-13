// 광고 노출/초기화 정책 (docs/data.md 4-2, docs/screens.md 3절, U7). 순수 함수: React/네이티브에 의존하지 않는다.
import { canShowBanner, type EntitlementState } from '../billing/entitlement.ts';

/**
 * 광고 관련 작업(동의 확인, SDK 초기화)을 해도 되는 엔타이틀먼트 상태.
 * - loading: 판정 전이라 보류.
 * - premium: 광고가 없으니 SDK 초기화/동의 양식을 모두 생략한다(U7: 불필요한 데이터 수집 방지).
 * - free + basis=none: 재설치한 프리미엄 사용자일 수 있어 Play 확인이 끝날 때까지 보류한다(배너 규칙과 같다).
 * 즉 배너를 그릴 수 있는 상태(canShowBanner)와 같다. data.md 4-2의 "loading 보류, premium 생략"보다 none 보류가 한 가지 더 엄격하다.
 */
export function adsAllowedFor(entitlement: EntitlementState): boolean {
  return canShowBanner(entitlement);
}

/** 동의 정보 갱신/양식 표시를 시작해도 되는가 */
export function shouldGatherConsent(entitlement: EntitlementState): boolean {
  return adsAllowedFor(entitlement);
}

/** 광고 SDK 초기화를 시작해도 되는가: 엔타이틀먼트가 허용하고 SDK(UMP)가 광고 요청을 허용했을 때만. */
export function shouldInitializeAds(entitlement: EntitlementState, canRequestAds: boolean): boolean {
  return adsAllowedFor(entitlement) && canRequestAds === true;
}

export type BannerLoad = 'idle' | 'loaded' | 'failed';

export type BannerInput = {
  entitlement: EntitlementState;
  canRequestAds: boolean;
  adsInitialized: boolean;
  load: BannerLoad;
  keyboardVisible: boolean;
};

export type BannerDecision = {
  /** 광고를 요청할 자격(엔타이틀먼트 + 동의 + SDK 초기화). false가 되면 로드 상태를 idle로 되돌린다. */
  eligible: boolean;
  /** 네이티브 배너를 마운트(=광고 요청)할지. 로드 실패 후에는 다시 마운트하지 않는다(요청 반복 방지). */
  mount: boolean;
  /** 사용자에게 영역을 보여줄지. 아니면 영역 자체를 그리지 않는다(높이 0). */
  visible: boolean;
};

/**
 * 배너 표시 조건(screens.md 3절): 무료(확인 상태가 loading/none 아님) AND 동의 AND 로드 성공.
 * 키보드가 열려 있는 동안에는 숨긴다(마운트는 유지해 다시 요청하지 않는다).
 */
export function decideBanner(input: BannerInput): BannerDecision {
  const eligible =
    canShowBanner(input.entitlement) && input.canRequestAds === true && input.adsInitialized === true;
  const mount = eligible && input.load !== 'failed';
  const visible = mount && input.load === 'loaded' && !input.keyboardVisible;
  return { eligible, mount, visible };
}
