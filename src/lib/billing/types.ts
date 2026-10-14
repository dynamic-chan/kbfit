// 결제 인터페이스와 결과 타입 (docs/data.md 3-6). UI/저장소/네이티브 라이브러리와 분리된 순수 타입.
// screens.md의 상태(priceUnavailable, purchaseCancelled 등)는 아래 결과값과 일대일로 대응한다.

/** 결제 구현의 출처. 프리미엄 캐시의 `source` 필드와 같은 값이다. */
export type BillingSource = 'play' | 'fake';

export type ProductResult = {
  state: 'ok' | 'unavailable' | 'error';
  /** Play가 준 현지 가격 문자열 그대로. 앱이 숫자 가격을 만들지 않는다. state가 ok가 아니면 null. */
  localizedPrice: string | null;
};

export type PurchaseResult =
  | 'success'
  | 'cancelled'
  | 'pending'
  | 'alreadyOwned'
  | 'error'
  | 'unavailable';

export type OwnedResult = {
  /** `error`(확인 실패)와 `notOwned`(성공 응답 + 미보유)는 반드시 구분한다. */
  result: 'owned' | 'notOwned' | 'pending' | 'error';
  /** 확인한 시각(epoch ms) */
  checkedAt: number;
};

export type RestoreResult = 'restored' | 'none' | 'error';

export interface BillingService {
  readonly source: BillingSource;
  getProduct(productId: string): Promise<ProductResult>;
  purchase(productId: string): Promise<PurchaseResult>;
  queryOwned(productId: string): Promise<OwnedResult>;
  restore(productId: string): Promise<RestoreResult>;
}

/**
 * 기본 상품 ID. Play Console에 상품을 만들기 전이라 확정값이 아니다(미확인, 계정 필요).
 * 빌드 설정 EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID 로 덮어쓸 수 있다(productId.ts, 형식 검증 후).
 * 앱 코드는 이 상수를 직접 쓰지 말고 entitlementStore 의 getPremiumProductId() 를 쓴다.
 */
export const PREMIUM_PRODUCT_ID = 'kbfit_premium';
