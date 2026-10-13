import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptAssets } from './selection.ts';
import {
  createSession,
  deriveSaveState,
  needsLeaveConfirm,
  reduceSession,
  saveCandidates,
  saveProgress,
  summarize,
  type BatchSession,
  type ItemOutcome,
  type SessionAction,
} from './session.ts';
import type { BatchItem } from './types.ts';

let seq = 0;
const pick = (count: number): BatchItem[] =>
  acceptAssets(
    0,
    Array.from({ length: count }, (_, i) => ({ uri: `file:///cache/p${i}.jpg`, width: 4000, height: 3000, fileSize: 2_000_000 })),
    () => `id${++seq}`,
  ).items;

function run(state: BatchSession, ...actions: SessionAction[]): BatchSession {
  return actions.reduce(reduceSession, state);
}

function configured(count = 3): BatchSession {
  return run(createSession(), { type: 'add', items: pick(count), limited: false });
}

const hit = (id: string): ItemOutcome => ({
  status: 'hit',
  resultUri: `file:///cache/kbfit-batch/s/${id}.jpg`,
  resultBytes: 98_000,
  resultWidth: 1500,
  resultHeight: 1000,
});

const missed = (id: string): ItemOutcome => ({
  status: 'missed',
  resultUri: `file:///cache/kbfit-batch/s/${id}.jpg`,
  resultBytes: 100_800,
  resultWidth: 300,
  resultHeight: 200,
});

test('초기: select 단계, 항목 없음', () => {
  const s = createSession();
  assert.equal(s.phase, 'select');
  assert.equal(s.items.length, 0);
  assert.equal(s.targetKB, null);
});

test('add: 항목이 생기면 configure, 20장을 넘지 않는다 (D5 방어)', () => {
  const s = run(createSession(), { type: 'add', items: [...pick(20), ...pick(5)], limited: false });
  assert.equal(s.phase, 'configure');
  assert.equal(s.items.length, 20);
  assert.equal(s.limitNotice, 20); // 호출자가 limited 를 안 줘도 잘렸으면 안내
});

test('add: 18장 + 5장 -> 2장만 추가, limitNotice=2', () => {
  let s = run(createSession(), { type: 'add', items: pick(18), limited: false });
  s = run(s, { type: 'add', items: pick(5), limited: false });
  assert.equal(s.items.length, 20);
  assert.equal(s.limitNotice, 2);
});

test('limitNotice 는 다음 조작(삭제/추가/시작)에서 사라진다', () => {
  let s = run(createSession(), { type: 'add', items: pick(20), limited: true });
  assert.equal(s.limitNotice, 20);
  s = run(s, { type: 'remove', id: s.items[0].id });
  assert.equal(s.limitNotice, null);
  s = run(s, { type: 'add', items: pick(1), limited: true });
  assert.notEqual(s.limitNotice, null);
  s = run(s, { type: 'start', targetKB: 100, used: 'premium' });
  assert.equal(s.limitNotice, null);
});

test('remove: 0장이 되면 select 로 돌아간다', () => {
  let s = configured(1);
  s = run(s, { type: 'remove', id: s.items[0].id });
  assert.equal(s.phase, 'select');
});

test('start: 장수 0 이거나 configure 가 아니면 시작하지 않는다 (재진입 방지)', () => {
  const empty = reduceSession(createSession(), { type: 'start', targetKB: 100, used: 'trial' });
  assert.equal(empty.phase, 'select');

  let s = configured(2);
  s = reduceSession(s, { type: 'start', targetKB: 100, used: 'trial' });
  assert.equal(s.phase, 'processing');
  const again = reduceSession(s, { type: 'start', targetKB: 50, used: 'premium' });
  assert.equal(again, s); // 두 번째 start 는 무시: targetKB/usedEntitlement 가 바뀌지 않는다
  assert.equal(again.targetKB, 100);
  assert.equal(again.usedEntitlement, 'trial');
});

test('처리 중에는 사진 추가/삭제를 받지 않는다', () => {
  const s = run(configured(2), { type: 'start', targetKB: 100, used: 'premium' });
  assert.equal(reduceSession(s, { type: 'add', items: pick(1), limited: false }), s);
  assert.equal(reduceSession(s, { type: 'remove', id: s.items[0].id }), s);
});

test('부분 실패: 한 장이 실패해도 나머지는 계속되고 요약에 개수가 나온다', () => {
  let s = run(configured(5), { type: 'start', targetKB: 100, used: 'premium' });
  const [a, b, c, d, e] = s.items.map((i) => i.id);
  s = run(
    s,
    { type: 'itemStarted', id: a },
    { type: 'itemFinished', id: a, outcome: hit(a) },
    { type: 'itemStarted', id: b },
    { type: 'itemFinished', id: b, outcome: { status: 'unchanged', resultBytes: 61_000 } },
    { type: 'itemStarted', id: c },
    { type: 'itemFinished', id: c, outcome: missed(c) },
    { type: 'itemStarted', id: d },
    { type: 'itemFinished', id: d, outcome: { status: 'failed', errorCode: 'decode' } },
    { type: 'itemStarted', id: e },
    { type: 'itemFinished', id: e, outcome: hit(e) },
    { type: 'processed' },
  );
  assert.equal(s.phase, 'summary');
  assert.deepEqual(summarize(s.items), { total: 5, ok: 2, miss: 1, small: 1, fail: 1 });
});

test('D1: 저장 대상은 hit 만 (미달/이미 작음/실패 제외)', () => {
  let s = run(configured(4), { type: 'start', targetKB: 100, used: 'premium' });
  const [a, b, c, d] = s.items.map((i) => i.id);
  s = run(
    s,
    { type: 'itemFinished', id: a, outcome: hit(a) },
    { type: 'itemFinished', id: b, outcome: missed(b) },
    { type: 'itemFinished', id: c, outcome: { status: 'unchanged', resultBytes: 1 } },
    { type: 'itemFinished', id: d, outcome: { status: 'failed', errorCode: 'io' } },
    { type: 'processed' },
  );
  assert.deepEqual(saveCandidates(s.items).map((i) => i.id), [a]);
  assert.equal(s.items[1].saveStatus, 'notApplicable');
  assert.equal(s.items[2].saveStatus, 'notApplicable');
});

test('unchanged: resultUri 는 원본 URI 다(결과 파일이 따로 없다)', () => {
  let s = run(configured(1), { type: 'start', targetKB: 100, used: 'premium' });
  const id = s.items[0].id;
  s = run(s, { type: 'itemFinished', id, outcome: { status: 'unchanged', resultBytes: 61_000 } });
  assert.equal(s.items[0].resultUri, s.items[0].sourceUri);
});

test('저장: 일부 실패 -> partial, 재시도 대상은 실패한 것만', () => {
  let s = run(configured(3), { type: 'start', targetKB: 100, used: 'premium' });
  const ids = s.items.map((i) => i.id);
  for (const id of ids) s = run(s, { type: 'itemFinished', id, outcome: hit(id) });
  s = run(s, { type: 'processed' });
  assert.equal(deriveSaveState(s.items), 'idle');

  s = run(s, { type: 'saveStarted', ids });
  assert.equal(deriveSaveState(s.items), 'saving');
  s = run(
    s,
    { type: 'saveResult', id: ids[0], ok: true },
    { type: 'saveResult', id: ids[1], ok: false },
    { type: 'saveResult', id: ids[2], ok: true },
  );
  assert.equal(deriveSaveState(s.items), 'partial');
  assert.deepEqual(saveProgress(s.items), { total: 3, saved: 2, failed: 1, pending: 0, saving: 0 });
  assert.deepEqual(saveCandidates(s.items).map((i) => i.id), [ids[1]]);

  // 다시 저장 -> 성공
  s = run(s, { type: 'saveStarted', ids: [ids[1]] }, { type: 'saveResult', id: ids[1], ok: true });
  assert.equal(deriveSaveState(s.items), 'done');
  assert.equal(saveCandidates(s.items).length, 0);
});

test('저장: 전부 실패(권한 거부 등) -> failed', () => {
  let s = run(configured(2), { type: 'start', targetKB: 100, used: 'premium' });
  const ids = s.items.map((i) => i.id);
  for (const id of ids) s = run(s, { type: 'itemFinished', id, outcome: hit(id) });
  s = run(s, { type: 'processed' }, { type: 'saveStarted', ids });
  for (const id of ids) s = run(s, { type: 'saveResult', id, ok: false });
  assert.equal(deriveSaveState(s.items), 'failed');
});

test('전부 실패하면 저장할 것이 없다 (batchNothingToSave)', () => {
  let s = run(configured(2), { type: 'start', targetKB: 100, used: 'premium' });
  for (const it of s.items) s = run(s, { type: 'itemFinished', id: it.id, outcome: { status: 'failed', errorCode: 'unknown' } });
  s = run(s, { type: 'processed' });
  assert.equal(saveProgress(s.items).total, 0);
  assert.equal(saveCandidates(s.items).length, 0);
  assert.equal(deriveSaveState(s.items), 'idle');
});

test('reset: 새 세션', () => {
  const s = run(configured(3), { type: 'reset' });
  assert.deepEqual(s, createSession());
});

test('처리 중이 아닐 때 itemStarted/processed 는 무시된다', () => {
  const s = configured(1);
  assert.equal(reduceSession(s, { type: 'processed' }), s);
  assert.equal(reduceSession(s, { type: 'itemStarted', id: s.items[0].id }), s);
});

// ---- 나가기/더 압축하기 확인 판정 (qa 결함 1) ----
test('needsLeaveConfirm: 처리 중이면 확인이 필요하다', () => {
  const s = run(configured(2), { type: 'start', targetKB: 100, used: 'trial' });
  assert.equal(needsLeaveConfirm(s.phase, s.items), true);
});

test('needsLeaveConfirm: 요약에서 저장하지 않은 목표 달성 결과가 있으면 확인이 필요하다 (더 압축하기 경로 포함)', () => {
  let s = run(configured(2), { type: 'start', targetKB: 100, used: 'trial' });
  s = run(s, { type: 'itemFinished', id: s.items[0].id, outcome: hit(s.items[0].id) });
  s = run(s, { type: 'itemFinished', id: s.items[1].id, outcome: hit(s.items[1].id) }, { type: 'processed' });
  assert.equal(s.phase, 'summary');
  assert.equal(needsLeaveConfirm(s.phase, s.items), true);
});

test('needsLeaveConfirm: 모두 저장했으면 확인이 필요 없다', () => {
  let s = run(configured(1), { type: 'start', targetKB: 100, used: 'premium' });
  const id = s.items[0].id;
  s = run(
    s,
    { type: 'itemFinished', id, outcome: hit(id) },
    { type: 'processed' },
    { type: 'saveStarted', ids: [id] },
    { type: 'saveResult', id, ok: true },
  );
  assert.equal(needsLeaveConfirm(s.phase, s.items), false);
});

test('needsLeaveConfirm: 저장할 결과가 없으면(전부 미달/작음/실패) 확인이 필요 없다', () => {
  let s = run(configured(2), { type: 'start', targetKB: 100, used: 'premium' });
  s = run(
    s,
    { type: 'itemFinished', id: s.items[0].id, outcome: missed(s.items[0].id) },
    { type: 'itemFinished', id: s.items[1].id, outcome: { status: 'failed', errorCode: 'io' } },
    { type: 'processed' },
  );
  assert.equal(needsLeaveConfirm(s.phase, s.items), false);
});

test('needsLeaveConfirm: 설정 단계는 확인이 필요 없다', () => {
  const s = configured(2);
  assert.equal(needsLeaveConfirm(s.phase, s.items), false);
});
