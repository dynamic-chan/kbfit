// 목표 KB 선택: 프리셋 칩 5개 + 직접 입력 (H와 B 공통, docs/data.md 7-2). 입력은 숫자만, 최대 6자리까지 받고
// 최종 검증(1~99,999 정수)은 resolveTargetKb 가 한다. 숫자 키패드에는 완료 키가 없을 수 있어 호출 쪽 빈 곳 탭으로 닫는다.
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '../lib/i18n';
import { sanitizeTargetInput } from '../lib/targetKb';

export const PRESETS = [20, 50, 100, 200, 500];

type Props = {
  preset: number | null;
  custom: string;
  onPreset: (p: number) => void;
  onCustom: (v: string) => void;
  disabled?: boolean;
};

export function TargetPicker({ preset, custom, onPreset, onCustom, disabled }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t('target')}</Text>
      <View style={styles.chips}>
        {PRESETS.map((p) => {
          const active = !custom.trim() && preset === p;
          return (
            <Pressable
              key={p}
              disabled={disabled}
              style={[styles.chip, active && styles.chipActive, disabled && styles.disabled]}
              onPress={() => onPreset(p)}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{p} KB</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        style={[styles.input, disabled && styles.disabled]}
        editable={!disabled}
        placeholder={t('custom')}
        placeholderTextColor="#888"
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={6}
        value={custom}
        onChangeText={(v) => onCustom(sanitizeTargetInput(v))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  label: { fontSize: 14, fontWeight: '700', color: '#222', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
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
  disabled: { opacity: 0.5 },
});
