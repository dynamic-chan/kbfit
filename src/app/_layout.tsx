import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { startAds } from '../lib/ads/native';
import { cleanupBatchRootOnStart } from '../lib/batch/files';
import { startEntitlement } from '../lib/billing/entitlementStore';
import { startNotices } from '../lib/notice/noticeStore';

export default function RootLayout() {
  useEffect(() => {
    // 엔타이틀먼트(캐시 읽기 -> Play 확인 + 포그라운드 복귀 재확인)를 먼저 시작하고,
    // 광고 런타임은 그 상태를 구독해 무료로 확정된 뒤에만 동의 확인과 SDK 초기화를 진행한다.
    // 알림(승격/해제)은 엔타이틀먼트 이벤트를 구독하므로 start 보다 먼저 연결해 첫 확인의 승격도 놓치지 않는다.
    const stopNotices = startNotices();
    const stopEntitlement = startEntitlement();
    const stopAds = startAds();
    // 이전 실행에서 남은 일괄 처리 임시 폴더(kbfit-batch/)를 폴더째 지운다(세션은 메모리뿐이라 모두 고아). 시작을 막지 않는다.
    cleanupBatchRootOnStart();
    return () => {
      stopAds();
      stopEntitlement();
      stopNotices();
    };
  }, []);

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        {/* P: 아래에서 올라오는 모달 */}
        <Stack.Screen name="premium" options={{ presentation: 'modal' }} />
        {/* G: 작은 시트. 화면 자체는 투명하고 배경/카드는 화면이 그린다 */}
        <Stack.Screen name="batch-gate" options={{ presentation: 'transparentModal', animation: 'fade' }} />
        {/* B: 처리 중/저장 전 나가기는 앱이 확인한다. iOS 스와이프 뒤로가기는 막는다 */}
        <Stack.Screen name="batch" options={{ gestureEnabled: false }} />
        {/* S: 설정. 일반 push(뒤로가기) */}
        <Stack.Screen name="settings" />
      </Stack>
    </>
  );
}
