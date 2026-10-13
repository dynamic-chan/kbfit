import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafeKey, createAtomicKeyValueStore, type FileOps } from './atomicKv.ts';

/**
 * 메모리 파일 시스템. expo-file-system 네이티브 동작을 흉내 낸다:
 * - write: 대상을 비운(truncate) 뒤 내용을 쓴다. 중간에 실패하면 일부만 남는다.
 * - move(overwrite): 대상을 먼저 지우고 이름을 바꾼다 (CopyMoveStrategy.kt / FileSystemPath.swift 확인).
 */
function fakeOps(hooks: { failWriteAfterTruncate?: boolean; crashAfterMoveDelete?: boolean } = {}) {
  const files = new Map<string, string>();
  const ops: FileOps = {
    exists: (name) => files.has(name),
    read: async (name) => {
      const v = files.get(name);
      if (v === undefined) throw new Error('ENOENT');
      return v;
    },
    write: (name, content) => {
      files.set(name, '');
      if (hooks.failWriteAfterTruncate) throw new Error('disk full');
      files.set(name, content);
    },
    move: (from, to) => {
      const v = files.get(from);
      if (v === undefined) throw new Error('ENOENT');
      files.delete(to);
      if (hooks.crashAfterMoveDelete) throw new Error('process killed');
      files.set(to, v);
      files.delete(from);
    },
    remove: (name) => {
      files.delete(name);
    },
  };
  return { ops, files, hooks };
}

test('set/get/remove 기본 동작과 덮어쓰기', async () => {
  const { ops, files } = fakeOps();
  const store = createAtomicKeyValueStore(ops);
  assert.equal(await store.get('k'), null);
  await store.set('k', 'one');
  await store.set('k', 'two');
  assert.equal(await store.get('k'), 'two');
  assert.deepEqual([...files.keys()], ['k.json'], '임시 파일이 남지 않는다');
  await store.remove('k');
  assert.equal(await store.get('k'), null);
  await store.remove('k'); // 없는 키 삭제는 오류가 아니다
});

test('쓰기가 도중에 실패해도 기존 값은 그대로다 (빈 파일이 남지 않는다)', async () => {
  const { ops, hooks } = fakeOps();
  const store = createAtomicKeyValueStore(ops);
  await store.set('k', '{"premium":true}');
  hooks.failWriteAfterTruncate = true;
  await assert.rejects(() => store.set('k', '{"premium":true,"v":2}'));
  assert.equal(await store.get('k'), '{"premium":true}');
});

test('이동 중 크래시(대상 삭제 직후)여도 완성된 임시 파일에서 새 값을 복구한다', async () => {
  const { ops, hooks } = fakeOps();
  const store = createAtomicKeyValueStore(ops);
  await store.set('k', 'old');
  hooks.crashAfterMoveDelete = true;
  await assert.rejects(() => store.set('k', 'new'));
  hooks.crashAfterMoveDelete = false;
  assert.equal(await store.get('k'), 'new');
  await store.set('k', 'newer'); // 복구 뒤 정상 쓰기
  assert.equal(await store.get('k'), 'newer');
});

test('remove는 임시 파일도 지운다 (해제한 프리미엄이 복구로 되살아나지 않는다)', async () => {
  const { ops, files, hooks } = fakeOps();
  const store = createAtomicKeyValueStore(ops);
  await store.set('k', 'old');
  hooks.crashAfterMoveDelete = true;
  await assert.rejects(() => store.set('k', 'new'));
  hooks.crashAfterMoveDelete = false;
  await store.remove('k');
  assert.equal(files.size, 0);
  assert.equal(await store.get('k'), null);
});

test('위험한 키는 거부한다', async () => {
  const { ops } = fakeOps();
  const store = createAtomicKeyValueStore(ops);
  for (const bad of ['', '../x', 'a/b', 'a\\b', 'a..b', 'x'.repeat(81)]) {
    assert.throws(() => assertSafeKey(bad), /Invalid storage key/, bad);
    await assert.rejects(() => store.get(bad), /Invalid storage key/, bad);
    await assert.rejects(() => store.set(bad, 'v'), /Invalid storage key/, bad);
    await assert.rejects(() => store.remove(bad), /Invalid storage key/, bad);
  }
  assertSafeKey('premium.entitlement-v1_x');
});
