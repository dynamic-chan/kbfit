import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AdBanner } from '../components/AdBanner';
import { BYTES_PER_KB, compressToTargetKB, type CompressResult } from '../lib/compress/compress';
import { t } from '../lib/i18n';

const PRESETS = [20, 50, 100, 200, 500];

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

  const targetKB = custom.trim() ? Number(custom) : preset;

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
    if (!targetKB || !Number.isFinite(targetKB) || targetKB < 1) {
      setMessage({ text: t('invalidTarget'), tone: 'error' });
      return;
    }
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
    if (result && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(result.uri);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('title')}</Text>
        <Text style={styles.subtitle}>{t('subtitle')}</Text>

        <Pressable style={styles.primary} onPress={pick}>
          <Text style={styles.primaryText}>{picked ? t('change') : t('pick')}</Text>
        </Pressable>

        {picked && (
          <>
            <Image source={{ uri: picked.uri }} style={styles.preview} resizeMode="contain" />
            <Text style={styles.meta}>
              {t('original')}: {kb(picked.bytes)} · {picked.width}×{picked.height}
            </Text>

            <Text style={styles.label}>{t('target')}</Text>
            <View style={styles.chips}>
              {PRESETS.map((p) => {
                const active = !custom.trim() && preset === p;
                return (
                  <Pressable
                    key={p}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setPreset(p);
                      setCustom('');
                    }}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{p} KB</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              placeholder={t('custom')}
              placeholderTextColor="#888"
              keyboardType="numeric"
              value={custom}
              onChangeText={(v) => setCustom(v.replace(/[^0-9.]/g, ''))}
            />

            <Pressable style={[styles.primary, busy && styles.disabled]} onPress={run} disabled={busy}>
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
  title: { fontSize: 28, fontWeight: '800', color: '#111' },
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  chipActive: { backgroundColor: '#1a73e8', borderColor: '#1a73e8' },
  chipText: { color: '#333', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#111',
  },
  message: { fontSize: 14 },
  error: { color: '#b3261e' },
  info: { color: '#444' },
  success: { color: '#137333' },
  resultBox: { gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  privacy: { color: '#777', fontSize: 12, textAlign: 'center', marginTop: 16 },
});
