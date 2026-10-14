// Play 어댑터 테스트: 가짜 포트를 주입한다(docs/billing-research.md 7절 표의 행들). 네이티브/expo-iap 는 로드하지 않는다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createPlayBilling } from './play.ts';
import type { PlayPort } from './playPort.ts';
import type { BillingService } from './types.ts';

const PID = 'kbfit_premium';
const NOW = 1_760_400_000_000;

function item(productId: string, purchaseState: string, extra: Record<string, unknown> = {}) {
  return { productId, purchaseState, purchaseToken: `tok-${productId}`, store: 'play', ...extra };
}

type PortOverrides = {
  init?: () => Promise<boolean>;
  fetch?: (skus: string[]) => Promise<unknown>;
  buy?: (sku: string) => Promise<unknown>;
  available?: () => Promise<unknown>;
  finish?: (purchase: unknown) => Promise<void>;
};

function setup(over: PortOverrides = {}, opts: { timeoutMs?: number; ackRetryDelayMs?: number } = {}) {
  const calls = {
    init: 0,
    fetch: [] as string[][],
    buy: [] as string[],
    available: 0,
    finish: [] as unknown[],
  };
  const port: PlayPort = {
    async initConnection() {
      calls.init += 1;
      return over.init ? over.init() : true;
    },
    async fetchProducts(skus) {
      calls.fetch.push(skus);
      return over.fetch ? over.fetch(skus) : [];
    },
    async requestPurchase(sku) {
      calls.buy.push(sku);
      return over.buy ? over.buy(sku) : [];
    },
    async getAvailablePurchases() {
      calls.available += 1;
      return over.available ? over.available() : [];
    },
    async finishTransaction(purchase) {
      calls.finish.push(purchase);
      if (over.finish) await over.finish(purchase);
    },
  };
  const billing = createPlayBilling({
    loadPort: () => port,
    now: () => NOW,
    timeoutMs: opts.timeoutMs ?? 2000,
    ackRetryDelayMs: opts.ackRetryDelayMs ?? 1,
  });
  return { billing, calls };
}

/** 밖에서 resolve/reject 하는 promise. */
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise<void>((r) => setTimeout(r, 5));

/** work 가 ms 안에 끝나면 그 값, 아니면 'late'. */
function within<T>(work: Promise<T>, ms: number): Promise<T | 'late'> {
  return Promise.race([work, new Promise<'late'>((r) => setTimeout(() => r('late'), ms))]);
}

function rejecting(value: unknown): () => Promise<never> {
  return () => Promise.reject(value);
}

const hang = () => new Promise<never>(() => {});

// ---------------------------------------------------------------------------
// queryOwned (7-2)
// ---------------------------------------------------------------------------

test('queryOwned: 정상 + 빈 배열이면 notOwned (유일한 미보유 경로)', async () => {
  const { billing, calls } = setup({ available: async () => [] });
  assert.deepEqual(await billing.queryOwned(PID), { result: 'notOwned', checkedAt: NOW });
  assert.equal(calls.init, 1);
  assert.equal(calls.finish.length, 0);
});

test('queryOwned: 다른 상품만 보유하면 notOwned', async () => {
  const { billing, calls } = setup({ available: async () => [item('some_other_product', 'purchased')] });
  assert.equal((await billing.queryOwned(PID)).result, 'notOwned');
  assert.equal(calls.finish.length, 0); // 다른 상품은 승인하지 않는다
});

test('queryOwned: 승인된 보유는 owned, 승인 호출 없음', async () => {
  const { billing, calls } = setup({
    available: async () => [item(PID, 'purchased', { isAcknowledgedAndroid: true })],
  });
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  assert.equal(calls.finish.length, 0);
});

test('queryOwned: 미승인 보유는 owned 이고 원본 구매로 승인을 시도한다', async () => {
  const raw = item(PID, 'purchased', { isAcknowledgedAndroid: false });
  const { billing, calls } = setup({ available: async () => [raw] });
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  assert.equal(calls.finish.length, 1);
  assert.equal(calls.finish[0], raw);
});

test('queryOwned: 승인이 실패해도(reject/시간 초과) owned 판정은 그대로', async () => {
  for (const finish of [rejecting({ code: 'service-error' }), rejecting('x'), hang]) {
    const { billing, calls } = setup(
      { available: async () => [item(PID, 'purchased')], finish },
      { timeoutMs: 30 },
    );
    assert.equal((await billing.queryOwned(PID)).result, 'owned');
    assert.equal(calls.finish.length, 1);
  }
});

test('queryOwned/restore: 승인이 끝나지 않아도 owned/restored 를 기다리지 않고 즉시 돌려준다', async () => {
  const raw = item(PID, 'purchased', { isAcknowledgedAndroid: false });
  // 시간 제한(1000ms)보다 훨씬 짧은 300ms 안에 응답해야 한다. 승인 포트는 끝나지 않는다.
  const q = setup({ available: async () => [raw], finish: hang }, { timeoutMs: 1000 });
  assert.deepEqual(await within(q.billing.queryOwned(PID), 300), { result: 'owned', checkedAt: NOW });
  assert.equal(q.calls.finish.length, 1); // 승인은 뒤에서 시작됐다
  const r = setup({ available: async () => [raw], finish: hang }, { timeoutMs: 1000 });
  assert.equal(await within(r.billing.restore(PID), 300), 'restored');
  assert.equal(r.calls.finish.length, 1);
});

test('queryOwned: 뒤에서 한 승인이 실패해도 삼키고, 다음 조회에서 다시 시도한다', async () => {
  let fails = true;
  const { billing, calls } = setup({
    available: async () => [item(PID, 'purchased')],
    finish: async () => {
      if (fails) throw { code: 'service-error' };
    },
  });
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  await tick(); // 뒤에서 도는 승인이 실패로 끝나게 한다
  fails = false;
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  await tick();
  assert.equal(calls.finish.length, 2);
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  await tick();
  assert.equal(calls.finish.length, 2); // 승인에 성공한 토큰은 다시 승인하지 않는다
});

test('같은 토큰의 승인이 겹치면 하나로 합친다 (queryOwned 동시 호출, purchase 와 queryOwned 겹침)', async () => {
  // queryOwned 두 번을 동시에
  const gate = deferred();
  const a = setup({ available: async () => [item(PID, 'purchased')], finish: () => gate.promise });
  const [r1, r2] = await Promise.all([a.billing.queryOwned(PID), a.billing.queryOwned(PID)]);
  assert.equal(r1.result, 'owned');
  assert.equal(r2.result, 'owned');
  assert.equal(a.calls.finish.length, 1);
  gate.resolve();
  await tick();

  // purchase 의 승인이 진행 중일 때 포그라운드 복귀로 queryOwned 가 돈다(같은 토큰, 다른 객체)
  const gate2 = deferred();
  const b = setup({
    buy: async () => [item(PID, 'purchased', { isAcknowledgedAndroid: false })],
    available: async () => [item(PID, 'purchased', { isAcknowledgedAndroid: false })],
    finish: () => gate2.promise,
  });
  const purchasing = b.billing.purchase(PID);
  while (b.calls.finish.length === 0) await tick();
  assert.equal((await b.billing.queryOwned(PID)).result, 'owned');
  assert.equal(b.calls.finish.length, 1); // 두 번째 승인이 나가지 않는다
  gate2.resolve();
  assert.equal(await purchasing, 'success');
  assert.equal(b.calls.finish.length, 1);
});

test('이미 승인에 성공한 토큰은 (목록이 아직 미승인으로 보여도) 다시 승인하지 않는다', async () => {
  const { billing, calls } = setup({
    buy: async () => [item(PID, 'purchased')],
    available: async () => [item(PID, 'purchased', { isAcknowledgedAndroid: false })],
  });
  assert.equal(await billing.purchase(PID), 'success');
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  assert.equal(await billing.restore(PID), 'restored');
  await tick();
  assert.equal(calls.finish.length, 1);
});

test('queryOwned: 보류만 있으면 pending (승인하지 않는다)', async () => {
  const { billing, calls } = setup({ available: async () => [item(PID, 'pending')] });
  assert.equal((await billing.queryOwned(PID)).result, 'pending');
  assert.equal(calls.finish.length, 0);
});

test('queryOwned: 일치 항목이 unknown 상태뿐이면 error (미보유로 보지 않는다)', async () => {
  const { billing } = setup({ available: async () => [item(PID, 'unknown')] });
  assert.equal((await billing.queryOwned(PID)).result, 'error');
});

test('queryOwned: 조회가 throw 하면 어떤 값이든 error — notOwned 가 되지 않는다', async () => {
  const thrown: unknown[] = [
    { code: 'network-error' },
    { code: 'service-unavailable' },
    { code: 'service-disconnected' },
    { code: 'not-prepared' },
    { code: 'item-not-owned' }, // Play 의 ITEM_NOT_OWNED: 이름이 "미보유"처럼 보여도 오류다
    { code: 'unknown' },
    new Error('no code'),
    'a string',
    undefined,
    null,
  ];
  for (const e of thrown) {
    const { billing } = setup({ available: rejecting(e) });
    const r = await billing.queryOwned(PID);
    assert.equal(r.result, 'error', JSON.stringify(e));
    assert.equal(r.checkedAt, NOW);
  }
});

test('queryOwned: 알 수 없는 응답 형태는 error', async () => {
  const bad: unknown[] = [
    null,
    undefined,
    {},
    'x',
    5,
    [null],
    [{}],
    [{ productId: PID }],
    [{ productId: PID, purchaseState: 'bogus' }],
    [{ productId: PID, purchaseState: 'purchased', ids: 'x' }],
    [item('other', 'purchased'), { weird: true }], // 한 항목이라도 해석 불가면 전체를 믿지 않는다
    [item('other', 'something-new')], // 다른 상품이라도 알 수 없는 상태면 믿지 않는다
  ];
  for (const v of bad) {
    const { billing } = setup({ available: async () => v });
    assert.equal((await billing.queryOwned(PID)).result, 'error', JSON.stringify(v));
  }
});

test('queryOwned: 연결 실패(throw/false/시간 초과)는 error 이고 조회를 시도하지 않는다', async () => {
  for (const init of [rejecting({ code: 'init-connection' }), rejecting(new Error('x')), async () => false, hang]) {
    const { billing, calls } = setup({ init }, { timeoutMs: 30 });
    assert.equal((await billing.queryOwned(PID)).result, 'error');
    assert.equal(calls.available, 0);
  }
});

test('queryOwned: 조회 시간 초과는 error', async () => {
  const { billing } = setup({ available: hang }, { timeoutMs: 30 });
  assert.equal((await billing.queryOwned(PID)).result, 'error');
});

test('queryOwned: 포트 로드 실패는 error (notOwned 아님), 다음 호출에서 다시 로드한다', async () => {
  let loads = 0;
  const port: PlayPort = {
    initConnection: async () => true,
    fetchProducts: async () => [],
    requestPurchase: async () => [],
    getAvailablePurchases: async () => [],
    finishTransaction: async () => {},
  };
  const billing = createPlayBilling({
    loadPort: () => {
      loads += 1;
      if (loads === 1) throw new Error('Cannot find native module');
      return port;
    },
    now: () => NOW,
  });
  assert.equal((await billing.queryOwned(PID)).result, 'error');
  assert.equal((await billing.queryOwned(PID)).result, 'notOwned');
  assert.equal(loads, 2);
});

test('queryOwned: 상품 ID 형식이 틀리면 Play 에 묻지 않고 error', async () => {
  const { billing, calls } = setup();
  for (const id of ['', 'Bad Id', 'UPPER', 'a'.repeat(41), '_x', "x'; drop"]) {
    assert.equal((await billing.queryOwned(id)).result, 'error', id);
  }
  assert.equal(calls.init, 0);
});

test('연결은 한 번만 하고, 실패하면 다음 호출에서 다시 시도한다', async () => {
  let n = 0;
  const { billing, calls } = setup({
    init: async () => {
      n += 1;
      if (n === 1) throw { code: 'service-unavailable' };
      return true;
    },
  });
  assert.equal((await billing.queryOwned(PID)).result, 'error');
  assert.equal((await billing.queryOwned(PID)).result, 'notOwned');
  assert.equal((await billing.queryOwned(PID)).result, 'notOwned');
  assert.equal(calls.init, 2);
});

test('연결 끊김(not-prepared) 오류 뒤에는 다시 연결한다', async () => {
  let n = 0;
  const { billing, calls } = setup({
    available: async () => {
      n += 1;
      if (n === 1) throw { code: 'not-prepared' };
      return [];
    },
  });
  assert.equal((await billing.queryOwned(PID)).result, 'error');
  assert.equal((await billing.queryOwned(PID)).result, 'notOwned');
  assert.equal(calls.init, 2);
});

// ---------------------------------------------------------------------------
// restore (7-3)
// ---------------------------------------------------------------------------

test('restore: 표(7-3)의 각 행', async () => {
  const run = async (available: () => Promise<unknown>) => {
    const { billing, calls } = setup({ available });
    return { result: await billing.restore(PID), calls };
  };
  assert.equal((await run(async () => [item(PID, 'purchased', { isAcknowledgedAndroid: true })])).result, 'restored');
  assert.equal((await run(async () => [])).result, 'none');
  assert.equal((await run(async () => [item('other', 'purchased')])).result, 'none');
  assert.equal((await run(async () => [item(PID, 'pending')])).result, 'none');
  assert.equal((await run(async () => [item(PID, 'unknown')])).result, 'error');
  assert.equal((await run(rejecting({ code: 'network-error' }))).result, 'error');
  assert.equal((await run(async () => 'garbage')).result, 'error');
  const unacked = await run(async () => [item(PID, 'purchased')]);
  assert.equal(unacked.result, 'restored');
  assert.equal(unacked.calls.finish.length, 1); // 복원에도 승인 포함
});

test('restore: 승인이 실패해도 restored', async () => {
  const { billing } = setup({ available: async () => [item(PID, 'purchased')], finish: rejecting({ code: 'service-error' }) });
  assert.equal(await billing.restore(PID), 'restored');
});

test('restore/queryOwned: 어떤 실패 입력도 notOwned/none 이 되지 않는다 (프리미엄이 풀리면 안 된다)', async () => {
  const failures: (() => Promise<unknown>)[] = [
    rejecting({ code: 'network-error' }),
    rejecting(undefined),
    rejecting('boom'),
    async () => null,
    async () => ({ purchases: [] }), // 감싼 객체는 배열이 아니다
    async () => [{ productId: PID, purchaseState: 'purchased-ish' }],
    hang,
  ];
  for (const available of failures) {
    const { billing } = setup({ available }, { timeoutMs: 30 });
    assert.notEqual((await billing.queryOwned(PID)).result, 'notOwned');
    assert.equal(await billing.restore(PID), 'error');
  }
  const noInit = setup({ init: rejecting(new Error('x')) });
  assert.equal(await noInit.billing.restore(PID), 'error');
});

// ---------------------------------------------------------------------------
// getProduct (7-4)
// ---------------------------------------------------------------------------

test('getProduct: 정상이면 Play 가 준 가격 문자열 그대로', async () => {
  const { billing, calls } = setup({
    fetch: async () => [{ id: PID, displayPrice: 'US$2.99', productStatusAndroid: 'ok' }],
  });
  assert.deepEqual(await billing.getProduct(PID), { state: 'ok', localizedPrice: 'US$2.99' });
  assert.deepEqual(calls.fetch, [[PID]]);
});

test('getProduct: 미등록(빈 결과/자리표시 객체/상태 not-found 등)은 unavailable', async () => {
  const cases: unknown[] = [
    [],
    [{ id: 'other', displayPrice: '$1' }],
    [{ id: PID, displayPrice: '', productStatusAndroid: 'not-found' }],
    [{ id: PID, displayPrice: '', productStatusAndroid: 'unknown' }],
    [{ id: PID, displayPrice: '$2.99', productStatusAndroid: 'no-offers-available' }],
    [{ id: PID, displayPrice: '' }],
  ];
  for (const v of cases) {
    const { billing } = setup({ fetch: async () => v });
    assert.deepEqual(await billing.getProduct(PID), { state: 'unavailable', localizedPrice: null }, JSON.stringify(v));
  }
});

test('getProduct: 응답 형태 이상은 error', async () => {
  for (const v of [null, {}, 'x', [null], [{ id: PID, displayPrice: 299 }]]) {
    const { billing } = setup({ fetch: async () => v });
    assert.deepEqual(await billing.getProduct(PID), { state: 'error', localizedPrice: null }, JSON.stringify(v));
  }
});

test('getProduct: throw 코드에 따라 unavailable / error', async () => {
  for (const code of [
    'billing-unavailable',
    'iap-not-available',
    'feature-not-supported',
    'init-connection',
    'sku-not-found',
    'item-unavailable',
  ]) {
    const { billing } = setup({ fetch: rejecting({ code }) });
    assert.equal((await billing.getProduct(PID)).state, 'unavailable', code);
  }
  for (const e of [{ code: 'network-error' }, { code: 'service-unavailable' }, { code: 'not-prepared' }, { code: 'unknown' }, new Error('x'), undefined]) {
    const { billing } = setup({ fetch: rejecting(e) });
    assert.deepEqual(await billing.getProduct(PID), { state: 'error', localizedPrice: null }, JSON.stringify(e));
  }
});

test('getProduct: 연결 실패 분류, 포트 로드 실패는 unavailable, 시간 초과는 error', async () => {
  assert.equal((await setup({ init: rejecting({ code: 'billing-unavailable' }) }).billing.getProduct(PID)).state, 'unavailable');
  assert.equal((await setup({ init: async () => false }).billing.getProduct(PID)).state, 'unavailable');
  assert.equal((await setup({ init: rejecting({ code: 'network-error' }) }).billing.getProduct(PID)).state, 'error');
  assert.equal((await setup({ fetch: hang }, { timeoutMs: 30 }).billing.getProduct(PID)).state, 'error');
  const noPort = createPlayBilling({
    loadPort: () => {
      throw new Error('boom');
    },
  });
  assert.deepEqual(await noPort.getProduct(PID), { state: 'unavailable', localizedPrice: null });
  const expoGo = setup({ init: rejecting(new Error("Cannot find native module 'ExpoIap'")) });
  assert.equal((await expoGo.billing.getProduct(PID)).state, 'unavailable');
});

// ---------------------------------------------------------------------------
// purchase (7-5)
// ---------------------------------------------------------------------------

test('purchase: 성공은 승인에 성공한 뒤에만 success (일회성 in-app 으로 요청, 원본 구매로 승인)', async () => {
  const raw = item(PID, 'purchased', { isAcknowledgedAndroid: false });
  const { billing, calls } = setup({ buy: async () => [raw] });
  assert.equal(await billing.purchase(PID), 'success');
  assert.deepEqual(calls.buy, [PID]);
  assert.equal(calls.finish.length, 1);
  assert.equal(calls.finish[0], raw);
});

test('purchase: 이미 승인된 구매는 승인 호출 없이 success', async () => {
  const { billing, calls } = setup({ buy: async () => [item(PID, 'purchased', { isAcknowledgedAndroid: true })] });
  assert.equal(await billing.purchase(PID), 'success');
  assert.equal(calls.finish.length, 0);
});

test('purchase: 승인이 (재시도까지) 계속 실패하면 error (success 가 아니다)', async () => {
  for (const finish of [rejecting({ code: 'service-error' }), rejecting({ code: 'network-error' }), rejecting(undefined), hang]) {
    const { billing, calls } = setup({ buy: async () => [item(PID, 'purchased')], finish }, { timeoutMs: 30 });
    assert.equal(await billing.purchase(PID), 'error');
    assert.equal(calls.finish.length, 2); // 처음 + 짧은 지연 뒤 1회 재시도
  }
});

test('purchase: 첫 승인이 실패하고 재시도가 성공하면 success', async () => {
  for (const firstFailure of [rejecting({ code: 'service-error' }), hang]) {
    let n = 0;
    const { billing, calls } = setup(
      {
        buy: async () => [item(PID, 'purchased')],
        finish: () => {
          n += 1;
          return n === 1 ? firstFailure() : Promise.resolve();
        },
      },
      { timeoutMs: 30 },
    );
    assert.equal(await billing.purchase(PID), 'success');
    assert.equal(calls.finish.length, 2);
  }
});

test('purchase: 재시도는 승인이 필요한 구매마다 1회뿐이고, 이미 승인된 것은 건드리지 않는다', async () => {
  const { billing, calls } = setup({
    buy: async () => [item(PID, 'purchased', { purchaseToken: 'a' }), item(PID, 'purchased', { purchaseToken: 'b', isAcknowledgedAndroid: true })],
    finish: rejecting({ code: 'service-error' }),
  });
  assert.equal(await billing.purchase(PID), 'error');
  assert.equal(calls.finish.length, 2); // 'a' 만 2회
});

test('purchase: 승인 실패(error) 뒤 다음 queryOwned 가 미승인 구매를 찾아 승인을 재시도하고 owned', async () => {
  let acked = false;
  let finishFails = true;
  const raw = () => item(PID, 'purchased', { isAcknowledgedAndroid: acked });
  const { billing, calls } = setup({
    buy: async () => [raw()],
    available: async () => [raw()],
    finish: async () => {
      if (finishFails) throw { code: 'service-error' };
      acked = true;
    },
  });
  assert.equal(await billing.purchase(PID), 'error'); // 승인 실패: 아직 프리미엄을 주지 않는다
  finishFails = false;
  assert.equal((await billing.queryOwned(PID)).result, 'owned'); // 재조회가 승인을 다시 시도
  await tick(); // 승인은 뒤에서 수행된다
  assert.equal(calls.finish.length, 3); // purchase 안 2회(처음 + 재시도) + queryOwned 1회
  assert.equal(acked, true);
  assert.equal((await billing.queryOwned(PID)).result, 'owned');
  await tick();
  assert.equal(calls.finish.length, 3); // 승인된 뒤에는 더 시도하지 않는다
});

test('purchase: 보류는 pending (승인하지 않는다)', async () => {
  const { billing, calls } = setup({ buy: async () => [item(PID, 'pending')] });
  assert.equal(await billing.purchase(PID), 'pending');
  assert.equal(calls.finish.length, 0);
});

test('purchase: user-cancelled reject 는 cancelled', async () => {
  for (const code of ['user-cancelled', 'user-canceled', 'E_USER_CANCELED']) {
    const { billing, calls } = setup({ buy: rejecting({ code }) });
    assert.equal(await billing.purchase(PID), 'cancelled', code);
    assert.equal(calls.finish.length, 0);
  }
});

test('purchase: 의미 불명 resolve(빈 배열/다른 상품/unknown 상태/이상한 형태)는 error', async () => {
  for (const v of [[], [item('other', 'purchased')], [item(PID, 'unknown')], null, undefined, {}, [null]]) {
    const { billing, calls } = setup({ buy: async () => v });
    assert.equal(await billing.purchase(PID), 'error', JSON.stringify(v));
    assert.equal(calls.finish.length, 0);
  }
});

test('purchase: pending/deferred-payment reject 는 pending', async () => {
  for (const code of ['pending', 'deferred-payment']) {
    const { billing } = setup({ buy: rejecting({ code }) });
    assert.equal(await billing.purchase(PID), 'pending', code);
  }
});

test('purchase: already-owned reject 는 보유 조회로 확인한 뒤에만 alreadyOwned', async () => {
  const owned = setup({ buy: rejecting({ code: 'already-owned' }), available: async () => [item(PID, 'purchased', { isAcknowledgedAndroid: true })] });
  assert.equal(await owned.billing.purchase(PID), 'alreadyOwned');
  assert.equal(owned.calls.available, 1);

  const unacked = setup({ buy: rejecting({ code: 'already-owned' }), available: async () => [item(PID, 'purchased')] });
  assert.equal(await unacked.billing.purchase(PID), 'alreadyOwned');
  assert.equal(unacked.calls.finish.length, 1); // 미승인이면 승인 시도

  const pending = setup({ buy: rejecting({ code: 'already-owned' }), available: async () => [item(PID, 'pending')] });
  assert.equal(await pending.billing.purchase(PID), 'pending');

  // 라이브러리가 already-owned 라고 해도 확인되지 않으면 프리미엄을 주지 않는다
  for (const available of [async () => [], async () => [item('other', 'purchased')], async () => [item(PID, 'unknown')], rejecting({ code: 'network-error' }), async () => 'bad']) {
    const s = setup({ buy: rejecting({ code: 'already-owned' }), available });
    assert.equal(await s.billing.purchase(PID), 'error');
  }
});

test('purchase: 사용 불가 계열 reject 는 unavailable', async () => {
  for (const code of ['billing-unavailable', 'iap-not-available', 'feature-not-supported', 'init-connection', 'sku-not-found', 'item-unavailable']) {
    const { billing } = setup({ buy: rejecting({ code }) });
    assert.equal(await billing.purchase(PID), 'unavailable', code);
  }
});

test('purchase: 그 밖의 reject(네트워크/서비스/개발자 오류/알 수 없음/코드 없음)는 error', async () => {
  for (const e of [
    { code: 'network-error' },
    { code: 'service-error' },
    { code: 'service-unavailable' },
    { code: 'developer-error' },
    { code: 'activity-unavailable' },
    { code: 'interrupted' },
    { code: 'unknown' },
    { code: 'brand-new-code' },
    new Error('no code'),
    undefined,
  ]) {
    const { billing, calls } = setup({ buy: rejecting(e) });
    assert.equal(await billing.purchase(PID), 'error', JSON.stringify(e));
    assert.equal(calls.finish.length, 0);
  }
});

test('purchase: 연결 실패 분류와 포트 로드 실패', async () => {
  const a = setup({ init: rejecting({ code: 'init-connection' }) });
  assert.equal(await a.billing.purchase(PID), 'unavailable');
  assert.equal(a.calls.buy.length, 0);
  assert.equal(await setup({ init: async () => false }).billing.purchase(PID), 'unavailable');
  assert.equal(await setup({ init: rejecting({ code: 'network-error' }) }).billing.purchase(PID), 'error');
  assert.equal(await setup({ init: rejecting(new Error("Cannot find native module 'ExpoIap'")) }).billing.purchase(PID), 'unavailable');
  const noPort = createPlayBilling({
    loadPort: () => {
      throw new Error('boom');
    },
  });
  assert.equal(await noPort.purchase(PID), 'unavailable');
});

test('purchase: 상품 ID 형식이 틀리면 결제 창을 띄우지 않고 unavailable', async () => {
  const { billing, calls } = setup();
  assert.equal(await billing.purchase('Bad Id'), 'unavailable');
  assert.equal(calls.init, 0);
  assert.equal(calls.buy.length, 0);
});

// ---------------------------------------------------------------------------
// 구조 보장
// ---------------------------------------------------------------------------

test('source 는 play', () => {
  const b: BillingService = createPlayBilling({
    loadPort: () => {
      throw new Error('not loaded');
    },
  });
  assert.equal(b.source, 'play');
});

test('소비(consume) 호출은 코드에 존재하지 않고, 승인은 isConsumable:false 로만 한다', () => {
  const dir = join(process.cwd(), 'src', 'lib', 'billing');
  for (const file of ['play.ts', 'playPort.ts', 'playMapping.ts']) {
    const src = readFileSync(join(dir, file), 'utf8');
    assert.equal(/consumePurchase/i.test(src), false, `${file}: consume 함수 이름`);
    assert.equal(/isConsumable\s*:\s*(true|\w)/.test(src.replace(/isConsumable\s*:\s*false/g, '')), false, `${file}: isConsumable 은 false 만`);
  }
  const port = readFileSync(join(dir, 'playPort.ts'), 'utf8');
  assert.match(port, /isConsumable:\s*false/);
  // 훅과 restorePurchases 는 쓰지 않는다(빈 결과와 오류를 구분할 수 없다).
  const code = port.replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/useIAP|restorePurchases/.test(code), false);
});
