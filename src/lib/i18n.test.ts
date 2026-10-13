import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMessage, messages } from './i18n.ts';

test('{n} 자리표시자를 바꾼다', () => {
  assert.equal(formatMessage('{n} / 20 photos', { n: 7 }), '7 / 20 photos');
});

test('여러 자리표시자와 반복', () => {
  assert.equal(formatMessage('{done} of {total} ({done})', { done: 3, total: 20 }), '3 of 20 (3)');
});

test('params 에 없는 이름은 그대로 둔다', () => {
  assert.equal(formatMessage('Saved {n} of {total}', { n: 2 }), 'Saved 2 of {total}');
});

test('params 가 없으면 원문 그대로', () => {
  assert.equal(formatMessage('Compress {n} photos'), 'Compress {n} photos');
});

test('값은 문자열로만 이어 붙인다(자리표시자/특수 패턴 재해석 없음)', () => {
  assert.equal(formatMessage('{a}', { a: '{b}' }), '{b}');
  assert.equal(formatMessage('{a}', { a: '$&' }), '$&');
  assert.equal(formatMessage('x {n}', { n: 0 }), 'x 0');
});

test('프로토타입 키는 조회하지 않는다', () => {
  assert.equal(formatMessage('{constructor} {toString}', {}), '{constructor} {toString}');
});

test('en/ko 가 같은 키와 같은 자리표시자를 가진다', () => {
  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  const enKeys = Object.keys(messages.en).sort();
  assert.deepEqual(Object.keys(messages.ko).sort(), enKeys);
  for (const k of enKeys) {
    const key = k as keyof typeof messages.en;
    assert.deepEqual(placeholders(messages.ko[key]), placeholders(messages.en[key]), `placeholder mismatch: ${k}`);
    assert.notEqual(messages.en[key].trim(), '', `empty en: ${k}`);
    assert.notEqual(messages.ko[key].trim(), '', `empty ko: ${k}`);
  }
});

test('가격은 문구 키에 없다(Play 응답 문자열을 그대로 쓴다)', () => {
  for (const lang of [messages.en, messages.ko]) {
    for (const [k, v] of Object.entries(lang)) {
      assert.equal(/\$\s?\d|\d\s?달러|₩\s?\d|\d\s?원/.test(v), false, `숫자 가격 문구: ${k}`);
    }
  }
});
