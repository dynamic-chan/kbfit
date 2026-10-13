// B. 일괄 처리 (docs/screens.md 2-5, docs/data.md 6절). 한 라우트에서 선택 -> 설정 -> 처리 중 -> 요약 단계를 전환한다.
// 순수 로직은 src/lib/batch/ (session 리듀서, runner, saver, cleanup, entry, trial)에 있고 이 파일은 연결만 한다.
// - 최대 20장, 같은 목표 KB 하나, 순차 처리(한 번에 한 장), 장별 상태, 일부 실패해도 계속.
// - 목표에 못 맞춘 장은 전체 저장에서 제외(D1). 이미 작은 장은 원본 그대로이며 저장하지 않는다.
// - 처리 중에는 중단 버튼이 없다(D4). 뒤로가기는 확인 후 결과를 폐기하고, 체험권은 돌려주지 않는다.
// - 이 화면에는 광고가 없다(배너는 홈에만, D3). 저장 전 막는 단계도 없다.
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TargetPicker } from '../components/TargetPicker';
import { useEntitlement } from '../hooks/useEntitlement';
import { useTrialCredits } from '../hooks/useTrialCredits';
import { authorizeRun, decideBatchEntry } from '../lib/batch/entry.ts';
import { adoptResult, cleanupSession, deleteCacheFiles } from '../lib/batch/files';
import { runBatch } from '../lib/batch/runner.ts';
import { formatKb, formatSizeChange, isKnownSize } from '../lib/batch/rowText.ts';
import { runSave } from '../lib/batch/saver.ts';
import { acceptAssets, makeItemId, remainingSlots } from '../lib/batch/selection.ts';
import {
  createSession,
  deriveSaveState,
  needsLeaveConfirm,
  reduceSession,
  saveCandidates,
  saveProgress,
  summarize,
  type BatchSession,
  type SessionAction,
} from '../lib/batch/session.ts';
import { getTrialStore } from '../lib/batch/trialStore';
import { MAX_BATCH, type BatchItem } from '../lib/batch/types.ts';
import { getEntitlementController } from '../lib/billing/entitlementStore';
import { compressToTargetKB } from '../lib/compress/compress';
import { t } from '../lib/i18n';
import { resolveTargetKb } from '../lib/targetKb';

export default function Batch() {
  const params = useLocalSearchParams<{ notice?: string }>();
  // 외부 값(딥링크 파라미터)이므로 정확히 'restored' 일 때만 인정한다.
  const restoredNotice = params.notice === 'restored';

  const entitlement = useEntitlement();
  const trialCredits = useTrialCredits();
  const isPremium = entitlement.status === 'premium';

  const [session, dispatch] = useReducer(reduceSession, undefined, createSession);
  const [preset, setPreset] = useState<number | null>(100);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saveBatchTotal, setSaveBatchTotal] = useState(0);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const sessionIdRef = useRef(makeItemId());
  const cancelRef = useRef(false);
  const runningRef = useRef(false);
  const savingRef = useRef(false);
  const runPromiseRef = useRef<Promise<void> | null>(null);
  // 리듀서는 순수하므로 같은 액션을 미리 적용해 두면 렌더 후 상태와 같다. 렌더/effect 를 기다리지 않고 동기 갱신해서,
  // 언마운트 직전에 끝난 장의 결과도 정리 대상(sessionRef.current.items)에 들어가게 한다.
  const sessionRef = useRef<BatchSession>(session);
  function send(action: SessionAction) {
    sessionRef.current = reduceSession(sessionRef.current, action);
    dispatch(action);
  }

  const { phase, items } = session;
  const progress = saveProgress(items);
  const saveState = deriveSaveState(items);
  const summary = summarize(items);
  const usedTrial = session.usedEntitlement === 'trial';

  // 처리 중이거나 저장하지 않은 결과가 있으면 나가기 전에 확인한다.
  const needsConfirm = needsLeaveConfirm(phase, items);

  // 화면을 떠날 때(어떤 경로든): 진행 중인 처리를 취소 표시하고, 그 장이 끝나는 대로 세션 폴더와 임시 파일을 정리한다.
  useEffect(() => {
    cancelRef.current = false;
    return () => {
      cancelRef.current = true;
      const sid = sessionIdRef.current;
      const pending = runPromiseRef.current;
      void Promise.resolve(pending)
        .catch(() => undefined)
        .finally(() => cleanupSession(sid, sessionRef.current.items));
    };
  }, []);

  function leaveNow() {
    cancelRef.current = true; // 진행 중인 장은 끝나는 대로 결과가 버려진다(runner)
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  // 결과를 폐기하는 동작(나가기, 더 압축하기)의 공통 확인. 필요 없으면 바로 실행한다.
  function confirmDiscard(onConfirm: () => void) {
    if (!needsConfirm) {
      onConfirm();
      return;
    }
    // 바깥 탭/뒤로가기는 "계속 있기"와 같다(cancelable 기본 동작). 대화상자가 떠 있어도 처리는 멈추지 않는다.
    Alert.alert(
      t('batchLeaveTitle'),
      usedTrial ? t('batchLeaveBodyTrial') : t('batchLeaveBody'),
      [
        { text: t('batchLeaveStay'), style: 'cancel' },
        { text: t('batchLeaveConfirm'), style: 'destructive', onPress: onConfirm },
      ],
      { cancelable: true },
    );
  }

  function requestLeave() {
    confirmDiscard(leaveNow);
  }

  // 안드로이드 하드웨어 뒤로가기. 최신 상태를 보도록 requestLeave 를 ref 로 넘긴다.
  const requestLeaveRef = useRef(requestLeave);
  useEffect(() => {
    requestLeaveRef.current = requestLeave;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      requestLeaveRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  async function pickPhotos() {
    const slots = remainingSlots(items.length);
    if (slots <= 0 || phase === 'processing') return;
    setError(null);
    try {
      // 시스템 사진 선택기를 쓰므로 저장소 읽기 권한이 필요 없다. 남은 자리만큼만 고르게 걸되, 선택기가 지켜주지 않아도
      // acceptAssets 가 20장을 넘지 않게 자른다(D5). 한 장만 남았으면 단일 선택으로 연다.
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsMultipleSelection: slots > 1,
        selectionLimit: slots > 1 ? slots : 1,
        orderedSelection: true,
      });
      if (res.canceled) return;
      const accepted = acceptAssets(items.length, res.assets);
      if (accepted.items.length === 0 && !accepted.limited) return;
      send({ type: 'add', items: accepted.items, limited: accepted.limited });
    } catch {
      setError(t('error'));
    }
  }

  async function onRun() {
    if (runningRef.current || phase !== 'configure' || items.length === 0) return;
    const target = resolveTargetKb(custom, preset);
    if (!target.ok) {
      setError(t('invalidTarget'));
      return;
    }
    // 시작 순간의 재확인: 프리미엄이면 통과, 아니면 체험권을 원자적으로 소모한다. 못 하면 처리하지 않고 안내 시트로.
    const auth = authorizeRun(getEntitlementController().getState(), getTrialStore());
    if (!auth.ok) {
      router.replace('/batch-gate');
      return;
    }
    runningRef.current = true; // 더블 탭 방지(체험권 두 번 소모 없음)
    setError(null);
    Keyboard.dismiss();
    const sid = sessionIdRef.current;
    send({ type: 'start', targetKB: target.kb, used: auth.used });

    runPromiseRef.current = runBatch(items, target.kb, {
      compress: compressToTargetKB,
      adopt: (uri, id) => adoptResult(sid, uri, id),
      discard: (uri) => deleteCacheFiles([uri]),
      isCancelled: () => cancelRef.current,
      onStart: (id) => send({ type: 'itemStarted', id }),
      onFinish: (id, outcome) => send({ type: 'itemFinished', id, outcome }),
      yieldToUi: () => new Promise((resolve) => setTimeout(resolve, 0)),
    })
      .then((r) => {
        if (!r.cancelled) send({ type: 'processed' });
      })
      .catch(() => {
        // runBatch 는 장별 예외를 삼키므로 여기까지 오는 일은 드물다. 그래도 화면이 처리 중에 멈추지 않게 요약으로 보낸다.
        if (!cancelRef.current) send({ type: 'processed' });
      })
      .finally(() => {
        runningRef.current = false;
      });
  }

  async function onSaveAll() {
    if (savingRef.current || phase !== 'summary') return;
    const candidates = saveCandidates(items);
    if (candidates.length === 0) return;
    savingRef.current = true;
    setPermissionDenied(false);
    setSaveBatchTotal(candidates.length);
    send({ type: 'saveStarted', ids: candidates.map((c) => c.id) });
    try {
      let granted = false;
      try {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        granted = perm.granted;
      } catch {
        granted = false;
      }
      if (!granted) {
        setPermissionDenied(true);
        for (const c of candidates) send({ type: 'saveResult', id: c.id, ok: false });
        return;
      }
      // 한 장의 실패가 나머지를 막지 않는다(runSave). 홈과 같은 방식(expo-media-library/legacy createAssetAsync).
      await runSave(candidates, {
        save: async (uri) => {
          await MediaLibrary.createAssetAsync(uri);
        },
        onResult: (id, ok) => send({ type: 'saveResult', id, ok }),
        isCancelled: () => cancelRef.current,
      });
    } finally {
      savingRef.current = false;
    }
  }

  function onAgain() {
    // 저장하지 않은 결과가 있으면 나가기와 같은 확인을 거친 뒤에만 폐기/이동한다.
    confirmDiscard(proceedAgain);
  }

  function proceedAgain() {
    const entry = decideBatchEntry(getEntitlementController().getState(), getTrialStore().getCredits());
    if (entry === 'batch') {
      // 프리미엄(또는 남은 체험권): 이전 세션 파일을 정리하고 새 세션으로
      cleanupSession(sessionIdRef.current, sessionRef.current.items);
      sessionIdRef.current = makeItemId();
      runPromiseRef.current = null;
      setError(null);
      setPermissionDenied(false);
      send({ type: 'reset' });
    } else {
      // 체험권은 이미 소모됐다: 안내 시트를 연다(B는 닫히며 정리된다)
      router.replace('/batch-gate');
    }
  }

  function removeItem(id: string) {
    const it = items.find((x) => x.id === id);
    send({ type: 'remove', id });
    // 처리 전이라 결과 파일은 없다. 선택기 사본은 앱 캐시 안일 때만(deleteCacheFiles 의 경로 검사), 다른 항목이 같은 URI 를 쓰지 않을 때만 지운다.
    if (it && !items.some((x) => x.id !== id && x.sourceUri === it.sourceUri)) deleteCacheFiles([it.sourceUri]);
  }

  // ---- 화면 ----
  const finished = items.filter((i) => i.status !== 'queued' && i.status !== 'processing').length;
  const saveDone = saveBatchTotal - progress.saving;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.appBar}>
        <Pressable
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          onPress={requestLeave}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <Text style={styles.appTitle}>{t('batchTitle')}</Text>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          {/* 안내 줄: 프리미엄 확인으로 들어왔으면 restoreDone, 체험권으로 들어왔으면 trialReady (선택/설정 단계) */}
          {(phase === 'select' || phase === 'configure') && restoredNotice && isPremium && (
            <Text style={styles.info}>{t('restoreDone')}</Text>
          )}
          {(phase === 'select' || phase === 'configure') && !isPremium && trialCredits > 0 && (
            <Text style={styles.info}>{t('trialReady')}</Text>
          )}

          {phase === 'select' && (
            <View style={styles.gap}>
              <Pressable style={styles.primary} accessibilityRole="button" onPress={pickPhotos}>
                <Text style={styles.primaryText}>{t('batchPick')}</Text>
              </Pressable>
              <Text style={styles.hint}>{t('batchEmptyHint')}</Text>
            </View>
          )}

          {phase === 'configure' && (
            <View style={styles.gap}>
              <View style={styles.countRow}>
                <Text style={styles.count}>{t('batchCount', { n: items.length })}</Text>
                {items.length < MAX_BATCH && (
                  <Pressable style={styles.addButton} accessibilityRole="button" onPress={pickPhotos}>
                    <Text style={styles.secondaryText}>{t('batchAdd')}</Text>
                  </Pressable>
                )}
              </View>
              {session.limitNotice !== null && (
                <Text style={styles.info}>{t('batchLimit', { n: session.limitNotice })}</Text>
              )}
            </View>
          )}

          {phase === 'processing' && (
            <View style={styles.gap}>
              <Text style={styles.count}>{t('batchProgress', { done: finished, total: items.length })}</Text>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${items.length ? (finished / items.length) * 100 : 0}%` }]} />
              </View>
            </View>
          )}

          {phase === 'summary' && (
            <View style={styles.gap}>
              <Text style={styles.count}>
                {t('batchSummary', { ok: summary.ok, miss: summary.miss, small: summary.small, fail: summary.fail })}
              </Text>
              {summary.ok === 0 && <Text style={styles.info}>{t('batchNothingToSave')}</Text>}
            </View>
          )}

          {items.length > 0 && (
            <View style={styles.list}>
              {items.map((it) => (
                <Row key={it.id} item={it} canRemove={phase === 'configure'} onRemove={() => removeItem(it.id)} />
              ))}
            </View>
          )}

          {phase === 'configure' && (
            <TargetPicker
              preset={preset}
              custom={custom}
              onPreset={(p) => {
                setPreset(p);
                setCustom('');
                setError(null);
              }}
              onCustom={(v) => {
                setCustom(v);
                setError(null);
              }}
            />
          )}

          {error && <Text style={styles.error}>{error}</Text>}

          {phase === 'summary' && usedTrial && !isPremium && <Text style={styles.hint}>{t('trialUsedHint')}</Text>}
        </ScrollView>

        {/* 하단 고정 액션 바: 키보드와 함께 올라와 주 버튼이 항상 보인다. 이 화면에는 배너가 없다. */}
        {phase === 'configure' && (
          <View style={styles.actionBar}>
            <Pressable style={styles.primary} accessibilityRole="button" onPress={onRun}>
              <Text style={styles.primaryText}>{t('batchRun', { n: items.length })}</Text>
            </Pressable>
          </View>
        )}

        {phase === 'processing' && (
          <View style={styles.actionBar}>
            <View style={[styles.primary, styles.disabled]}>
              <Text style={styles.primaryText}>{t('batchProgress', { done: finished, total: items.length })}</Text>
            </View>
          </View>
        )}

        {phase === 'summary' && (
          <View style={styles.actionBar}>
            {saveState === 'saving' && (
              <Text style={styles.info}>{t('batchSaving', { done: saveDone, total: saveBatchTotal })}</Text>
            )}
            {saveState === 'partial' && (
              <Text style={styles.error}>
                {t('batchSavedPartial', { ok: progress.saved, total: progress.total, fail: progress.failed })}
              </Text>
            )}
            {saveState === 'failed' && <Text style={styles.error}>{t('saveFail')}</Text>}
            {permissionDenied && saveState !== 'failed' && <Text style={styles.error}>{t('saveFail')}</Text>}

            {/* 확정 D1: 저장 버튼의 n 과 대상은 목표 이하로 맞춘 장(hit)만이다 */}
            {saveState === 'done' ? (
              <View style={[styles.primary, styles.disabled]}>
                <Text style={styles.primaryText}>{t('batchSaved', { n: progress.saved })}</Text>
              </View>
            ) : (
              <Pressable
                style={[styles.primary, (saveState === 'saving' || progress.total === 0) && styles.disabled]}
                disabled={saveState === 'saving' || progress.total === 0}
                accessibilityRole="button"
                onPress={onSaveAll}>
                {saveState === 'saving' ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>
                    {saveState === 'partial' || saveState === 'failed'
                      ? t('batchRetrySave')
                      : t('batchSaveAll', { n: saveCandidates(items).length })}
                  </Text>
                )}
              </Pressable>
            )}

            {/* 주 버튼과 12dp 이상 떨어뜨려 오탭을 막는다(actionBar gap) */}
            <View style={styles.row}>
              <Pressable
                style={[styles.secondary, styles.flex, saveState === 'saving' && styles.disabled]}
                disabled={saveState === 'saving'}
                accessibilityRole="button"
                onPress={onAgain}>
                <Text style={styles.secondaryText}>{t('batchAgain')}</Text>
              </Pressable>
              <Pressable
                style={[styles.secondary, styles.flex, saveState === 'saving' && styles.disabled]}
                disabled={saveState === 'saving'}
                accessibilityRole="button"
                onPress={requestLeave}>
                <Text style={styles.secondaryText}>{t('batchDone')}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Row({ item, canRemove, onRemove }: { item: BatchItem; canRemove: boolean; onRemove: () => void }) {
  let status: { text: string; tone: 'info' | 'error' | 'success' } | null = null;
  switch (item.status) {
    case 'queued':
      status = { text: t('batchWaiting'), tone: 'info' };
      break;
    case 'processing':
      status = null;
      break;
    case 'hit':
      status = {
        text: `${formatSizeChange(item.originalBytes, item.resultBytes)} · ${t('hit')}`,
        tone: 'success',
      };
      break;
    case 'unchanged':
      status = { text: t('batchRowSmall'), tone: 'info' };
      break;
    case 'missed':
      status = {
        text: `${formatSizeChange(item.originalBytes, item.resultBytes)} · ${t('batchRowMiss')}`,
        tone: 'error',
      };
      break;
    case 'failed':
      status = { text: t('batchRowFail'), tone: 'error' };
      break;
  }
  return (
    <View style={styles.listRow}>
      {/* 'unchanged' 의 결과 URI 는 원본이므로 항상 원본 URI 로 썸네일을 그린다 */}
      <Image source={{ uri: item.sourceUri }} style={styles.thumb} resizeMode="cover" />
      <View style={styles.flex}>
        {isKnownSize(item.originalBytes) && <Text style={styles.rowTitle}>{formatKb(item.originalBytes)}</Text>}
        {item.status === 'processing' ? (
          <View style={styles.row}>
            <ActivityIndicator size="small" color="#1a73e8" />
            <Text style={styles.rowInfo}>{t('working')}</Text>
          </View>
        ) : (
          status && (
            <Text style={[styles.rowInfo, status.tone === 'error' && styles.error, status.tone === 'success' && styles.success]}>
              {status.text}
            </Text>
          )
        )}
      </View>
      {canRemove && (
        <Pressable
          style={styles.removeButton}
          accessibilityRole="button"
          accessibilityLabel={t('batchRemove')}
          onPress={onRemove}>
          <Text style={styles.removeText}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  flex: { flex: 1 },
  appBar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4 },
  backButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 32, color: '#222', marginTop: -4 },
  appTitle: { fontSize: 20, fontWeight: '800', color: '#111' },
  content: { padding: 20, paddingTop: 8, gap: 16 },
  gap: { gap: 12 },
  primary: {
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondary: {
    borderWidth: 1,
    borderColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryText: { color: '#1a73e8', fontSize: 15, fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.5 },
  hint: { color: '#666', fontSize: 14 },
  info: { color: '#444', fontSize: 14 },
  error: { color: '#b3261e', fontSize: 14 },
  success: { color: '#137333', fontSize: 14 },
  count: { fontSize: 15, fontWeight: '700', color: '#222' },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  addButton: {
    borderWidth: 1,
    borderColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: '#e5e5e5', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: '#1a73e8' },
  list: { gap: 8 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#e5e5e5',
    borderRadius: 10,
    padding: 8,
  },
  thumb: { width: 48, height: 48, borderRadius: 6, backgroundColor: '#f2f2f2' },
  rowTitle: { fontSize: 14, fontWeight: '600', color: '#222' },
  rowInfo: { fontSize: 13, color: '#555' },
  removeButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 18, color: '#666' },
  actionBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#e5e5e5',
    backgroundColor: '#fff',
  },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
});
