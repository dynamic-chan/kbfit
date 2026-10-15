// 광고 런타임의 네이티브 연결: UMP 포트와 SDK 초기화 함수를 만들고 앱 전역에서 하나만 쓴다.
// 네이티브 모듈을 쓰므로 node 단위 테스트 대상이 아니다(로직은 consent/initializer/runtime 에서 테스트).
import { AppState } from 'react-native';
import { getEntitlementController } from '../billing/entitlementStore';
import { createConsentController, type ConsentController, type ConsentPort } from './consent';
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

let consentController: ConsentController | null = null;

/** 동의 컨트롤러(앱에 하나). 설정 화면이 개인정보 선택 행의 노출 여부(privacyOptionsRequired)를 읽는 데 쓴다. */
export function getConsentController(): ConsentController {
  if (!consentController) consentController = createConsentController(createNativeConsentPort());
  return consentController;
}

/**
 * UMP 개인정보 선택(재설정) 양식을 연다. 양식이 닫히면 resolve, 열 수 없으면 reject(SDK 없음, 양식 오류 등).
 * 동의 상태는 SDK가 저장·판정하고 앱은 복사해 저장하지 않는다.
 * 양식이 닫히면(오류로 끝나도) SDK의 현재 판정을 다시 읽어 동의 컨트롤러에 반영한다(전체 gather 는 다시 돌리지 않는다).
 * 철회로 canRequestAds 가 false 가 되면 배너 정책이 배너를 내리고 새 광고 요청을 하지 않는다. refresh 는 throw 하지 않는다.
 */
export async function showPrivacyOptionsForm(): Promise<void> {
  const sdk = getAdsSdk();
  if (!sdk) throw new Error('ads sdk unavailable');
  try {
    await sdk.AdsConsent.showPrivacyOptionsForm();
  } finally {
    await getConsentController().refresh();
  }
}

let runtime: AdsRuntime | null = null;

export function getAdsRuntime(): AdsRuntime {
  if (!runtime) {
    runtime = createAdsRuntime({
      entitlement: getEntitlementController(),
      consent: getConsentController(),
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
