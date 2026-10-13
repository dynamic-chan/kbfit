import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runSave } from './saver.ts';
import { acceptAssets } from './selection.ts';
import type { BatchItem } from './types.ts';

let seq = 0;
function hits(count: number): BatchItem[] {
  return acceptAssets(
    0,
    Array.from({ length: count }, (_, i) => ({ uri: `file:///cache/s${i}.jpg`, width: 100, height: 100, fileSize: 1000 })),
    () => `s${++seq}`,
  ).items.map((it) => ({ ...it, status: 'hit' as const, resultUri: `file:///cache/kbfit-batch/x/${it.id}.jpg`, saveStatus: 'saving' as const }));
}

test('한 장의 저장 실패가 나머지를 막지 않는다', async () => {
  const items = hits(4);
  const saved: string[] = [];
  const results = new Map<string, boolean>();
  const r = await runSave(items, {
    save: async (uri) => {
      if (uri === items[1].resultUri) throw new Error('write failed');
      saved.push(uri);
    },
    onResult: (id, ok) => void results.set(id, ok),
  });
  assert.deepEqual(r, { saved: 3, failed: 1 });
  assert.deepEqual(saved, [items[0].resultUri, items[2].resultUri, items[3].resultUri]);
  assert.equal(results.get(items[1].id), false);
  assert.equal(results.get(items[3].id), true);
});

test('순차 저장: 동시에 두 장을 저장하지 않는다', async () => {
  const items = hits(5);
  let active = 0;
  let max = 0;
  await runSave(items, {
    save: async () => {
      active += 1;
      max = Math.max(max, active);
      await new Promise((r) => setTimeout(r, 1));
      active -= 1;
    },
    onResult: () => undefined,
  });
  assert.equal(max, 1);
});

test('결과 URI 가 없는 항목은 실패로 센다(저장하지 않는다)', async () => {
  const items = hits(2).map((it, i) => (i === 0 ? { ...it, resultUri: null } : it));
  const saved: string[] = [];
  const r = await runSave(items, { save: async (u) => void saved.push(u), onResult: () => undefined });
  assert.deepEqual(r, { saved: 1, failed: 1 });
  assert.equal(saved.length, 1);
});

test('취소되면 이후 장은 저장하지 않는다', async () => {
  const items = hits(3);
  let cancelled = false;
  const saved: string[] = [];
  const r = await runSave(items, {
    save: async (u) => {
      saved.push(u);
      cancelled = true;
    },
    onResult: () => undefined,
    isCancelled: () => cancelled,
  });
  assert.equal(saved.length, 1);
  assert.deepEqual(r, { saved: 1, failed: 0 });
});

test('빈 목록은 아무것도 하지 않는다', async () => {
  const r = await runSave([], { save: async () => assert.fail('호출되면 안 됨'), onResult: () => assert.fail('호출되면 안 됨') });
  assert.deepEqual(r, { saved: 0, failed: 0 });
});
