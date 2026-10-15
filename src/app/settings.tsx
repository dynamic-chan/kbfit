// S. 설정 (docs/screens.md 2-2). push 화면. 배너 없음(배너는 홈에만, D3).
// - 구매 상태(무료/프리미엄), 프리미엄 화면 진입, 구매 복원(컨트롤러 restore), 개인정보 선택(UMP가 필요하다고 할 때만, D6), 정보.
// - 표시 규칙은 src/lib/settings/settings.ts(순수 함수, 단위 테스트)가 정한다. 이 파일은 연결만 한다.
// - 개인정보처리방침 링크는 URL(EXPO_PUBLIC_PRIVACY_POLICY_URL)이 유효할 때만 보인다. 앱 안에 URL을 하드코딩하지 않는다.
// 실제 Play 복원/구매 동작과 UMP 양식 실물은 계정/AdMob 메시지 없이는 확인할 수 없다(미확인(계정 필요)).
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NoticeCard } from '../components/NoticeCard';
import { useConsentState } from '../hooks/useConsentState';
import { useEntitlement } from '../hooks/useEntitlement';
import { useNoticeSlot } from '../hooks/useNotice';
import { showPrivacyOptionsForm } from '../lib/ads/native';
import { getEntitlementController } from '../lib/billing/entitlementStore';
import { t, type StringKey } from '../lib/i18n';
import { getNoticeStore } from '../lib/notice/noticeStore';
import { PRIVACY_POLICY_URL } from '../lib/settings/config';
import { decideSettingsLayout, normalizeVersion } from '../lib/settings/settings.ts';

type Msg = { key: StringKey; tone: 'info' | 'error' | 'success' } | null;

export default function Settings() {
  const entitlement = useEntitlement();
  const consent = useConsentState();
  // 설정에는 입력 칸이 없다. 알림 줄은 바로 끼워 넣어도 오탭할 일이 없다.
  const { notice, dismiss } = useNoticeSlot(false);

  const layout = decideSettingsLayout({
    entitlement,
    privacyOptionsRequired: consent.privacyOptionsRequired,
    policyUrl: PRIVACY_POLICY_URL,
  });
  const version = normalizeVersion(Constants.expoConfig?.version);

  const [restoring, setRestoring] = useState(false);
  const restoringRef = useRef(false);
  const [restoreMsg, setRestoreMsg] = useState<Msg>(null);
  const [privacyMsg, setPrivacyMsg] = useState<Msg>(null);
  const privacyBusyRef = useRef(false);
  const [policyMsg, setPolicyMsg] = useState<Msg>(null);

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function onRestore() {
    if (restoringRef.current) return;
    restoringRef.current = true;
    setRestoring(true);
    setRestoreMsg(null);
    try {
      // 사용자가 직접 누른 복원이다. 같은 사건으로 알림 줄(premiumUnlocked)까지 띄우지 않고 이 결과 문구만 보인다.
      // 복원이 성공하지 못했는데 다른 경로(보류 결제 완료 등)로 승격됐다면 그 알림은 억제하지 않고 남긴다.
      const r = await getNoticeStore().suppress('premiumUnlocked', () => getEntitlementController().restore(), {
        handled: (res) => res === 'restored',
      });
      if (r === 'restored') {
        setRestoreMsg({ key: 'restoreDone', tone: 'success' });
      } else if (r === 'none') {
        setRestoreMsg({ key: 'restoreNone', tone: 'info' });
      } else {
        setRestoreMsg({ key: 'restoreFail', tone: 'error' });
      }
    } catch {
      setRestoreMsg({ key: 'restoreFail', tone: 'error' });
    } finally {
      restoringRef.current = false;
      setRestoring(false);
    }
  }

  async function onPrivacyChoices() {
    if (privacyBusyRef.current) return;
    privacyBusyRef.current = true;
    setPrivacyMsg(null);
    try {
      // 양식은 Google UMP 가 띄우고 닫히면 resolve 한다. 동의 결과는 SDK 가 저장하며 앱은 복사하지 않는다.
      await showPrivacyOptionsForm();
    } catch {
      setPrivacyMsg({ key: 'privacyChoicesFail', tone: 'error' });
    } finally {
      privacyBusyRef.current = false;
    }
  }

  async function onPolicy() {
    if (!PRIVACY_POLICY_URL) return;
    setPolicyMsg(null);
    try {
      await Linking.openURL(PRIVACY_POLICY_URL);
    } catch {
      setPolicyMsg({ key: 'policyOpenFail', tone: 'error' });
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.appBar}>
        <Pressable style={styles.backButton} accessibilityRole="button" accessibilityLabel={t('back')} onPress={goBack}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.appBarTitle} accessibilityRole="header">
          {t('settingsTitle')}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {notice && <NoticeCard notice={notice} onDismiss={dismiss} />}

        <Text style={styles.sectionTitle}>{t('settingsSectionPremium')}</Text>
        <View style={styles.card}>
          {layout.plan === 'premium' && <Text style={styles.active}>{t('premiumActive')}</Text>}
          {layout.plan === 'free' && <Text style={styles.status}>{t('settingsPlanFree')}</Text>}
          {layout.showGetPremium && (
            <Pressable style={styles.row} accessibilityRole="button" onPress={() => router.push('/premium')}>
              <Text style={styles.rowText}>{t('settingsGetPremium')}</Text>
            </Pressable>
          )}
          {/* 구매 후에도 복원은 남긴다(재설치 대비) */}
          <Pressable
            style={[styles.row, restoring && styles.disabled]}
            accessibilityRole="button"
            disabled={restoring}
            onPress={onRestore}>
            {restoring ? (
              <View style={styles.inline}>
                <ActivityIndicator color="#1a73e8" />
                <Text style={styles.rowText}>{t('restoring')}</Text>
              </View>
            ) : (
              <Text style={styles.rowText}>{t('restore')}</Text>
            )}
          </Pressable>
          {restoreMsg && <MessageLine msg={restoreMsg} />}
        </View>

        {layout.showAdsSection && (
          <>
            <Text style={styles.sectionTitle}>{t('settingsSectionAds')}</Text>
            <View style={styles.card}>
              {layout.showPrivacyChoices && (
                <Pressable style={styles.row} accessibilityRole="button" onPress={onPrivacyChoices}>
                  <Text style={styles.rowText}>{t('settingsPrivacyChoices')}</Text>
                </Pressable>
              )}
              {privacyMsg && <MessageLine msg={privacyMsg} />}
            </View>
          </>
        )}

        <Text style={styles.sectionTitle}>{t('settingsSectionAbout')}</Text>
        <View style={styles.card}>
          <Text style={styles.privacy}>{t('privacy')}</Text>
          {layout.showPolicy && (
            <Pressable style={styles.row} accessibilityRole="link" onPress={onPolicy}>
              <Text style={styles.rowText}>{t('settingsPolicy')}</Text>
            </Pressable>
          )}
          {policyMsg && <MessageLine msg={policyMsg} />}
          {version && (
            <View style={styles.versionRow}>
              <Text style={styles.versionLabel}>{t('settingsVersion')}</Text>
              <Text style={styles.versionValue}>{version}</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function MessageLine({ msg }: { msg: NonNullable<Msg> }) {
  return <Text style={[styles.message, styles[msg.tone]]}>{t(msg.key)}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  appBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 56 },
  backButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 22, color: '#222' },
  appBarTitle: { fontSize: 20, fontWeight: '700', color: '#111', marginLeft: 4 },
  content: { padding: 20, paddingTop: 8, gap: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: '#666', marginTop: 8 },
  card: { borderWidth: 1, borderColor: '#e5e5e5', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 4 },
  row: { minHeight: 48, justifyContent: 'center' },
  rowText: { color: '#1a73e8', fontSize: 16, fontWeight: '600' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  status: { fontSize: 15, color: '#444', paddingVertical: 12 },
  active: { fontSize: 15, color: '#137333', fontWeight: '700', paddingVertical: 12 },
  privacy: { fontSize: 13, color: '#666', paddingVertical: 12 },
  versionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48 },
  versionLabel: { fontSize: 15, color: '#444' },
  versionValue: { fontSize: 15, color: '#444' },
  message: { fontSize: 14, paddingBottom: 12 },
  error: { color: '#b3261e' },
  info: { color: '#444' },
  success: { color: '#137333' },
  disabled: { opacity: 0.6 },
});
