// expo-iap 를 감싼 얇은 포트. 이 파일만 라이브러리를 안다.
// - expo-iap 는 네이티브 모듈이라 Expo Go 에서는 쓸 수 없다. 최상단에서 import 하지 않고 첫 사용 때 지연 require 한다.
//   로드에 실패하면 PlayPortUnavailableError(코드 'kbfit-port-unavailable')를 던지고, 매핑이 이를 "사용 불가"로 옮긴다.
// - 훅(useIAP)과 restorePurchases()는 쓰지 않는다: 빈 결과와 오류를 구분할 수 없다(billing-research.md 1-5절).
//   보유 조회는 모듈 함수 getAvailablePurchases 를 직접 부른다(오류는 throw, 정상은 배열).
// - 반환값은 `unknown` 으로 넘기고 playMapping 이 검증한다(라이브러리 응답을 신뢰하지 않는다).
// - 구매 완료(승인)는 finishTransaction 만 쓰고 isConsumable 은 항상 false 다. 이 앱의 상품은 한 번 사면 영구 보유라서
//   소비형 완료는 구매를 소멸시킨다. 이 포트에는 그런 호출이 아예 없다.
import { PORT_UNAVAILABLE_CODE } from './playMapping.ts';

export interface PlayPort {
  /** 연결. 성공이면 true. 실패는 reject(또는 false). */
  initConnection(): Promise<boolean>;
  /** 일회성(in-app) 상품 조회. */
  fetchProducts(skus: string[]): Promise<unknown>;
  /** 일회성(in-app) 구매 시작. */
  requestPurchase(sku: string): Promise<unknown>;
  /** 보유(미완료 포함) 구매 목록. 연결 안 됨/비정상 응답은 reject, 정상이면 배열(빈 배열 포함). */
  getAvailablePurchases(): Promise<unknown>;
  /** 구매 승인(acknowledge). resolve 하면 승인 성공, 스토어가 거부하면 reject. */
  finishTransaction(purchase: unknown): Promise<void>;
}

export class PlayPortUnavailableError extends Error {
  readonly code = PORT_UNAVAILABLE_CODE;
  constructor(message: string) {
    super(message);
    this.name = 'PlayPortUnavailableError';
  }
}

type ExpoIap = typeof import('expo-iap');

/**
 * expo-iap 를 지연 로드해 포트를 만든다. 로드에 실패하면 PlayPortUnavailableError 를 던진다.
 * (require 는 호출 시점에 평가되므로 import 만으로는 네이티브 모듈을 건드리지 않는다.)
 */
export function loadExpoIapPort(): PlayPort {
  let iap: ExpoIap;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    iap = require('expo-iap') as ExpoIap;
  } catch {
    throw new PlayPortUnavailableError('expo-iap could not be loaded');
  }
  if (
    !iap ||
    typeof iap.initConnection !== 'function' ||
    typeof iap.fetchProducts !== 'function' ||
    typeof iap.requestPurchase !== 'function' ||
    typeof iap.getAvailablePurchases !== 'function' ||
    typeof iap.finishTransaction !== 'function'
  ) {
    throw new PlayPortUnavailableError('expo-iap has an unexpected shape');
  }
  return {
    initConnection: () => iap.initConnection(),
    fetchProducts: (skus) => iap.fetchProducts({ skus, type: 'in-app' }),
    requestPurchase: (sku) => iap.requestPurchase({ type: 'in-app', request: { google: { skus: [sku] } } }),
    getAvailablePurchases: () => iap.getAvailablePurchases(),
    finishTransaction: async (purchase) => {
      await iap.finishTransaction({ purchase: purchase as Parameters<ExpoIap['finishTransaction']>[0]['purchase'], isConsumable: false });
    },
  };
}
