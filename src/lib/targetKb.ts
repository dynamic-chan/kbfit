// 목표 KB 입력 검증 (docs/data.md 7-2). UI와 분리된 순수 함수. H(단일 압축)와 B(일괄)가 공통으로 쓴다.
// 단위: 1 KB = 1000 B (compress.ts BYTES_PER_KB 와 같은 정책). 여기서는 KB 정수만 다룬다.

export const MIN_TARGET_KB = 1;
export const MAX_TARGET_KB = 99_999;
export const MAX_TARGET_DIGITS = 5;
/** 입력창이 허용하는 최대 자리수. 한 자리 더 받아 100000 같은 입력이 조용히 잘리지 않고 tooLarge로 판정되게 한다. */
export const MAX_INPUT_DIGITS = MAX_TARGET_DIGITS + 1;

export type TargetKbError =
  /** 직접 입력이 비었고 유효한 프리셋도 없음 */
  | 'empty'
  /** 0 */
  | 'zero'
  /** 99,999 초과 또는 정수가 아닌 프리셋 */
  | 'tooLarge';

export type TargetKbResult = { ok: true; kb: number } | { ok: false; reason: TargetKbError };

/** ASCII 숫자(0-9)만 남긴다. 전각/아라비아 숫자, 부호, 소수점, 지수 표기 문자는 모두 제거된다. */
function digitsOnly(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[^0-9]/g, '') : '';
}

/**
 * 입력창(onChangeText)용 필터. 숫자 외 문자와 앞자리 0을 제거한 뒤 최대 6자리(MAX_INPUT_DIGITS)까지만 남긴다.
 * 앞자리 0을 먼저 지우므로 `000100`은 `100`이다. 6자리(100000 이상)는 잘리지 않고 `parseTargetKb`에서 tooLarge가 된다.
 * 7자리 이상 붙여넣기는 앞 6자리만 남지만 그래도 99,999를 넘으므로 tooLarge다.
 * 주의: `0`만 입력하면 빈 문자열이 되어 parse는 empty다. zero 오류가 필요하면 필터 전 원문을 `parseTargetKb`에 넘긴다.
 */
export function sanitizeTargetInput(raw: string): string {
  return digitsOnly(raw).replace(/^0+/, '').slice(0, MAX_INPUT_DIGITS);
}

/**
 * 숫자 문자열 하나를 검증한다. 숫자 외 문자는 먼저 제거하고, 앞의 0은 제거해서 해석한다(`0100` = 100).
 * 빈 문자열(제거 후)은 `empty`.
 */
export function parseTargetKb(raw: string): TargetKbResult {
  const digits = digitsOnly(raw);
  if (digits === '') return { ok: false, reason: 'empty' };
  const trimmed = digits.replace(/^0+/, '');
  if (trimmed === '') return { ok: false, reason: 'zero' };
  // 길이로 먼저 거른다: 매우 긴 문자열을 Number로 바꿔 Infinity/정밀도 문제를 만들지 않는다.
  if (trimmed.length > MAX_TARGET_DIGITS) return { ok: false, reason: 'tooLarge' };
  const kb = Number(trimmed);
  if (kb > MAX_TARGET_KB) return { ok: false, reason: 'tooLarge' };
  return { ok: true, kb };
}

/**
 * 직접 입력과 선택된 프리셋에서 최종 목표 KB를 정한다.
 * - 직접 입력이 (숫자 제거 후) 비어 있으면 프리셋을 쓴다. 프리셋도 없으면 `empty`.
 * - 직접 입력이 있으면 프리셋보다 우선한다.
 * - 프리셋은 코드 상수지만 방어적으로 정수 1~99,999인지 확인한다.
 * 모든 오류는 화면에서 `invalidTarget` 한 문구로 보여준다.
 */
export function resolveTargetKb(custom: string, preset: number | null): TargetKbResult {
  const customResult = parseTargetKb(custom);
  if (customResult.ok || customResult.reason !== 'empty') return customResult;

  if (preset === null) return { ok: false, reason: 'empty' };
  if (!Number.isInteger(preset) || preset < MIN_TARGET_KB) {
    return { ok: false, reason: preset === 0 ? 'zero' : 'empty' };
  }
  if (preset > MAX_TARGET_KB) return { ok: false, reason: 'tooLarge' };
  return { ok: true, kb: preset };
}
