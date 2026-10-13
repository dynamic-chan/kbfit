import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../storage/keyValueStore.ts';
import {
  canShowBanner,
  createEntitlementController,
  deriveEvent,
  isPremium,
  type EntitlementEvent,
  type EntitlementState,
} from './entitlement.ts';
import { ENTITLEMENT_KEY } from './entitlementCache.ts';
import { createFakeBilling } from './fake.ts';
import type { BillingService, OwnedResult, PurchaseResult, RestoreResult } from './types.ts';

const NOW = 1_760_400_000_000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PID = 'test_product';

type Owned = OwnedResult['result'] | 'throw';

/** 응답을 순서대로 돌려주는 가짜 결제. 큐가 비면 마지막 값을 반복한다. */
function stubBilling(opts: {
  owned?: Owned[];
  purchase?: PurchaseResult;
  restore?: RestoreResult;
  purchaseGate?: Promise<void>;
  source?: 'play' | 'fake';
}) {
  const queue = [...(opts.owned ?? ['error'])];
  const calls = { queryOwned: 0, purchase: 0, restore: 0 };
  const billing: BillingService = {
    source: opts.source ?? 'play',
    async getProduct() {
      return { state: 'ok', localizedPrice: 'TEST' };
    },
    async purchase() {
      calls.purchase += 1;
      if (opts.purchaseGate) await opts.purchaseGate;
      return opts.purchase ?? 'success';
    },
    async queryOwned() {
      calls.queryOwned += 1;
      const next = queue.length > 1 ? (queue.shift() as Owned) : (queue[0] as Owned);
      if (next === 'throw') throw new Error('boom');
      return { result: next, checkedAt: NOW };
    },
    async restore() {
      calls.restore += 1;
      return opts.restore ?? 'none';
    },
  };
  return { billing, calls };
}

function cacheJson(over: Record<string, unknown> = {}): string {
  return JSON.stringify({ v: 1, premium: true, lastVerifiedAt: NOW - HOUR, source: 'play', ...over });
}

function setup(
  billing: BillingService,
  initial: Record<string, string> = {},
  extra: { sleeps?: number[]; nowFn?: () => number } = {},
) {
  const store = createMemoryStore(initial);
  const events: { state: EntitlementState; event: EntitlementEvent | null }[] = [];
  const sleeps = extra.sleeps ?? [];
  const ctl = createEntitlementController({
    billing,
    store,
    productId: PID,
    now: extra.nowFn ?? (() => NOW),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    recheckDelayMs: 1234,
  });
  ctl.subscribe((state, event) => events.push({ state, event }));
  return { ctl, store, events, sleeps };
}

test('초기 상태는 loading이고 배너를 그리지 않는다', () => {
  const { billing } = stubBilling({});
  const { ctl } = setup(billing);
  assert.deepEqual(ctl.getState(), { status: 'loading' });
  assert.equal(canShowBanner(ctl.getState()), false);
  assert.equal(isPremium(ctl.getState()), false);
});

test('캐시 없음: loadCache 후 free/none, 배너 미표시 (Play 확인 전)', async () => {
  const { billing, calls } = stubBilling({});
  const { ctl } = setup(billing);
  await ctl.loadCache();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'none' });
  assert.equal(canShowBanner(ctl.getState()), false);
  assert.equal(calls.queryOwned, 0, 'loadCache는 Play를 부르지 않는다');
});

test('캐시 premium: Play 확인을 기다리지 않고 즉시 premium/cache', async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const { billing } = stubBilling({ owned: ['owned'] });
  const slow: BillingService = {
    ...billing,
    queryOwned: async (id) => {
      await gate;
      return billing.queryOwned(id);
    },
  };
  const { ctl } = setup(slow, { [ENTITLEMENT_KEY]: cacheJson() });
  const started = ctl.start();
  await ctl.loadCache();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'cache' });
  assert.equal(canShowBanner(ctl.getState()), false);
  release();
  await started;
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'play' });
});

test('캐시 없음 + Play 보유(재설치 자동 복원): free/none -> premium/play, unlocked 이벤트', async () => {
  const { billing } = stubBilling({ owned: ['owned'] });
  const { ctl, store, events } = setup(billing);
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'play' });
  assert.ok(store.data.has(ENTITLEMENT_KEY), '캐시가 저장되어야 함');
  const unlocked = events.filter((e) => e.event === 'unlocked');
  assert.equal(unlocked.length, 1);
});

test('캐시 premium 최초 판정(loading -> premium/cache)은 알림 이벤트가 아니다', async () => {
  const { billing } = stubBilling({ owned: ['owned'] });
  const { ctl, events } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.equal(events.filter((e) => e.event !== null).length, 0);
});

test('캐시 없음 + Play 오류: free/unverified, 이 상태에서는 배너 허용', async () => {
  const { billing } = stubBilling({ owned: ['error'] });
  const { ctl } = setup(billing);
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'unverified' });
  assert.equal(canShowBanner(ctl.getState()), true);
});

test('Play 호출이 throw 해도 오류로 취급하고 앱은 죽지 않는다', async () => {
  const { billing } = stubBilling({ owned: ['throw'] });
  const { ctl } = setup(billing);
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'unverified' });
});

test('unverified 이후 다시 확인해 보유면 즉시 승격', async () => {
  const { billing } = stubBilling({ owned: ['error', 'owned'] });
  const { ctl, events } = setup(billing);
  await ctl.start();
  await ctl.verify();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'play' });
  assert.equal(events.filter((e) => e.event === 'unlocked').length, 1);
});

test('캐시 premium + Play 오류(오프라인): 캐시 유지, lastVerifiedAt 갱신 없음', async () => {
  const { billing } = stubBilling({ owned: ['error'] });
  const raw = cacheJson({ lastVerifiedAt: NOW - 12 * DAY });
  const { ctl, store } = setup(billing, { [ENTITLEMENT_KEY]: raw });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'cache' });
  assert.equal(store.data.get(ENTITLEMENT_KEY), raw);
});

test('캐시 premium + 성공 + 미보유 2회: 해제, 캐시 삭제, revoked 이벤트, 재조회 대기 1회', async () => {
  const { billing, calls } = stubBilling({ owned: ['notOwned', 'notOwned'] });
  const { ctl, store, events, sleeps } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'play' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
  assert.equal(calls.queryOwned, 2);
  assert.deepEqual(sleeps, [1234]);
  assert.equal(events.filter((e) => e.event === 'revoked').length, 1);
  assert.equal(canShowBanner(ctl.getState()), true);
});

test('오탐 방지: 첫 미보유 후 재조회가 보유면 해제하지 않는다', async () => {
  const { billing } = stubBilling({ owned: ['notOwned', 'owned'] });
  const { ctl, store, events } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'play' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
  assert.equal(events.filter((e) => e.event === 'revoked').length, 0);
});

test('환불 해제는 성공+미보유일 때만: 첫 미보유 후 재조회가 오류면 캐시 유지', async () => {
  const { billing } = stubBilling({ owned: ['notOwned', 'error'] });
  const { ctl, store } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'cache' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('재조회가 보류(pending)여도 해제하지 않는다', async () => {
  const { billing } = stubBilling({ owned: ['notOwned', 'pending'] });
  const { ctl, store } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.equal(ctl.getState().status, 'premium');
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('캐시 premium + Play가 pending: 캐시를 믿고 유지', async () => {
  const { billing } = stubBilling({ owned: ['pending'] });
  const { ctl } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'cache' });
});

test('무료 + 미보유: 재조회 없이 free/play, 캐시 쓰기 없음', async () => {
  const { billing, calls } = stubBilling({ owned: ['notOwned'] });
  const { ctl, store, sleeps } = setup(billing);
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'play' });
  assert.equal(calls.queryOwned, 1);
  assert.equal(sleeps.length, 0);
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
});

test('무료 + 보류: premium이 되지 않고 캐시를 쓰지 않는다', async () => {
  const { billing } = stubBilling({ owned: ['pending'] });
  const { ctl, store } = setup(billing);
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'play' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
});

test('재조회 대기 중 구매가 성공하면 오래된 미보유 응답으로 해제하지 않는다', async () => {
  const { billing } = stubBilling({ owned: ['notOwned', 'notOwned'], purchase: 'success' });
  const store = createMemoryStore({ [ENTITLEMENT_KEY]: cacheJson() });
  let ctl!: ReturnType<typeof createEntitlementController>;
  let purchased: Promise<PurchaseResult> | null = null;
  ctl = createEntitlementController({
    billing,
    store,
    productId: PID,
    now: () => NOW,
    recheckDelayMs: 1,
    sleep: async () => {
      // 재조회 대기 도중 사용자가 구매에 성공
      purchased = ctl.purchase();
      await purchased;
    },
  });
  await ctl.start();
  assert.equal(ctl.getState().status, 'premium');
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('캐시 source가 결제 구현과 다르면 삭제하고 free/none으로 시작', async () => {
  const { billing } = stubBilling({ owned: ['error'], source: 'play' });
  const { ctl, store } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson({ source: 'fake' }) });
  await ctl.loadCache();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'none' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
});

test('손상된 캐시는 삭제하고 무료로 시작한 뒤 Play 확인으로 복구', async () => {
  const { billing } = stubBilling({ owned: ['owned'] });
  const { ctl, store } = setup(billing, { [ENTITLEMENT_KEY]: '{broken' });
  await ctl.loadCache();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'none' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
  await ctl.verify();
  assert.equal(ctl.getState().status, 'premium');
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('저장소 읽기가 실패해도 앱은 무료로 시작한다', async () => {
  const { billing } = stubBilling({ owned: ['error'] });
  const ctl = createEntitlementController({
    billing,
    store: {
      get: async () => {
        throw new Error('io');
      },
      set: async () => {},
      remove: async () => {},
    },
    productId: PID,
    now: () => NOW,
  });
  await ctl.loadCache();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'none' });
});

test('저장소 쓰기가 실패해도 보유가 확인되면 프리미엄을 준다', async () => {
  const { billing } = stubBilling({ owned: ['owned'] });
  const ctl = createEntitlementController({
    billing,
    store: {
      get: async () => null,
      set: async () => {
        throw new Error('disk full');
      },
      remove: async () => {},
    },
    productId: PID,
    now: () => NOW,
  });
  await ctl.start();
  assert.equal(ctl.getState().status, 'premium');
});

test('lastVerifiedAt 쓰기는 24시간에 한 번 이하', async () => {
  // 1시간 전 레코드: 다시 쓰지 않는다
  const recent = cacheJson({ lastVerifiedAt: NOW - HOUR });
  const a = setup(stubBilling({ owned: ['owned'] }).billing, { [ENTITLEMENT_KEY]: recent });
  await a.ctl.start();
  assert.equal(a.store.data.get(ENTITLEMENT_KEY), recent);

  // 25시간 전 레코드: 갱신한다
  const old = cacheJson({ lastVerifiedAt: NOW - 25 * HOUR });
  const b = setup(stubBilling({ owned: ['owned'] }).billing, { [ENTITLEMENT_KEY]: old });
  await b.ctl.start();
  assert.equal(JSON.parse(b.store.data.get(ENTITLEMENT_KEY) as string).lastVerifiedAt, NOW);
});

test('verify는 진행 중이면 같은 호출을 공유한다', async () => {
  const { billing, calls } = stubBilling({ owned: ['owned'] });
  const { ctl } = setup(billing);
  await ctl.loadCache();
  await Promise.all([ctl.verify(), ctl.verify(), ctl.verify()]);
  assert.equal(calls.queryOwned, 1);
});

test('verifyIfStale: 최근 응답이 있으면 건너뛰고 24시간 지나면 다시 묻는다', async () => {
  let clock = NOW;
  const { billing, calls } = stubBilling({ owned: ['notOwned'] });
  const { ctl } = setup(billing, {}, { nowFn: () => clock });
  await ctl.start();
  assert.equal(calls.queryOwned, 1);
  await ctl.verifyIfStale();
  assert.equal(calls.queryOwned, 1, '24시간 이내라 건너뜀');
  clock += DAY + 1;
  await ctl.verifyIfStale();
  assert.equal(calls.queryOwned, 2);
});

test('verifyIfStale: 마지막 응답이 보류였으면 24시간을 기다리지 않는다', async () => {
  const { billing, calls } = stubBilling({ owned: ['pending', 'owned'] });
  const { ctl } = setup(billing);
  await ctl.start();
  assert.equal(ctl.getState().status, 'free');
  await ctl.verifyIfStale();
  assert.equal(calls.queryOwned, 2);
  assert.equal(ctl.getState().status, 'premium');
});

test('verifyIfStale: 오류 응답은 "마지막 응답"이 아니다 (오프라인 콜드 스타트 후 온라인이 되면 바로 다시 묻는다)', async () => {
  const { billing, calls } = stubBilling({ owned: ['error', 'owned'] });
  const { ctl } = setup(billing);
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'unverified' });
  assert.equal(calls.queryOwned, 1);
  await ctl.verifyIfStale();
  assert.equal(calls.queryOwned, 2, '오류 응답 뒤에는 24시간을 기다리지 않는다');
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'play' });
});

test('verifyIfStale: 성공 응답 뒤 오류가 와도 성공 응답 시각 기준(24시간 이내면 건너뜀)', async () => {
  let clock = NOW;
  const { billing, calls } = stubBilling({ owned: ['notOwned', 'error'] });
  const { ctl } = setup(billing, {}, { nowFn: () => clock });
  await ctl.start(); // notOwned (성공 응답)
  clock += DAY + 1;
  await ctl.verifyIfStale(); // 24시간 지남 -> 재확인 -> error
  assert.equal(calls.queryOwned, 2);
  await ctl.verifyIfStale(); // 오류는 시각을 갱신하지 않았으므로 여전히 오래됨 -> 다시 묻는다
  assert.equal(calls.queryOwned, 3);
});

test('verifyIfStale: 구매가 보류(pending)로 끝났으면 24시간을 기다리지 않고 다시 묻는다', async () => {
  const { billing, calls } = stubBilling({ owned: ['notOwned', 'owned'], purchase: 'pending' });
  const { ctl } = setup(billing);
  await ctl.start();
  assert.equal(calls.queryOwned, 1);
  await ctl.verifyIfStale();
  assert.equal(calls.queryOwned, 1, '보류 전에는 최근 성공 응답이라 건너뜀');
  assert.equal(await ctl.purchase(), 'pending');
  assert.equal(ctl.getState().status, 'free');
  await ctl.verifyIfStale();
  assert.equal(calls.queryOwned, 2, '구매 보류 후 포그라운드 복귀 시 빠른 재확인');
  assert.equal(ctl.getState().status, 'premium');
});

test('구매 성공: 캐시 저장 후 premium/play, unlocked', async () => {
  const { billing } = stubBilling({ owned: ['notOwned'], purchase: 'success' });
  const { ctl, store, events } = setup(billing);
  await ctl.start();
  const r = await ctl.purchase();
  assert.equal(r, 'success');
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'play' });
  assert.ok(store.data.has(ENTITLEMENT_KEY));
  assert.equal(events.filter((e) => e.event === 'unlocked').length, 1);
});

test('구매 alreadyOwned는 복원 성공과 같게 premium', async () => {
  const { billing } = stubBilling({ owned: ['notOwned'], purchase: 'alreadyOwned' });
  const { ctl } = setup(billing);
  await ctl.start();
  assert.equal(await ctl.purchase(), 'alreadyOwned');
  assert.equal(ctl.getState().status, 'premium');
});

test('구매 취소/보류/오류/서비스 불가는 무료 상태를 바꾸지 않고 캐시도 쓰지 않는다', async () => {
  for (const result of ['cancelled', 'pending', 'error', 'unavailable'] as const) {
    const { billing } = stubBilling({ owned: ['notOwned'], purchase: result });
    const { ctl, store } = setup(billing);
    await ctl.start();
    assert.equal(await ctl.purchase(), result);
    assert.deepEqual(ctl.getState(), { status: 'free', basis: 'play' }, result);
    assert.equal(store.data.has(ENTITLEMENT_KEY), false, result);
  }
});

test('구매 중 중복 호출은 결제를 한 번만 시작한다', async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const { billing, calls } = stubBilling({ owned: ['notOwned'], purchaseGate: gate });
  const { ctl } = setup(billing);
  await ctl.start();
  const p1 = ctl.purchase();
  const p2 = ctl.purchase();
  release();
  assert.deepEqual(await Promise.all([p1, p2]), ['success', 'success']);
  assert.equal(calls.purchase, 1);
});

test('결제 구현이 purchase에서 throw 하면 error', async () => {
  const { billing } = stubBilling({ owned: ['notOwned'] });
  const broken: BillingService = {
    ...billing,
    purchase: async () => {
      throw new Error('boom');
    },
  };
  const { ctl } = setup(broken);
  await ctl.start();
  assert.equal(await ctl.purchase(), 'error');
  assert.equal(ctl.getState().status, 'free');
});

test('복원: restored는 premium, none은 free/play, error는 상태 유지', async () => {
  const a = setup(stubBilling({ owned: ['error'], restore: 'restored' }).billing);
  await a.ctl.start();
  assert.equal(await a.ctl.restore(), 'restored');
  assert.equal(a.ctl.getState().status, 'premium');

  const b = setup(stubBilling({ owned: ['error'], restore: 'none' }).billing);
  await b.ctl.start();
  assert.deepEqual(b.ctl.getState(), { status: 'free', basis: 'unverified' });
  assert.equal(await b.ctl.restore(), 'none');
  assert.deepEqual(b.ctl.getState(), { status: 'free', basis: 'play' });

  const c = setup(stubBilling({ owned: ['error'], restore: 'error' }).billing);
  await c.ctl.start();
  assert.equal(await c.ctl.restore(), 'error');
  assert.deepEqual(c.ctl.getState(), { status: 'free', basis: 'unverified' });
});

test('복원이 none이어도 캐시 premium을 해제하지 않는다 (해제는 verify의 재조회 경로만)', async () => {
  const { billing } = stubBilling({ owned: ['error'], restore: 'none' });
  const { ctl, store } = setup(billing, { [ENTITLEMENT_KEY]: cacheJson() });
  await ctl.start();
  assert.equal(await ctl.restore(), 'none');
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'cache' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('구독 해제 함수는 이후 알림을 막고, 구독자 예외는 다른 구독자에 영향을 주지 않는다', async () => {
  const { billing } = stubBilling({ owned: ['owned'] });
  const { ctl } = setup(billing);
  let count = 0;
  ctl.subscribe(() => {
    throw new Error('listener bug');
  });
  const off = ctl.subscribe(() => {
    count += 1;
  });
  await ctl.loadCache();
  const afterLoad = count;
  off();
  await ctl.verify();
  assert.equal(count, afterLoad);
  assert.equal(ctl.getState().status, 'premium');
});

test('deriveEvent / isPremium / canShowBanner 표', () => {
  const free = { status: 'free', basis: 'play' } as const;
  const prem = { status: 'premium', basis: 'play' } as const;
  const loading = { status: 'loading' } as const;
  assert.equal(deriveEvent(free, prem), 'unlocked');
  assert.equal(deriveEvent(prem, free), 'revoked');
  assert.equal(deriveEvent(loading, prem), null);
  assert.equal(deriveEvent(loading, free), null);
  assert.equal(deriveEvent({ status: 'premium', basis: 'cache' }, prem), null);
  assert.equal(canShowBanner({ status: 'free', basis: 'none' }), false);
  assert.equal(canShowBanner({ status: 'free', basis: 'play' }), true);
  assert.equal(canShowBanner({ status: 'free', basis: 'unverified' }), true);
  assert.equal(canShowBanner({ status: 'premium', basis: 'cache' }), false);
  assert.equal(canShowBanner(loading), false);
});

test('가짜 결제 통합: refunded 시나리오 + 캐시 premium -> 해제', async () => {
  const store = createMemoryStore({ [ENTITLEMENT_KEY]: cacheJson({ source: 'fake' }) });
  const fake = createFakeBilling({
    store: createMemoryStore(),
    initial: { scenario: 'refunded', owned: true },
    now: () => NOW,
  });
  const ctl = createEntitlementController({
    billing: fake,
    store,
    productId: PID,
    now: () => NOW,
    sleep: async () => {},
  });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'play' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
});

test('가짜 결제 통합: 캐시만 지우고 가짜 보유는 남기면 재설치+자동 복원을 흉내 낼 수 있다', async () => {
  const fakeStore = createMemoryStore();
  const mk = () =>
    createFakeBilling({ store: fakeStore, initial: { scenario: 'success' }, now: () => NOW, sleep: async () => {} });

  const entStore = createMemoryStore();
  const first = createEntitlementController({ billing: mk(), store: entStore, productId: PID, now: () => NOW });
  await first.start();
  assert.equal(first.getState().status, 'free');
  assert.equal(await first.purchase(), 'success');
  assert.equal(first.getState().status, 'premium');

  // "앱 데이터 삭제": 프리미엄 캐시만 사라지고 가짜 Play 진실은 남는다
  await entStore.remove(ENTITLEMENT_KEY);
  const second = createEntitlementController({ billing: mk(), store: entStore, productId: PID, now: () => NOW });
  await second.loadCache();
  assert.deepEqual(second.getState(), { status: 'free', basis: 'none' });
  await second.verify();
  assert.deepEqual(second.getState(), { status: 'premium', basis: 'play' });
});
