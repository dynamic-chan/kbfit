import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { startAds } from '../lib/ads/native';
import { startEntitlement } from '../lib/billing/entitlementStore';

export default function RootLayout() {
  useEffect(() => {
    // 엔타이틀먼트(캐시 읽기 -> Play 확인 + 포그라운드 복귀 재확인)를 먼저 시작하고,
    // 광고 런타임은 그 상태를 구독해 무료로 확정된 뒤에만 동의 확인과 SDK 초기화를 진행한다.
    const stopEntitlement = startEntitlement();
    const stopAds = startAds();
    return () => {
      stopAds();
      stopEntitlement();
    };
  }, []);

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
