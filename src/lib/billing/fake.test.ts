import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../storage/keyValueStore.ts';
import {
  DEFAULT_FAKE_STATE,
  FAKE_BILLING_KEY,
  FAKE_BILLING_MARKER,
  FAKE_SCENARIOS,
  createFakeBilling,
  loadFakeState,
  normalizeFakeState,
  parseFakeInitial,
  type FakeScenario,
} from './fake.ts';

const NOW = 1_760_400_000_000;
const mk = (scenario: FakeScenario, extra: Partial<Parameters<typeof createFakeBilling>[0]> = {}) =>
  createFakeBilling({
    store: createMemoryStore(),
    initial: { scenario },
    now: () => NOW,
    sleep: async () => {},
    ...extra,
  });

test('시나리오는 정확히 7종이다', () => {
  assert.deepEqual(
    [...FAKE_SCENARIOS].sort(),
    ['billingUnavailable', 'cancel', 'fail', 'pending', 'priceError', 'refunded', 'success'].sort(),
  );
});

test('가짜 구현은 source=fake이고 고유 표식 문자열이 있다', () => {
  assert.equal(mk('success').source, 'fake');
  assert.equal(FAKE_BILLING_MARKER, 'KBFIT_FAKE_BILLING');
});

test('기본 가격은 실제 통화처럼 보이지 않는 표시', async () => {
  const p = await mk('success').getProduct('x');
  assert.deepEqual(p, { state: 'ok', localizedPrice: 'TEST $2.99' });
});

test('success: 구매 성공 후 보유 조회는 owned, 복원은 restored, 또 구매하면 alreadyOwned', async () => {
  const b = mk('success');
  assert.equal((await b.queryOwned('x')).result, 'notOwned');
  assert.equal(await b.restore('x'), 'none');
  assert.equal(await b.purchase('x'), 'success');
  assert.equal((await b.queryOwned('x')).result, 'owned');
  assert.equal(await b.restore('x'), 'restored');
  assert.equal(await b.purchase('x'), 'alreadyOwned');
});

test('cancel / pending / fail: 구매 결과만 다르고 보유 상태는 변하지 않는다', async () => {
  for (const [scenario, expected] of [
    ['cancel', 'cancelled'],
    ['pending', 'pending'],
    ['fail', 'error'],
  ] as const) {
    const b = mk(scenario);
    assert.equal(await b.purchase('x'), expected);
    assert.equal((await b.queryOwned('x')).result, 'notOwned', scenario);
  }
});

test('billingUnavailable: 가격 unavailable, 구매 unavailable, 조회/복원은 error (notOwned 아님)', async () => {
  const b = mk('billingUnavailable');
  assert.deepEqual(await b.getProduct('x'), { state: 'unavailable', localizedPrice: null });
  assert.equal(await b.purchase('x'), 'unavailable');
  assert.equal((await b.queryOwned('x')).result, 'error');
  assert.equal(await b.restore('x'), 'error');
});

test('priceError: 가격 error, 가격 문자열 없음', async () => {
  const p = await mk('priceError').getProduct('x');
  assert.deepEqual(p, { state: 'error', localizedPrice: null });
});

test('refunded: owned=true여도 보유 조회는 notOwned(성공 응답), 복원은 none', async () => {
  const b = mk('refunded', { initial: { scenario: 'refunded', owned: true } });
  const r = await b.queryOwned('x');
  assert.equal(r.result, 'notOwned');
  assert.equal(r.checkedAt, NOW);
  assert.equal(await b.restore('x'), 'none');
});

test('queryDelayMs: 조회/가격/복원에만 지연을 적용하고 구매에는 적용하지 않는다', async () => {
  const sleeps: number[] = [];
  const b = createFakeBilling({
    store: createMemoryStore(),
    initial: { scenario: 'success', queryDelayMs: 800 },
    now: () => NOW,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  await b.getProduct('x');
  await b.queryOwned('x');
  await b.restore('x');
  assert.deepEqual(sleeps, [800, 800, 800]);
  await b.purchase('x');
  assert.equal(sleeps.length, 3);
});

test('queryDelayMs 0이면 sleep을 부르지 않는다', async () => {
  const sleeps: number[] = [];
  const b = createFakeBilling({
    store: createMemoryStore(),
    now: () => NOW,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  await b.queryOwned('x');
  assert.equal(sleeps.length, 0);
});

test('normalize: 범위 밖/잘못된 값은 기본값으로 대체 (queryDelayMs 0~5000 정수)', () => {
  assert.equal(normalizeFakeState({ queryDelayMs: 5000 }).queryDelayMs, 5000);
  assert.equal(normalizeFakeState({ queryDelayMs: 5001 }).queryDelayMs, 0);
  assert.equal(normalizeFakeState({ queryDelayMs: -1 }).queryDelayMs, 0);
  assert.equal(normalizeFakeState({ queryDelayMs: 1.5 }).queryDelayMs, 0);
  assert.equal(normalizeFakeState({ queryDelayMs: '800' }).queryDelayMs, 0);
  assert.equal(normalizeFakeState({ scenario: 'nope' }).scenario, 'success');
  assert.equal(normalizeFakeState({ owned: 'yes' }).owned, false);
  assert.equal(normalizeFakeState({ price: '' }).price, DEFAULT_FAKE_STATE.price);
  assert.equal(normalizeFakeState({ price: 'x'.repeat(100) }).price, DEFAULT_FAKE_STATE.price);
  assert.deepEqual(normalizeFakeState(null), DEFAULT_FAKE_STATE);
  assert.deepEqual(normalizeFakeState([1, 2]), DEFAULT_FAKE_STATE);
});

test('저장된 가짜 상태: 손상/잘못된 필드는 무시하고 유효한 필드만 쓴다', async () => {
  assert.deepEqual(await loadFakeState(createMemoryStore()), {});
  assert.deepEqual(await loadFakeState(createMemoryStore({ [FAKE_BILLING_KEY]: '{broken' })), {});
  assert.deepEqual(await loadFakeState(createMemoryStore({ [FAKE_BILLING_KEY]: '[]' })), {});
  const partial = await loadFakeState(
    createMemoryStore({ [FAKE_BILLING_KEY]: JSON.stringify({ scenario: 'cancel', owned: 'x', queryDelayMs: 99999 }) }),
  );
  assert.deepEqual(partial, { scenario: 'cancel' });
});

test('가짜 보유 상태는 저장되어 새 인스턴스(앱 재시작)에서도 이어진다', async () => {
  const store = createMemoryStore();
  const a = createFakeBilling({ store, now: () => NOW, sleep: async () => {} });
  assert.equal(await a.purchase('x'), 'success');
  assert.ok(store.data.has(FAKE_BILLING_KEY));

  const b = createFakeBilling({ store, now: () => NOW, sleep: async () => {} });
  assert.equal((await b.queryOwned('x')).result, 'owned');
});

test('초기 설정(환경 값)은 저장된 시나리오보다 우선하고 owned는 저장값이 우선', async () => {
  const store = createMemoryStore({
    [FAKE_BILLING_KEY]: JSON.stringify({ scenario: 'cancel', owned: true, price: 'TEST $9', queryDelayMs: 10 }),
  });
  const b = createFakeBilling({
    store,
    initial: { scenario: 'refunded', owned: false },
    now: () => NOW,
    sleep: async () => {},
  });
  const s = await b.getState();
  assert.equal(s.scenario, 'refunded');
  assert.equal(s.owned, true);
  assert.equal(s.price, 'TEST $9');
  assert.equal(s.queryDelayMs, 10);
});

test('setScenario / setOwned는 저장된다', async () => {
  const store = createMemoryStore();
  const b = createFakeBilling({ store, now: () => NOW, sleep: async () => {} });
  await b.setScenario('pending');
  await b.setOwned(true);
  const saved = JSON.parse(store.data.get(FAKE_BILLING_KEY) as string);
  assert.equal(saved.scenario, 'pending');
  assert.equal(saved.owned, true);
});

test('가짜 저장 실패는 결제 흐름을 막지 않는다', async () => {
  const failing = {
    get: async () => null,
    set: async () => {
      throw new Error('io');
    },
    remove: async () => {},
  };
  const b = createFakeBilling({ store: failing, now: () => NOW, sleep: async () => {} });
  assert.equal(await b.purchase('x'), 'success');
});

test('parseFakeInitial: 환경 값(JSON)에서 유효한 필드만 골라 쓰고, 없거나 잘못된 값은 모두 빈 객체', () => {
  assert.deepEqual(parseFakeInitial(undefined), {});
  assert.deepEqual(parseFakeInitial(''), {});
  assert.deepEqual(parseFakeInitial('not json'), {});
  assert.deepEqual(parseFakeInitial('[]'), {});
  assert.deepEqual(parseFakeInitial('null'), {});
  assert.deepEqual(parseFakeInitial('{"scenario":"refunded","owned":true}'), { scenario: 'refunded', owned: true });
  // 잘못된 필드는 빠지고 기본값으로 덮어쓰지 않는다
  assert.deepEqual(parseFakeInitial('{"scenario":"nope","owned":"yes","queryDelayMs":99999,"price":""}'), {});
  assert.deepEqual(parseFakeInitial('{"queryDelayMs":800,"price":"TEST $1.00"}'), { queryDelayMs: 800, price: 'TEST $1.00' });
});
