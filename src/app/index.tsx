import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AdBanner } from '../components/AdBanner';
import { NoticeCard } from '../components/NoticeCard';
import { TargetPicker } from '../components/TargetPicker';
import { useEntitlement } from '../hooks/useEntitlement';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { useNoticeSlot } from '../hooks/useNotice';
import { useTrialCredits } from '../hooks/useTrialCredits';
import { getEntitlementController } from '../lib/billing/entitlementStore';
import { decideBatchEntry } from '../lib/batch/entry.ts';
import { getTrialStore } from '../lib/batch/trialStore';
import { BYTES_PER_KB, compressToTargetKB, type CompressResult } from '../lib/compress/compress';
import { t } from '../lib/i18n';
import { resolveTargetKb } from '../lib/targetKb';

type Tone = 'error' | 'info' | 'success';

type Picked = { uri: string; width: number; height: number; bytes: number };

const kb = (bytes: number) => `${(bytes / BYTES_PER_KB).toFixed(1)} KB`;

export default function Home() {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [preset, setPreset] = useState<number | null>(100);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CompressResult | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: Tone } | null>(null);

  const entitlement = useEntitlement();
  const trialCredits = useTrialCredits();
  // 알림 줄(premiumUnlocked/premiumRevoked): 키보드가 열려 있거나 압축 중이면 새로 끼워 넣는 것을 미루고 끝난 뒤 표시한다.
  const keyboardVisible = useKeyboardVisible();
  const { notice, dismiss: dismissNotice } = useNoticeSlot(keyboardVisible || busy);
  const openingBatch = useRef(false);

  // 광고 제거 버튼과 프리미엄 배지는 무료로 확정된 뒤에만 보인다(판정 전, Play 확인 전, 프리미엄이면 숨김: 배너와 같은 규칙).
  const isFree = entitlement.status === 'free' && entitlement.basis !== 'none';
  const showPremiumTag = isFree && trialCredits < 1;

  async function openBatch() {
    if (openingBatch.current) return;
    openingBatch.current = true;
    try {
      // 캐시 읽기 전이면 끝날 때까지 기다린 뒤 판정한다(안내 시트를 먼저 띄우지 않는다).
      await getEntitlementController().loadCache();
      const entry = decideBatchEntry(getEntitlementController().getState(), getTrialStore().getCredits());
      router.push(entry === 'batch' ? '/batch' : '/batch-gate');
    } finally {
      openingBatch.current = false;
    }
  }

  async function pick() {
    setMessage(null);
    try {
      // 시스템 사진 선택기를 쓰므로 저장소 읽기 권한이 필요 없다.
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (res.canceled) return;
      const a = res.assets[0];
      setPicked({ uri: a.uri, width: a.width, height: a.height, bytes: a.fileSize ?? 0 });
      setResult(null);
    } catch {
      setMessage({ text: t('error'), tone: 'error' });
    }
  }

  async function run() {
    if (!picked) return;
    const target = resolveTargetKb(custom, preset);
    if (!target.ok) {
      setMessage({ text: t('invalidTarget'), tone: 'error' });
      return;
    }
    const targetKB = target.kb;
    setBusy(true);
    setMessage(null);
    setResult(null);
    try {
      const r = await compressToTargetKB(picked.uri, picked.width, targetKB);
      setResult(r);
      if (r.unchanged) setMessage({ text: t('alreadySmall'), tone: 'info' });
      else if (!r.hit) setMessage({ text: t('cannotReach'), tone: 'error' });
    } catch {
      setMessage({ text: t('error'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!result) return;
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) throw new Error('denied');
      await MediaLibrary.createAssetAsync(result.uri);
      setMessage({ text: t('saved'), tone: 'success' });
    } catch {
      setMessage({ text: t('saveFail'), tone: 'error' });
    }
  }

  async function share() {
    if (!result) return;
    try {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(result.uri);
      else setMessage({ text: t('shareUnavailable'), tone: 'info' });
    } catch {
      setMessage({ text: t('error'), tone: 'error' });
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title}>{t('title')}</Text>
          <View style={styles.headerActions}>
            {isFree && (
              <Pressable
                style={styles.headerButton}
                accessibilityRole="button"
                onPress={() => router.push('/premium')}>
                <Text style={styles.headerButtonText}>{t('removeAds')}</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.settingsButton}
              accessibilityRole="button"
              accessibilityLabel={t('settings')}
              onPress={() => router.push('/settings')}>
              <Text style={styles.settingsIcon}>⚙</Text>
            </Pressable>
          </View>
        </View>
        {notice && <NoticeCard notice={notice} onDismiss={dismissNotice} />}
        <Text style={styles.subtitle}>{t('subtitle')}</Text>

        <Pressable style={styles.primary} onPress={pick}>
          <Text style={styles.primaryText}>{picked ? t('change') : t('pick')}</Text>
        </Pressable>
        {!picked && <Text style={styles.emptyHint}>{t('emptyHint')}</Text>}

        {picked && (
          <>
            <Image source={{ uri: picked.uri }} style={styles.preview} resizeMode="contain" />
            <Text style={styles.meta}>
              {t('original')}: {kb(picked.bytes)} · {picked.width}×{picked.height}
            </Text>

            <TargetPicker
              preset={preset}
              custom={custom}
              disabled={busy}
              onPreset={(p) => {
                setPreset(p);
                setCustom('');
              }}
              onCustom={setCustom}
            />

            <Pressable
              style={[styles.primary, busy && styles.disabled]}
              onPress={run}
              disabled={busy}
              accessibilityLabel={busy ? t('working') : undefined}
              accessibilityState={{ busy }}>
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>{t('compress')}</Text>
              )}
            </Pressable>
          </>
        )}

        {message && <Text style={[styles.message, styles[message.tone]]}>{message.text}</Text>}

        {result && !result.unchanged && (
          <View style={styles.resultBox}>
            <Text style={styles.label}>
              {t('result')} {result.hit ? `· ${t('hit')}` : ''}
            </Text>
            <Image source={{ uri: result.uri }} style={styles.preview} resizeMode="contain" />
            <Text style={styles.meta}>
              {kb(result.bytes)} · {result.width}×{result.height}
            </Text>
            <View style={styles.row}>
              <Pressable style={[styles.secondary, styles.flex]} onPress={save}>
                <Text style={styles.secondaryText}>{t('save')}</Text>
              </Pressable>
              <Pressable style={[styles.secondary, styles.flex]} onPress={share}>
                <Text style={styles.secondaryText}>{t('share')}</Text>
              </Pressable>
            </View>
          </View>
        )}

        <Pressable style={styles.batchEntry} accessibilityRole="button" onPress={openBatch}>
          <Text style={styles.secondaryText}>{t('batchEntry')}</Text>
          {showPremiumTag && (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{t('premiumTag')}</Text>
            </View>
          )}
        </Pressable>

        <Text style={styles.privacy}>{t('privacy')}</Text>
      </ScrollView>
      <AdBanner />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  // 아래 여백 24dp: 본문 마지막(privacy 문구)과 배너 사이를 벌린다(docs/screens.md 3절).
  container: { padding: 20, paddingBottom: 24, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { flexShrink: 1, fontSize: 28, fontWeight: '800', color: '#111' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  settingsButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { fontSize: 24, color: '#444' },
  emptyHint: { fontSize: 14, color: '#666' },
  headerButtonText: { color: '#1a73e8', fontSize: 15, fontWeight: '700' },
  batchEntry: {
    borderWidth: 1,
    borderColor: '#1a73e8',
    borderRadius: 12,
    minHeight: 48,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  tag: { backgroundColor: '#e8f0fe', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { color: '#1a73e8', fontSize: 12, fontWeight: '700' },
  subtitle: { fontSize: 15, color: '#555', marginBottom: 8 },
  primary: {
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  secondary: {
    borderWidth: 1,
    borderColor: '#1a73e8',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: { color: '#1a73e8', fontSize: 15, fontWeight: '600' },
  preview: { width: '100%', height: 220, backgroundColor: '#f2f2f2', borderRadius: 8 },
  meta: { color: '#444', fontSize: 14 },
  label: { fontSize: 14, fontWeight: '700', color: '#222', marginTop: 4 },
  message: { fontSize: 14 },
  error: { color: '#b3261e' },
  info: { color: '#444' },
  success: { color: '#137333' },
  resultBox: { gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  privacy: { color: '#777', fontSize: 12, textAlign: 'center', marginTop: 16 },
});
