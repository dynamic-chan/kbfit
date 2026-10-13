import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveAdUnitId } from './adUnitId.ts';

const TEST_ID = 'ca-app-pub-3940256099942544/6300978111';

test('환경 값이 없으면 테스트 ID', () => {
  assert.equal(resolveAdUnitId(undefined, TEST_ID), TEST_ID);
  assert.equal(resolveAdUnitId('', TEST_ID), TEST_ID);
  assert.equal(resolveAdUnitId('   ', TEST_ID), TEST_ID);
});

test('올바른 형식의 값은 앞뒤 공백을 제거해 사용', () => {
  assert.equal(resolveAdUnitId(' ca-app-pub-1234567890123456/1234567890 ', TEST_ID), 'ca-app-pub-1234567890123456/1234567890');
});

test('형식이 틀린 값은 모두 테스트 ID(앱 ID 형식, 자릿수 오류, 임의 문자열, 주입 시도)', () => {
  for (const bad of [
    'ca-app-pub-1234567890123456~1234567890', // 앱 ID 형식(~)
    'ca-app-pub-123/456',
    'ca-app-pub-1234567890123456/12345678901',
    'banner',
    'ca-app-pub-1234567890123456/1234567890\nextra',
    'ca-app-pub-1234567890123456/1234567890 ca-app-pub-1234567890123456/1234567890',
  ]) {
    assert.equal(resolveAdUnitId(bad, TEST_ID), TEST_ID, JSON.stringify(bad));
  }
});

test('문자열이 아닌 값도 테스트 ID', () => {
  assert.equal(resolveAdUnitId(123 as unknown as string, TEST_ID), TEST_ID);
  assert.equal(resolveAdUnitId(null as unknown as string, TEST_ID), TEST_ID);
});
