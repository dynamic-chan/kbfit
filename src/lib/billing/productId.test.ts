import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidPlayProductId, resolvePremiumProductId } from './productId.ts';
import { PREMIUM_PRODUCT_ID } from './types.ts';

test('기본 상품 ID는 kbfit_premium', () => {
  assert.equal(PREMIUM_PRODUCT_ID, 'kbfit_premium');
  assert.equal(resolvePremiumProductId(undefined), 'kbfit_premium');
  assert.equal(resolvePremiumProductId(null), 'kbfit_premium');
  assert.equal(resolvePremiumProductId(''), 'kbfit_premium');
  assert.equal(resolvePremiumProductId('   '), 'kbfit_premium');
});

test('올바른 형식이면 덮어쓴다(공백은 제거)', () => {
  assert.equal(resolvePremiumProductId('kbfit_premium_v2'), 'kbfit_premium_v2');
  assert.equal(resolvePremiumProductId('  premium.unlock  '), 'premium.unlock');
  assert.equal(resolvePremiumProductId('1premium'), '1premium');
  assert.equal(resolvePremiumProductId('a'.repeat(40)), 'a'.repeat(40));
});

test('잘못된 형식은 기본값으로 돌아간다(던지지 않는다)', () => {
  for (const v of ['Premium', 'has space', 'a'.repeat(41), '_premium', '.premium', 'kbfit-premium', "x'; drop", '한글', 'a\nb', 'kbfit_premium\u0000']) {
    assert.equal(resolvePremiumProductId(v), 'kbfit_premium', JSON.stringify(v));
  }
  assert.equal(resolvePremiumProductId(5 as unknown as string), 'kbfit_premium');
});

test('isValidPlayProductId: 문자열만', () => {
  assert.equal(isValidPlayProductId('x'), true);
  for (const v of [undefined, null, 5, {}, '', 'X']) assert.equal(isValidPlayProductId(v), false);
});
