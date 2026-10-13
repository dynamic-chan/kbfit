// 홈 화면 하단 배너 (docs/screens.md 3절). 스크롤 영역 밖, 화면 맨 아래에 둔다.
// 그리는 조건: canShowBanner(엔타이틀먼트) AND 동의(광고 요청 가능) AND SDK 초기화 AND 로드 성공 AND 키보드 닫힘.
// 아니면 영역 자체가 없다(높이 0, 빈 박스/오류 문구/재시도 버튼 없음). 로드 전에 자리를 미리 비워 두지 않는다.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { getBannerUnitId } from '../lib/ads/adsEnv';
import { decideBanner, type BannerLoad } from '../lib/ads/policy.ts';
import { getAdsSdk } from '../lib/ads/sdk';
import { useAdsRuntime } from '../hooks/useAdsRuntime';
import { useEntitlement } from '../hooks/useEntitlement';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';

export function AdBanner() {
  const entitlement = useEntitlement();
  const { canRequestAds, initialized } = useAdsRuntime();
  const keyboardVisible = useKeyboardVisible();
  const [load, setLoad] = useState<BannerLoad>('idle');

  const decision = decideBanner({
    entitlement,
    canRequestAds,
    adsInitialized: initialized,
    load,
    keyboardVisible,
  });

  // 자격을 잃으면(프리미엄 전환, 동의 변경 등) 로드 상태를 되돌려, 다시 자격이 생기면 새로 요청한다.
  // 로드 실패(failed)는 자격이 유지되는 동안 유지한다: 마운트를 멈춰 광고 요청이 반복되지 않게 한다.
  // (이펙트 대신 렌더 중 파생 상태 갱신: https://react.dev/learn/you-might-not-need-an-effect)
  const [wasEligible, setWasEligible] = useState(false);
  if (decision.eligible !== wasEligible) {
    setWasEligible(decision.eligible);
    if (!decision.eligible) setLoad('idle');
  }

  const sdk = getAdsSdk();
  const unitId = getBannerUnitId();
  if (!decision.mount || !sdk || !unitId) return null;

  const { BannerAd, BannerAdSize } = sdk;
  return (
    <View
      style={decision.visible ? styles.slot : styles.hidden}
      pointerEvents={decision.visible ? 'auto' : 'none'}
      importantForAccessibility={decision.visible ? 'auto' : 'no-hide-descendants'}>
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.BANNER}
        onAdLoaded={() => setLoad('loaded')}
        // 이미 보이는 광고의 새로고침 실패는 무시한다(기존 광고가 남아 있다). 첫 로드 실패일 때만 영역을 없앤다.
        onAdFailedToLoad={() => setLoad((prev) => (prev === 'loaded' ? prev : 'failed'))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // 위 구분선 1dp + 위 여백 8dp. 본문 하단 여백 24dp(index.tsx)와 합쳐 마지막 버튼과 배너 사이를 충분히 벌린다.
  slot: {
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e5e5e5',
    backgroundColor: '#fff',
  },
  // 광고는 마운트된 채(로드 상태 유지) 높이 0으로 잘라 숨긴다.
  hidden: { height: 0, overflow: 'hidden' },
});
