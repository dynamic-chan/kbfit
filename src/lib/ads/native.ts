// 광고 런타임의 네이티브 연결: UMP 포트와 SDK 초기화 함수를 만들고 앱 전역에서 하나만 쓴다.
// 네이티브 모듈을 쓰므로 node 단위 테스트 대상이 아니다(로직은 consent/initializer/runtime 에서 테스트).
import { AppState } from 'react-native';
import { getEntitlementController } from '../billing/entitlementStore';
import { createConsentController, type ConsentPort } from './consent';
import { getConsentDebugGeography } from './adsEnv';
import { createAdsInitializer } from './initializer';
import { createAdsRuntime, type AdsRuntime } from './runtime';
import { getAdsSdk } from './sdk';

function createNativeConsentPort(): ConsentPort {
  return {
    async gather() {
      const sdk = getAdsSdk();
      if (!sdk) throw new Error('ads sdk unavailable');
      const geography = getConsentDebugGeography();
      await sdk.AdsConsent.gatherConsent(
        geography === 'EEA' ? { debugGeography: sdk.AdsConsentDebugGeography.EEA } : undefined,
      );
    },
    async getInfo() {
      const sdk = getAdsSdk();
      // SDK가 없으면 광고 요청 불가로 답한다(던져도 컨트롤러가 같은 결과로 처리한다)
      if (!sdk) return { canRequestAds: false, privacyOptionsRequired: false };
      const info = await sdk.AdsConsent.getConsentInfo();
      return {
        canRequestAds: info.canRequestAds === true,
        privacyOptionsRequired:
          info.privacyOptionsRequirementStatus === sdk.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
      };
    },
  };
}

let runtime: AdsRuntime | null = null;

export function getAdsRuntime(): AdsRuntime {
  if (!runtime) {
    runtime = createAdsRuntime({
      entitlement: getEntitlementController(),
      consent: createConsentController(createNativeConsentPort()),
      initializer: createAdsInitializer({
        initialize: async () => {
          const sdk = getAdsSdk();
          if (!sdk) throw new Error('ads sdk unavailable');
          await sdk.default().initialize();
        },
      }),
    });
  }
  return runtime;
}

/** 앱 시작 때 한 번. 포그라운드 복귀 때 실패한 초기화를 제한적으로 재시도한다. 되돌리는 함수는 구독 해제. */
export function startAds(): () => void {
  const r = getAdsRuntime();
  const stop = r.start();
  const sub = AppState.addEventListener('change', (next) => {
    if (next === 'active') r.retry();
  });
  return () => {
    sub.remove();
    stop();
  };
}
