import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyError, runBatch, type CompressOutput, type RunnerDeps } from './runner.ts';
import { acceptAssets } from './selection.ts';
import { createSession, reduceSession, type ItemOutcome } from './session.ts';
import type { BatchItem } from './types.ts';

let seq = 0;
function makeItems(count: number): BatchItem[] {
  return acceptAssets(
    0,
    Array.from({ length: count }, (_, i) => ({ uri: `file:///cache/src${i}.jpg`, width: 4000, height: 3000, fileSize: 3_000_000 })),
    () => `it${++seq}`,
  ).items;
}

type Log = { events: string[]; finished: Map<string, ItemOutcome>; discarded: string[]; adopted: string[]; maxConcurrent: number };

function harness(opts: {
  compress?: (uri: string, width: number, kb: number) => Promise<CompressOutput>;
  cancelAfterStarts?: number;
  adopt?: RunnerDeps['adopt'];
  discard?: RunnerDeps['discard'];
}) {
  const log: Log = { events: [], finished: new Map(), discarded: [], adopted: [], maxConcurrent: 0 };
  let active = 0;
  let starts = 0;
  let cancelled = false;
  const deps: RunnerDeps = {
    compress:
      opts.compress ??
      (async (uri) => ({ uri: `${uri}.out.jpg`, bytes: 98_000, width: 1500, height: 1000, hit: true, unchanged: false })),
    adopt:
      opts.adopt ??
      ((uri, id) => {
        log.adopted.push(uri);
        return `file:///cache/kbfit-batch/s/${id}.jpg`;
      }),
    discard: opts.discard ?? ((uri) => void log.discarded.push(uri)),
    isCancelled: () => cancelled,
    onStart: (id) => {
      starts += 1;
      log.events.push(`start:${id}`);
      if (opts.cancelAfterStarts !== undefined && starts >= opts.cancelAfterStarts) cancelled = true;
    },
    onFinish: (id, outcome) => {
      log.events.push(`finish:${id}`);
      log.finished.set(id, outcome);
    },
  };
  const wrapped = deps.compress;
  deps.compress = async (uri, width, kb) => {
    active += 1;
    log.maxConcurrent = Math.max(log.maxConcurrent, active);
    try {
      return await wrapped(uri, width, kb);
    } finally {
      active -= 1;
    }
  };
  return { deps, log, cancel: () => (cancelled = true) };
}

test('순차 처리: 한 번에 한 장만 압축하고, 순서대로 start/finish 가 번갈아 온다', async () => {
  const items = makeItems(5);
  const h = harness({});
  const r = await runBatch(items, 100, h.deps);
  assert.deepEqual(r, { processed: 5, cancelled: false });
  assert.equal(h.log.maxConcurrent, 1);
  assert.deepEqual(
    h.log.events,
    items.flatMap((i) => [`start:${i.id}`, `finish:${i.id}`]),
  );
});

test('목표 달성 / 미달 / 이미 작음 분류와 결과 URI', async () => {
  const items = makeItems(3);
  const outputs: CompressOutput[] = [
    { uri: 'file:///cache/ImageManipulator/a.jpg', bytes: 99_000, width: 1500, height: 1000, hit: true, unchanged: false },
    { uri: 'file:///cache/ImageManipulator/b.jpg', bytes: 120_000, width: 300, height: 200, hit: false, unchanged: false },
    { uri: items[2].sourceUri, bytes: 50_000, width: 4000, height: 0, hit: true, unchanged: true },
  ];
  let n = 0;
  const h = harness({ compress: async () => outputs[n++] });
  await runBatch(items, 100, h.deps);
  const [a, b, c] = items.map((i) => h.log.finished.get(i.id));
  assert.equal(a?.status, 'hit');
  assert.equal(b?.status, 'missed');
  assert.equal(c?.status, 'unchanged');
  // 결과 파일은 세션 폴더로 옮겨진다. unchanged 는 옮기지도(adopt) 지우지도(discard) 않는다.
  assert.deepEqual(h.log.adopted, ['file:///cache/ImageManipulator/a.jpg', 'file:///cache/ImageManipulator/b.jpg']);
  assert.deepEqual(h.log.discarded, []);
  assert.equal(a?.status === 'hit' && a.resultUri, `file:///cache/kbfit-batch/s/${items[0].id}.jpg`);
});

test('부분 실패: 한 장이 던져도 나머지는 계속한다', async () => {
  const items = makeItems(4);
  let n = 0;
  const h = harness({
    compress: async (uri) => {
      n += 1;
      if (n === 2) throw new Error('could not decode image');
      return { uri: `${uri}.o`, bytes: 90_000, width: 1, height: 1, hit: true, unchanged: false };
    },
  });
  const r = await runBatch(items, 100, h.deps);
  assert.equal(r.processed, 4);
  const statuses = items.map((i) => h.log.finished.get(i.id)?.status);
  assert.deepEqual(statuses, ['hit', 'failed', 'hit', 'hit']);
  const failed = h.log.finished.get(items[1].id);
  assert.equal(failed?.status === 'failed' && failed.errorCode, 'decode');
});

test('이동(adopt) 실패는 원래 URI 를 그대로 쓴다(장은 실패가 아니다)', async () => {
  const items = makeItems(1);
  const h = harness({
    compress: async () => ({ uri: 'file:///cache/ImageManipulator/x.jpg', bytes: 1, width: 1, height: 1, hit: true, unchanged: false }),
    adopt: () => {
      throw new Error('move failed');
    },
  });
  await runBatch(items, 100, h.deps);
  const o = h.log.finished.get(items[0].id);
  assert.equal(o?.status, 'hit');
  assert.equal(o?.status === 'hit' && o.resultUri, 'file:///cache/ImageManipulator/x.jpg');
});

test('취소: 진행 중이던 장의 결과는 버려지고(discard) 이후 장은 시작하지 않으며 onFinish 도 부르지 않는다', async () => {
  const items = makeItems(5);
  const h = harness({ cancelAfterStarts: 2 }); // 2번째 장 시작 직후 취소 -> 그 장의 결과를 버린다
  const r = await runBatch(items, 100, h.deps);
  assert.equal(r.cancelled, true);
  assert.equal(r.processed, 1);
  assert.deepEqual(
    h.log.events,
    [`start:${items[0].id}`, `finish:${items[0].id}`, `start:${items[1].id}`],
  );
  assert.equal(h.log.finished.has(items[1].id), false);
  assert.deepEqual(h.log.discarded, [`${items[1].sourceUri}.out.jpg`]); // 두 번째 장이 만든 결과만
  assert.equal(h.log.adopted.includes(`${items[1].sourceUri}.out.jpg`), false); // 세션 폴더로 옮기지도 않는다
});

test('취소된 장이 unchanged 였다면 원본(결과 URI = 원본)은 절대 버리지 않는다', async () => {
  const items = makeItems(2);
  const h = harness({
    cancelAfterStarts: 1,
    compress: async (uri) => ({ uri, bytes: 10, width: 10, height: 0, hit: true, unchanged: true }),
  });
  const r = await runBatch(items, 100, h.deps);
  assert.equal(r.cancelled, true);
  assert.deepEqual(h.log.discarded, []);
});

test('시작 전에 이미 취소됐다면 아무것도 하지 않는다', async () => {
  const items = makeItems(3);
  const h = harness({});
  h.cancel();
  const r = await runBatch(items, 100, h.deps);
  assert.deepEqual(r, { processed: 0, cancelled: true });
  assert.deepEqual(h.log.events, []);
});

test('20장 처리: 리듀서와 이어 붙여도 모두 요약까지 도달한다', async () => {
  const items = makeItems(20);
  let s = reduceSession(createSession(), { type: 'add', items, limited: false });
  s = reduceSession(s, { type: 'start', targetKB: 100, used: 'premium' });
  const h = harness({});
  const r = await runBatch(items, 100, {
    ...h.deps,
    onStart: (id) => void (s = reduceSession(s, { type: 'itemStarted', id })),
    onFinish: (id, outcome) => void (s = reduceSession(s, { type: 'itemFinished', id, outcome })),
  });
  s = reduceSession(s, { type: 'processed' });
  assert.equal(r.processed, 20);
  assert.equal(s.phase, 'summary');
  assert.equal(s.items.filter((i) => i.status === 'hit').length, 20);
  assert.equal(h.log.maxConcurrent, 1);
});

test('classifyError: 내부 분류(진단용)', () => {
  assert.equal(classifyError(new Error('java.lang.OutOfMemoryError')), 'memory');
  assert.equal(classifyError(new Error('Could not decode image')), 'decode');
  assert.equal(classifyError(new Error('ENOSPC: no space left on device')), 'io');
  assert.equal(classifyError('???'), 'unknown');
  assert.equal(classifyError(undefined), 'unknown');
});
