// G(일괄 처리 안내)용 리워드 광고 훅. 컨트롤러는 화면이 열려 있는 동안만 산다(떠나면 해제).
// 체험권은 보상 확정 이벤트에서만 전역 체험권 스토어에 부여된다.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createRewardedController, type RewardedController, type RewardedState } from '../lib/ads/rewarded.ts';
import { createNativeRewardedPort } from '../lib/ads/rewardedNative';
import { getTrialStore } from '../lib/batch/trialStore';
import { isPremium } from '../lib/billing/entitlement.ts';
import { getEntitlementController } from '../lib/billing/entitlementStore';

export function useRewardedAd(): { controller: RewardedController; state: RewardedState } {
  const [controller] = useState(() =>
    createRewardedController({
      port: createNativeRewardedPort(),
      // 보상 확정 이벤트에서만 부여. 그 사이 프리미엄이 됐다면 체험권은 의미가 없다(0 유지).
      onReward: () => {
        if (!isPremium(getEntitlementController().getState())) getTrialStore().grant();
      },
    }),
  );
  const state = useSyncExternalStore(
    (cb) => controller.subscribe(() => cb()),
    () => controller.getState(),
    () => controller.getState(),
  );
  useEffect(() => () => controller.dispose(), [controller]);
  return { controller, state };
}
