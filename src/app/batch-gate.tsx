// G. 일괄 처리 안내 시트 (docs/screens.md 2-4). 무료이고 체험권이 없을 때만 열린다.
// - 선택지: [프리미엄 구매](P로) / [광고 1편 보고 1회 체험] / [나중에]. 아무것도 안 골라도 닫을 수 있다.
// - 리워드 광고는 [광고 1편 보고 1회 체험]을 직접 눌렀을 때만 표시한다. 시트가 열릴 때는 미리 로드만 한다
//   (동의 결정 + SDK 초기화 후에만: lib/ads/rewardedPolicy.ts).
// - 체험권은 보상 확정 이벤트에서만 부여된다(hooks/useRewardedAd.ts). 로드 실패/중도 닫힘이면 부여하지 않는다.
// - 단일 압축/저장/공유 흐름에는 광고가 없다. 전면광고는 만들지 않는다.
// 실제 리워드 광고 표시/보상 확정 동작은 개발 빌드(에뮬레이터)에서만 확인할 수 있다(미실행).
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAdsRuntime } from '../hooks/useAdsRuntime';
import { useEntitlement } from '../hooks/useEntitlement';
import { useRewardedAd } from '../hooks/useRewardedAd';
import { canTapTrial, decideRewardedAvailability } from '../lib/ads/rewardedPolicy.ts';
import { getAdsSdk } from '../lib/ads/sdk';
import { getEntitlementController } from '../lib/billing/entitlementStore';
import { t } from '../lib/i18n';

export default function BatchGate() {
  const entitlement = useEntitlement();
  const runtime = useAdsRuntime();
  const { controller, state } = useRewardedAd();
  const [closedEarly, setClosedEarly] = useState(false);
  // 광고가 재생되는 동안 프리미엄 확인이 끝나면, 광고가 닫힌 뒤에 B로 이동한다(광고 화면 위에서 화면을 바꾸지 않는다).
  const pendingPremium = useRef(false);

  const availability = decideRewardedAvailability({
    sdkAvailable: getAdsSdk() !== null,
    entitlement,
    canRequestAds: runtime.canRequestAds,
    adsInitialized: runtime.initialized,
  });
  const showing = state.phase === 'showing';

  // 동의 결정 + SDK 초기화가 끝났을 때만 로드한다(표시는 버튼을 눌렀을 때만).
  useEffect(() => {
    if (availability === 'ok') controller.load();
  }, [availability, controller]);

  // G가 열려 있는 동안 Play 확인이 '보유'로 끝나면 시트를 닫고 B로 (체험권은 프리미엄이 되면 스토어가 0으로 지운다).
  useEffect(() => {
    return getEntitlementController().subscribe((_s, event) => {
      if (event !== 'unlocked') return;
      if (controller.getState().phase === 'showing') pendingPremium.current = true;
      else router.replace({ pathname: '/batch', params: { notice: 'restored' } });
    });
  }, [controller]);

  function close() {
    if (showing) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function onBuy() {
    if (showing) return;
    router.replace({ pathname: '/premium', params: { from: 'gate' } });
  }

  async function onTrial() {
    if (!canTapTrial(availability, state.phase)) return;
    setClosedEarly(false);
    const outcome = await controller.show();
    if (pendingPremium.current) {
      pendingPremium.current = false;
      router.replace({ pathname: '/batch', params: { notice: 'restored' } });
      return;
    }
    if (outcome === 'granted') {
      // 보상 확정 -> 체험권이 이미 부여됐다. 일괄 처리로 이동한다.
      router.replace('/batch');
    } else if (outcome === 'closedEarly') {
      setClosedEarly(true);
      controller.load(); // 다시 볼 수 있게 새 광고를 미리 로드
    }
    // 'failed'는 컨트롤러 상태(failed)로 adUnavailable + 재시도가 표시된다.
  }

  function onRetry() {
    setClosedEarly(false);
    controller.load();
  }

  // 광고 선택지 상태
  let trialLabel = t('gateTrial');
  let trialEnabled = false;
  let trialSpinner = false;
  let note: { text: string; tone: 'info' | 'error' } | null = null;
  let retry = false;

  if (availability === 'consentNeeded') {
    note = { text: t('adConsentNeeded'), tone: 'info' };
  } else if (availability === 'unavailable') {
    note = { text: t('adUnavailable'), tone: 'info' };
  } else if (availability === 'loading') {
    trialLabel = t('adLoading');
    trialSpinner = true;
  } else if (state.phase === 'failed') {
    note = { text: t('adUnavailable'), tone: 'info' };
    trialLabel = t('retry');
    retry = true;
    trialEnabled = true;
  } else if (state.phase === 'idle' || state.phase === 'loading') {
    trialLabel = t('adLoading');
    trialSpinner = true;
  } else if (state.phase === 'ready') {
    trialEnabled = true;
  }
  if (closedEarly && state.phase !== 'failed') note = { text: t('adClosedEarly'), tone: 'info' };

  return (
    <View style={styles.root}>
      <Pressable style={styles.backdrop} accessibilityLabel={t('close')} onPress={close} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{t('gateTitle')}</Text>
          <Text style={styles.body}>{t('gateBody')}</Text>

          <Pressable
            style={[styles.primary, showing && styles.disabled]}
            disabled={showing}
            accessibilityRole="button"
            onPress={onBuy}>
            <Text style={styles.primaryText}>{t('gateBuy')}</Text>
          </Pressable>

          <Pressable
            style={[styles.secondary, !trialEnabled && styles.disabled]}
            disabled={!trialEnabled}
            accessibilityRole="button"
            onPress={retry ? onRetry : onTrial}>
            {trialSpinner ? (
              <View style={styles.row}>
                <ActivityIndicator color="#1a73e8" />
                <Text style={styles.secondaryText}>{trialLabel}</Text>
              </View>
            ) : (
              <Text style={styles.secondaryText}>{trialLabel}</Text>
            )}
          </Pressable>

          {note && <Text style={[styles.note, note.tone === 'error' && styles.error]}>{note.text}</Text>}

          <Pressable
            style={[styles.later, showing && styles.disabled]}
            disabled={showing}
            accessibilityRole="button"
            onPress={close}>
            <Text style={styles.laterText}>{t('gateNotNow')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheetWrap: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheet: { padding: 24, gap: 16 },
  title: { fontSize: 20, fontWeight: '800', color: '#111' },
  body: { fontSize: 15, color: '#444' },
  // 두 선택지: 높이 48dp 이상, 서로 16dp 이상 간격(sheet gap)
  primary: {
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    borderWidth: 1,
    borderColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryText: { color: '#1a73e8', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  note: { fontSize: 14, color: '#444' },
  error: { color: '#b3261e' },
  later: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  laterText: { color: '#555', fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  disabled: { opacity: 0.5 },
});
