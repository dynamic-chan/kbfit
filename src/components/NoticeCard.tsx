// 알림 줄 (docs/screens.md 2-1 9번, 5-2). 정보 톤 카드 한 줄(필요하면 줄바꿈) + 오른쪽 닫기 버튼(48dp).
// 구매 권유 버튼은 없다. 자동으로 사라지지 않고 사용자가 닫을 때까지 남는다. 오류 색을 쓰지 않는다.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../lib/i18n';
import type { NoticeKind } from '../lib/notice/notice.ts';

export function NoticeCard({ notice, onDismiss }: { notice: NoticeKind; onDismiss: () => void }) {
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{t(notice)}</Text>
      <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t('close')} onPress={onDismiss}>
        <Text style={styles.closeText}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f3f4',
    borderRadius: 12,
    paddingLeft: 14,
    minHeight: 48,
  },
  text: { flex: 1, color: '#333', fontSize: 14, paddingVertical: 10 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 16, color: '#555' },
});
