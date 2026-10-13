import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EntitlementState } from '../billing/entitlement.ts';
import { authorizeRun, decideBatchEntry } from './entry.ts';
import { createTrialStore } from './trial.ts';

const loading: EntitlementState = { status: 'loading' };
const premium: EntitlementState = { status: 'premium', basis: 'play' };
const cachedPremium: EntitlementState = { status: 'premium', basis: 'cache' };
const free: EntitlementState = { status: 'free', basis: 'play' };
const freeNone: EntitlementState = { status: 'free', basis: 'none' };

test('체험권: 처음엔 0, grant 로 1, 중복 grant 는 누적되지 않는다 (data.md 9절)', () => {
  const s = createTrialStore();
  assert.equal(s.getCredits(), 0);
  s.grant();
  assert.equal(s.getCredits(), 1);
  s.grant();
  s.grant();
  assert.equal(s.getCredits(), 1);
});

test('consume 은 원자적: 같은 탭이 두 번 와도 한 번만 성공', () => {
  const s = createTrialStore();
  s.grant();
  assert.equal(s.consume(), true);
  assert.equal(s.consume(), false);
  assert.equal(s.getCredits(), 0);
});

test('체험권이 0이면 consume 은 실패한다', () => {
  const s = createTrialStore();
  assert.equal(s.consume(), false);
});

test('clear: 프리미엄이 되면 0으로', () => {
  const s = createTrialStore();
  s.grant();
  s.clear();
  assert.equal(s.getCredits(), 0);
  assert.equal(s.consume(), false);
});

test('구독자는 값이 바뀔 때만 불린다', () => {
  const s = createTrialStore();
  const seen: number[] = [];
  const off = s.subscribe((c) => seen.push(c));
  s.grant();
  s.grant(); // 변화 없음
  s.consume();
  s.consume(); // 변화 없음
  off();
  s.grant();
  assert.deepEqual(seen, [1, 0]);
});

test('구독자가 던져도 상태 전환을 막지 않는다', () => {
  const s = createTrialStore();
  s.subscribe(() => {
    throw new Error('boom');
  });
  s.grant();
  assert.equal(s.getCredits(), 1);
});

test('진입 판정: 프리미엄 또는 체험권이면 B, 없으면 G, 판정 전이면 기다린다 (screens.md 1절)', () => {
  assert.equal(decideBatchEntry(loading, 0), 'wait');
  assert.equal(decideBatchEntry(loading, 1), 'wait'); // 체험권이 있어도 판정이 끝나기 전엔 G를 띄우지 않는다
  assert.equal(decideBatchEntry(premium, 0), 'batch');
  assert.equal(decideBatchEntry(cachedPremium, 0), 'batch');
  assert.equal(decideBatchEntry(free, 1), 'batch');
  assert.equal(decideBatchEntry(free, 0), 'gate');
  assert.equal(decideBatchEntry(freeNone, 0), 'gate');
  assert.equal(decideBatchEntry({ status: 'free', basis: 'unverified' }, 0), 'gate');
});

test('실행 권한: 프리미엄은 체험권을 소모하지 않는다', () => {
  const s = createTrialStore();
  s.grant();
  const r = authorizeRun(premium, s);
  assert.deepEqual(r, { ok: true, used: 'premium' });
  assert.equal(s.getCredits(), 1);
});

test('실행 권한: 체험권은 시작 순간 한 번만 소모된다 (원자성, 더블 탭)', () => {
  const s = createTrialStore();
  s.grant();
  const first = authorizeRun(free, s);
  const second = authorizeRun(free, s);
  assert.deepEqual(first, { ok: true, used: 'trial' });
  assert.deepEqual(second, { ok: false });
  assert.equal(s.getCredits(), 0);
});

test('실행 권한: 프리미엄도 체험권도 없으면 시작하지 않는다(G 로)', () => {
  const s = createTrialStore();
  assert.deepEqual(authorizeRun(free, s), { ok: false });
  assert.deepEqual(authorizeRun(freeNone, s), { ok: false });
});

test('실행 권한: 판정 전(loading)에는 체험권을 소모하지 않고 거절한다', () => {
  const s = createTrialStore();
  s.grant();
  assert.deepEqual(authorizeRun(loading, s), { ok: false });
  assert.equal(s.getCredits(), 1); // 소모 없음
});

test('체험권으로 실행한 뒤 다시 실행하면 G(거절)가 된다 (A7 e)', () => {
  const s = createTrialStore();
  s.grant();
  assert.equal(authorizeRun(free, s).ok, true);
  assert.equal(decideBatchEntry(free, s.getCredits()), 'gate');
  assert.equal(authorizeRun(free, s).ok, false);
});
