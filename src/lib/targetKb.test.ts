import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTargetKb, resolveTargetKb, sanitizeTargetInput } from './targetKb.ts';

test('sanitize: 숫자 외 문자를 모두 제거한다 (data.md 9절)', () => {
  assert.equal(sanitizeTargetInput('-5'), '5');
  assert.equal(sanitizeTargetInput('abc'), '');
  assert.equal(sanitizeTargetInput('1.5'), '15');
  assert.equal(sanitizeTargetInput('1.2.3'), '123');
  assert.equal(sanitizeTargetInput('.'), '');
  assert.equal(sanitizeTargetInput('1e3'), '13');
  assert.equal(sanitizeTargetInput(' 100 '), '100');
  assert.equal(sanitizeTargetInput('1,000'), '1000');
});

test('sanitize: 아라비아/전각 숫자는 0-9가 아니라서 제거된다', () => {
  assert.equal(sanitizeTargetInput('٣٠'), '');
  assert.equal(sanitizeTargetInput('１００'), '');
  assert.equal(sanitizeTargetInput('1００2'), '12');
});

test('sanitize: 앞자리 0을 제거한 뒤 최대 6자리까지만 허용한다', () => {
  assert.equal(sanitizeTargetInput('99999'), '99999');
  assert.equal(sanitizeTargetInput('1234567890'), '123456');
});

test('sanitize: 앞자리 0은 자르기 전에 제거한다 (000100이 10KB로 둔갑하지 않는다)', () => {
  assert.equal(sanitizeTargetInput('0100'), '100');
  assert.equal(sanitizeTargetInput('000100'), '100');
  assert.equal(sanitizeTargetInput('0'), '');
  assert.equal(sanitizeTargetInput('000'), '');
  assert.equal(sanitizeTargetInput(''), '');
  assert.deepEqual(parseTargetKb(sanitizeTargetInput('000100')), { ok: true, kb: 100 });
});

test('sanitize: 100000은 조용히 10000으로 잘리지 않고 tooLarge로 판정된다', () => {
  assert.equal(sanitizeTargetInput('100000'), '100000');
  assert.deepEqual(parseTargetKb(sanitizeTargetInput('100000')), { ok: false, reason: 'tooLarge' });
  assert.deepEqual(resolveTargetKb(sanitizeTargetInput('100000'), 100), { ok: false, reason: 'tooLarge' });
});

test('sanitize: 0만 입력하면 빈 문자열이 되어 parse는 empty (zero 안내는 parse에 원문을 넘길 때)', () => {
  assert.deepEqual(parseTargetKb(sanitizeTargetInput('0')), { ok: false, reason: 'empty' });
  assert.deepEqual(parseTargetKb('0'), { ok: false, reason: 'zero' });
});

test('sanitize: 문자열이 아닌 값이 들어와도 던지지 않는다', () => {
  assert.equal(sanitizeTargetInput(undefined as unknown as string), '');
  assert.equal(sanitizeTargetInput(null as unknown as string), '');
  assert.equal(sanitizeTargetInput(42 as unknown as string), '');
});

test('parse: 정상 범위 경계 1과 99999', () => {
  assert.deepEqual(parseTargetKb('1'), { ok: true, kb: 1 });
  assert.deepEqual(parseTargetKb('99999'), { ok: true, kb: 99_999 });
  assert.deepEqual(parseTargetKb('100'), { ok: true, kb: 100 });
});

test('parse: 앞의 0은 제거해서 해석한다', () => {
  assert.deepEqual(parseTargetKb('0100'), { ok: true, kb: 100 });
  assert.deepEqual(parseTargetKb('000100'), { ok: true, kb: 100 });
});

test('parse: 0과 00은 zero', () => {
  assert.deepEqual(parseTargetKb('0'), { ok: false, reason: 'zero' });
  assert.deepEqual(parseTargetKb('00'), { ok: false, reason: 'zero' });
});

test('parse: 100000과 그 이상은 tooLarge (붙여넣기 포함)', () => {
  assert.deepEqual(parseTargetKb('100000'), { ok: false, reason: 'tooLarge' });
  assert.deepEqual(parseTargetKb('9'.repeat(400)), { ok: false, reason: 'tooLarge' });
});

test('parse: 빈 값/숫자 없는 값은 empty', () => {
  assert.deepEqual(parseTargetKb(''), { ok: false, reason: 'empty' });
  assert.deepEqual(parseTargetKb('abc'), { ok: false, reason: 'empty' });
  assert.deepEqual(parseTargetKb('.'), { ok: false, reason: 'empty' });
  assert.deepEqual(parseTargetKb('٣٠'), { ok: false, reason: 'empty' });
});

test('parse: 부호/소수/지수는 문자가 제거된 뒤 정수로 해석된다', () => {
  assert.deepEqual(parseTargetKb('-5'), { ok: true, kb: 5 });
  assert.deepEqual(parseTargetKb('1.5'), { ok: true, kb: 15 });
  assert.deepEqual(parseTargetKb('1e3'), { ok: true, kb: 13 });
  assert.deepEqual(parseTargetKb('Infinity'), { ok: false, reason: 'empty' });
  assert.deepEqual(parseTargetKb('NaN'), { ok: false, reason: 'empty' });
});

test('resolve: 직접 입력이 비면 프리셋을 쓴다', () => {
  assert.deepEqual(resolveTargetKb('', 100), { ok: true, kb: 100 });
  assert.deepEqual(resolveTargetKb('abc', 50), { ok: true, kb: 50 });
});

test('resolve: 직접 입력이 있으면 프리셋보다 우선한다', () => {
  assert.deepEqual(resolveTargetKb('30', 100), { ok: true, kb: 30 });
});

test('resolve: 입력도 프리셋도 없으면 empty', () => {
  assert.deepEqual(resolveTargetKb('', null), { ok: false, reason: 'empty' });
});

test('resolve: 잘못된 직접 입력은 프리셋이 있어도 오류 (조용히 프리셋으로 바꾸지 않는다)', () => {
  assert.deepEqual(resolveTargetKb('0', 100), { ok: false, reason: 'zero' });
  assert.deepEqual(resolveTargetKb('100000', 100), { ok: false, reason: 'tooLarge' });
});

test('resolve: 프리셋 값도 방어적으로 검증한다', () => {
  assert.deepEqual(resolveTargetKb('', 0), { ok: false, reason: 'zero' });
  assert.deepEqual(resolveTargetKb('', 100_000), { ok: false, reason: 'tooLarge' });
  assert.equal(resolveTargetKb('', 1.5).ok, false);
  assert.equal(resolveTargetKb('', Number.NaN).ok, false);
});
