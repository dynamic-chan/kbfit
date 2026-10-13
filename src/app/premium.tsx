// P. 프리미엄 안내/구매 (docs/screens.md 2-3). 모달.
// - 가격은 Play 응답 문자열 그대로(앱에 숫자 가격 없음). 가격과 "일회성, 구독 아님" 문구는 구매 버튼보다 위에 둔다.
// - 가격을 못 불러오면 지어내지 않고 구매 버튼을 끈다. 앱은 무료로 정상 동작한다.
// - 이 화면은 사용자가 [광고 제거] / 안내 시트의 [프리미엄 구매]를 눌렀을 때만 열린다(앱이 먼저 열지 않는다).
// 실제 결제 완료/취소/보류/복원의 Play 동작은 계정 없이는 검증할 수 없다(미확인(계정 필요)). 개발 빌드의 가짜 결제로만 상태 전이를 확인한다.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEntitlement } from '../hooks/useEntitlement';
import { getBillingService, getEntitlementController } from '../lib/billing/entitlementStore';
import { PREMIUM_PRODUCT_ID } from '../lib/billing/types.ts';
import { t, type StringKey } from '../lib/i18n';

type PriceState = { phase: 'loading' } | { phase: 'ok'; price: string } | { phase: 'unavailable' };
type Busy = 'purchasing' | 'restoring' | null;
type Msg = { key: StringKey; tone: 'info' | 'error' } | null;

export default function Premium() {
  const params = useLocalSearchParams<{ from?: string }>();
  // 외부 값(딥링크 파라미터)이므로 정확히 'gate' 일 때만 인정한다.
  const fromGate = params.from === 'gate';
  const entitlement = useEntitlement();
  const isPremium = entitlement.status === 'premium';

  const [price, setPrice] = useState<PriceState>({ phase: 'loading' });
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<Msg>(null);
  // 결제/복원이 진행 중인가(렌더 사이에 읽는 값이라 ref 로도 둔다)
  const busyRef = useRef<Busy>(null);
  const priceRequest = useRef(0);

  const goBatch = useCallback((restored: boolean) => {
    router.replace(restored ? { pathname: '/batch', params: { notice: 'restored' } } : '/batch');
  }, []);

  const close = useCallback(() => {
    if (busyRef.current) return; // Play 창이 위에 떠 있는 동안에는 닫지 않는다
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);

  // 가격 조회. 첫 호출은 초기 상태(loading)에서 시작하므로 여기서 동기로 상태를 바꾸지 않는다(재시도 버튼이 loading 으로 되돌린다).
  const fetchPrice = useCallback(async () => {
    const id = ++priceRequest.current;
    let next: PriceState = { phase: 'unavailable' };
    try {
      const p = await getBillingService().getProduct(PREMIUM_PRODUCT_ID);
      // Play 가 준 문자열만 쓴다. 비어 있으면 가격을 지어내지 않는다.
      if (p.state === 'ok' && typeof p.localizedPrice === 'string' && p.localizedPrice.trim() !== '') {
        next = { phase: 'ok', price: p.localizedPrice };
      }
    } catch {
      // 조회 실패 = 구매 불가 상태
    }
    if (id === priceRequest.current) setPrice(next);
  }, []);

  const retryPrice = useCallback(() => {
    setPrice({ phase: 'loading' });
    void fetchPrice();
  }, [fetchPrice]);

  useEffect(() => {
    void fetchPrice();
    return () => {
      priceRequest.current += 1;
    };
  }, [fetchPrice]);

  // P가 열려 있는 동안 사용자 동작 없이 Play 확인이 '보유'로 끝나면(재설치 후 자동 복원, 보류 결제 완료 등)
  // 시트를 닫고 B로 이동한다(screens.md 2-3, 사용자 지시). 결제/복원 진행 중이면 그 결과 처리를 따른다.
  // 컨트롤러 구독은 상태가 바뀌는 순간 동기로 불리므로, 결제 처리 중(busyRef)인지 정확히 알 수 있다.
  useEffect(() => {
    return getEntitlementController().subscribe((_state, event) => {
      if (event === 'unlocked' && !busyRef.current) goBatch(true);
    });
  }, [goBatch]);

  // 안드로이드 뒤로가기: 결제 중에는 막고, 아니면 닫는다
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busyRef.current) return true;
      return false;
    });
    return () => sub.remove();
  }, []);

  function start(kind: Exclude<Busy, null>) {
    busyRef.current = kind;
    setBusy(kind);
    setMsg(null);
  }
  function stop() {
    busyRef.current = null;
    setBusy(null);
  }

  // 성공 후 이동: 안내 시트에서 왔으면 B, 아니면 이전 화면으로
  function afterUnlocked(restored: boolean) {
    stop();
    if (fromGate) goBatch(restored);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function onBuy() {
    if (busyRef.current || price.phase !== 'ok') return;
    start('purchasing');
    try {
      const r = await getEntitlementController().purchase();
      switch (r) {
        case 'success':
          afterUnlocked(false);
          return;
        case 'alreadyOwned':
          afterUnlocked(true); // 복원 성공과 같게 처리
          return;
        case 'cancelled':
          setMsg({ key: 'purchaseCancelled', tone: 'info' });
          break;
        case 'pending':
          setMsg({ key: 'purchasePending', tone: 'info' });
          break;
        case 'unavailable':
          setMsg({ key: 'billingUnavailable', tone: 'error' });
          break;
        default:
          setMsg({ key: 'purchaseFail', tone: 'error' });
      }
    } catch {
      setMsg({ key: 'purchaseFail', tone: 'error' });
    }
    stop();
  }

  async function onRestore() {
    if (busyRef.current) return;
    start('restoring');
    try {
      const r = await getEntitlementController().restore();
      if (r === 'restored') {
        afterUnlocked(true);
        return;
      }
      setMsg(r === 'none' ? { key: 'restoreNone', tone: 'info' } : { key: 'restoreFail', tone: 'error' });
    } catch {
      setMsg({ key: 'restoreFail', tone: 'error' });
    }
    stop();
  }

  const buyDisabled = busy !== null || price.phase !== 'ok';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Pressable
          style={[styles.closeButton, busy !== null && styles.disabled]}
          disabled={busy !== null}
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          onPress={close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('premiumTitle')}</Text>
        <View style={styles.benefits}>
          <Text style={styles.benefit}>✓ {t('premiumBenefitAds')}</Text>
          <Text style={styles.benefit}>✓ {t('premiumBenefitBatch')}</Text>
        </View>

        {isPremium ? (
          <Text style={styles.active}>{t('premiumActive')}</Text>
        ) : (
          <>
            {/* 가격과 조건은 구매 버튼보다 위. 가격은 Play 응답 문자열 그대로. */}
            {price.phase === 'ok' && <Text style={styles.price}>{price.price}</Text>}
            {price.phase === 'loading' && <Text style={styles.priceNote}>{t('priceLoading')}</Text>}
            {price.phase === 'unavailable' && (
              <View style={styles.unavailable}>
                <Text style={styles.error}>{t('priceUnavailable')}</Text>
                <Pressable style={styles.retry} accessibilityRole="button" onPress={retryPrice} disabled={busy !== null}>
                  <Text style={styles.retryText}>{t('retry')}</Text>
                </Pressable>
              </View>
            )}
            <Text style={styles.oneTime}>{t('premiumOneTime')}</Text>
          </>
        )}
      </ScrollView>

      {!isPremium && (
        <View style={styles.footer}>
          {msg && <Text style={[styles.msg, msg.tone === 'error' ? styles.error : styles.info]}>{t(msg.key)}</Text>}
          <Pressable
            style={[styles.buy, buyDisabled && styles.buyDisabled]}
            disabled={buyDisabled}
            accessibilityRole="button"
            onPress={onBuy}>
            {busy === 'purchasing' ? (
              <View style={styles.row}>
                <ActivityIndicator color="#fff" />
                <Text style={styles.buyText}>{t('purchasing')}</Text>
              </View>
            ) : (
              <Text style={styles.buyText}>{t('buy')}</Text>
            )}
          </Pressable>
          <Pressable
            style={[styles.restore, busy !== null && styles.disabled]}
            disabled={busy !== null}
            accessibilityRole="button"
            onPress={onRestore}>
            {busy === 'restoring' ? (
              <View style={styles.row}>
                <ActivityIndicator color="#1a73e8" />
                <Text style={styles.restoreText}>{t('restoring')}</Text>
              </View>
            ) : (
              <Text style={styles.restoreText}>{t('restore')}</Text>
            )}
          </Pressable>
          <Text style={styles.freeNote}>{t('premiumFreeNote')}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 8 },
  closeButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 20, color: '#444' },
  content: { paddingHorizontal: 24, paddingBottom: 16, gap: 14 },
  title: { fontSize: 26, fontWeight: '800', color: '#111' },
  benefits: { gap: 6 },
  benefit: { fontSize: 16, color: '#222' },
  price: { fontSize: 34, fontWeight: '800', color: '#111', marginTop: 8 },
  priceNote: { fontSize: 16, color: '#555', marginTop: 8 },
  oneTime: { fontSize: 14, color: '#333', fontWeight: '600' },
  active: { fontSize: 16, color: '#137333', fontWeight: '700', marginTop: 8 },
  unavailable: { gap: 8, marginTop: 8 },
  retry: {
    alignSelf: 'flex-start',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#1a73e8',
    borderRadius: 12,
  },
  retryText: { color: '#1a73e8', fontSize: 15, fontWeight: '600' },
  footer: { paddingHorizontal: 24, paddingBottom: 16, paddingTop: 8, gap: 12 },
  msg: { fontSize: 14 },
  error: { color: '#b3261e', fontSize: 14 },
  info: { color: '#444' },
  buy: {
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buyDisabled: { backgroundColor: '#9bb8e8' },
  buyText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  restore: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  restoreText: { color: '#1a73e8', fontSize: 15, fontWeight: '600' },
  freeNote: { color: '#777', fontSize: 12, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  disabled: { opacity: 0.5 },
});
