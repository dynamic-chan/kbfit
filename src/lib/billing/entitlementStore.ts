// 엔타이틀먼트 전역 스토어: 앱에 하나뿐인 컨트롤러를 만들고, 앱 시작(start)과 포그라운드 복귀(verifyIfStale)에 연결한다.
// 네이티브/RN 모듈을 쓰므로 node 단위 테스트 대상이 아니다(로직은 entitlement.ts 에서 테스트).
// 결제 구현 선택: selectBilling. 가짜 결제는 __DEV__ 안의 조건부 require 로만 연결해 릴리스 번들에 들어가지 않게 한다.
// (이 파일의 어디에서도 fake.ts 를 정적 import 하거나 __DEV__ 밖에서 require 하지 않는다. 타입 import 는 컴파일에서 지워진다.)
import { AppState } from 'react-native';
import { createFileStore } from '../storage/fileStore';
import type { KeyValueStore } from '../storage/keyValueStore.ts';
import { createEntitlementController, type EntitlementController } from './entitlement.ts';
import { createPlayBilling } from './play.ts';
import { selectBilling } from './select.ts';
import { resolvePremiumProductId } from './productId.ts';
import type { BillingService } from './types.ts';

function createBilling(store: KeyValueStore): BillingService {
  return selectBilling({
    // 정적 점 표기여야 Metro가 치환한다. 'fake' 가 아니면 항상 Play.
    requested: process.env.EXPO_PUBLIC_BILLING_IMPL,
    isDev: __DEV__,
    createPlay: () => createPlayBilling(),
    // 릴리스(__DEV__ false)에서는 undefined 가 되고, require 가 든 분기는 번들러가 제거한다(릴리스 번들 grep 으로 확인).
    createFake: __DEV__
      ? () => {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const fake = require('./fake.ts') as typeof import('./fake.ts');
          return fake.createFakeBilling({
            // 가짜 "Play 진실"은 프리미엄 캐시와 다른 키(kbfit.dev.fakeBilling.v1)에 저장된다.
            store,
            // 개발용 초기 설정: EXPO_PUBLIC_FAKE_BILLING='{"scenario":"success","owned":true}' (잘못된 필드는 무시)
            initial: fake.parseFakeInitial(process.env.EXPO_PUBLIC_FAKE_BILLING),
          });
        }
      : undefined,
  });
}

// 상품 ID: 기본 PREMIUM_PRODUCT_ID, EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID 로 덮어쓸 수 있다(형식이 틀리면 기본값).
// 정적 점 표기여야 Metro가 치환한다.
const premiumProductId = resolvePremiumProductId(process.env.EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID);

/** 프리미엄 상품 ID. 컨트롤러와 가격 조회(P 화면)가 같은 값을 쓴다. */
export function getPremiumProductId(): string {
  return premiumProductId;
}

let controller: EntitlementController | null = null;
let billingService: BillingService | null = null;

export function getEntitlementController(): EntitlementController {
  if (!controller) {
    const store = createFileStore();
    billingService = createBilling(store);
    controller = createEntitlementController({
      billing: billingService,
      store,
      productId: premiumProductId,
    });
  }
  return controller;
}

/** 가격 조회용(P 화면). 구매/복원/보유 확인은 항상 컨트롤러를 거친다. */
export function getBillingService(): BillingService {
  getEntitlementController();
  return billingService as BillingService;
}

/**
 * 앱 시작 때 한 번: 캐시를 읽고 Play에 확인(start), 포그라운드로 돌아올 때 오래됐으면 다시 확인(verifyIfStale).
 * 되돌리는 함수는 구독 해제. 컨트롤러 메서드는 throw 하지 않는다.
 */
export function startEntitlement(): () => void {
  const c = getEntitlementController();
  void c.start();
  const sub = AppState.addEventListener('change', (next) => {
    if (next === 'active') void c.verifyIfStale();
  });
  return () => sub.remove();
}
