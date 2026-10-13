// 리워드 광고의 네이티브 연결 (react-native-google-mobile-ads 17.2.0 RewardedAd).
// 근거: node_modules/react-native-google-mobile-ads/src/ads/RewardedAd.ts, MobileAd.ts, RewardedAdEventType.ts, AdEventType.ts
//  - RewardedAd.createForAdRequest(unitId) -> addAdEventListener(RewardedAdEventType.LOADED | EARNED_REWARD, AdEventType.ERROR | CLOSED) -> load() -> show()
//  - EARNED_REWARD: 사용자가 보상을 받았을 때만. 받지 못하면 CLOSED 만 온다(RewardedAdEventType.ts 주석).
//  - 닫히면(CLOSED) 인스턴스는 다시 쓸 수 없다고 보고 destroy() 한다. show() 는 로드 전/중복 호출이면 reject.
// 네이티브 모듈을 쓰므로 node 단위 테스트 대상이 아니다(로직은 rewarded.ts).
import { getRewardedUnitId } from './adsEnv';
import type { RewardedEvents, RewardedHandle, RewardedPort } from './rewarded.ts';
import { getAdsSdk } from './sdk';

export function createNativeRewardedPort(): RewardedPort {
  return {
    create(events: RewardedEvents): RewardedHandle {
      const sdk = getAdsSdk();
      const unitId = getRewardedUnitId();
      if (!sdk || !unitId) throw new Error('rewarded ads unavailable');

      const ad = sdk.RewardedAd.createForAdRequest(unitId);
      const offs = [
        ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => events.onLoaded()),
        ad.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => events.onEarned()),
        ad.addAdEventListener(sdk.AdEventType.ERROR, () => events.onError()),
        ad.addAdEventListener(sdk.AdEventType.CLOSED, () => events.onClosed()),
      ];
      ad.load();

      return {
        show: () => ad.show(),
        destroy: () => {
          for (const off of offs) {
            try {
              off();
            } catch {
              // 이미 해제됨
            }
          }
          ad.destroy();
        },
      };
    },
  };
}
