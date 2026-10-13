import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from './keyValueStore.ts';

test('메모리 저장소: set/get/remove', async () => {
  const s = createMemoryStore();
  assert.equal(await s.get('a'), null);
  await s.set('a', '1');
  assert.equal(await s.get('a'), '1');
  await s.remove('a');
  assert.equal(await s.get('a'), null);
  await s.remove('missing'); // 없는 키 삭제는 오류가 아니다
});

test('메모리 저장소: 초기값 주입', async () => {
  const s = createMemoryStore({ k: 'v' });
  assert.equal(await s.get('k'), 'v');
});
