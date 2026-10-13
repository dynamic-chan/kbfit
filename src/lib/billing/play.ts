// Google Play Billing 어댑터 자리 (미구현). 실제 구현은 Play 개발자 계정과 네이티브 결제 라이브러리 선택 후 추가한다.
// 안전 원칙: 미구현 어댑터는 절대 `notOwned`/`restored`를 돌려주지 않는다.
// (`notOwned`를 돌려주면 엔타이틀먼트 컨트롤러가 "성공 + 미보유"로 보고 프리미엄 캐시를 지운다.)
// 보유 조회는 항상 `error`(확인 실패 = 캐시 유지)로 답한다.
import type {
  BillingService,
  OwnedResult,
  ProductResult,
  PurchaseResult,
  RestoreResult,
} from './types.ts';

export const PLAY_BILLING_NOT_IMPLEMENTED = 'KBFIT_PLAY_BILLING_NOT_IMPLEMENTED';

export function createPlayBilling(now: () => number = Date.now): BillingService {
  return {
    source: 'play',
    async getProduct(): Promise<ProductResult> {
      return { state: 'unavailable', localizedPrice: null };
    },
    async purchase(): Promise<PurchaseResult> {
      return 'unavailable';
    },
    async queryOwned(): Promise<OwnedResult> {
      return { result: 'error', checkedAt: now() };
    },
    async restore(): Promise<RestoreResult> {
      return 'error';
    },
  };
}
