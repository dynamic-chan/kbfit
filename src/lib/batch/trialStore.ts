// 체험권 전역 스토어: G 와 B 가 공유한다(라우트 파라미터/화면 로컬 상태가 아니다). 세션 메모리만.
// 프리미엄이 되는 순간 0으로 지운다(data.md 5절). 엔타이틀먼트 컨트롤러가 RN 모듈을 쓰므로 node 단위 테스트 대상이 아니다
// (로직은 trial.ts / entry.ts 에서 테스트).
import { isPremium } from '../billing/entitlement.ts';
import { getEntitlementController } from '../billing/entitlementStore';
import { createTrialStore, type TrialStore } from './trial.ts';

let store: TrialStore | null = null;

export function getTrialStore(): TrialStore {
  if (!store) {
    const s = createTrialStore();
    const entitlement = getEntitlementController();
    const clearIfPremium = () => {
      if (isPremium(entitlement.getState())) s.clear();
    };
    entitlement.subscribe(clearIfPremium);
    clearIfPremium();
    store = s;
  }
  return store;
}
