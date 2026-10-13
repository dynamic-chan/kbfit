import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatKb, formatSizeChange } from './rowText.ts';

test('formatKb: 1KB = 1000B, 소수 첫째 자리', () => {
  assert.equal(formatKb(98_200), '98.2 KB');
});

test('formatSizeChange: 원본 크기를 알면 "원본 → 결과"', () => {
  assert.equal(formatSizeChange(2_000_000, 98_200), '2000.0 KB → 98.2 KB');
});

test('formatSizeChange: 원본 크기가 0 이면 화살표 앞을 숨기고 결과만 표시한다', () => {
  assert.equal(formatSizeChange(0, 98_200), '98.2 KB');
});

test('formatSizeChange: 원본 크기가 없음/비정상이어도 결과만 표시한다', () => {
  assert.equal(formatSizeChange(undefined, 98_200), '98.2 KB');
  assert.equal(formatSizeChange(null, 98_200), '98.2 KB');
  assert.equal(formatSizeChange(Number.NaN, 98_200), '98.2 KB');
});

test('formatSizeChange: 결과 크기가 없으면 0.0 KB', () => {
  assert.equal(formatSizeChange(1_000_000, null), '1000.0 KB → 0.0 KB');
});
