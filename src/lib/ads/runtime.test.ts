import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEntitlementController } from '../billing/entitlement.ts';
import { ENTITLEMENT_KEY } from '../billing/entitlementCache.ts';
import { createFakeBilling } from '../billing/fake.ts';
import { createPlayBilling } from '../billing/play.ts';
import { createMemoryStore } from '../storage/keyValueStore.ts';
import { createConsentController, type ConsentInfo } from './consent.ts';
import { createAdsInitializer } from './initializer.ts';
import { decideBanner } from './policy.ts';
import { createAdsRuntime } from './runtime.ts';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

type Calls = { gather: number; init: number };

function build(opts: {
  entitlement: ReturnType<typeof createEntitlementController>;
  info?: ConsentInfo;
  gather?: () => Promise<void>;
}) {
  const calls: Calls = { gather: 0, init: 0 };
  const consent = createConsentController({
    async gather() {
      calls.gather += 1;
      if (opts.gather) await opts.gather();
    },
    async getInfo() {
      return opts.info ?? { canRequestAds: true, privacyOptionsRequired: false };
    },
  });
  const initializer = createAdsInitializer({
    initialize: async () => {
      calls.init += 1;
    },
  });
  const runtime = createAdsRuntime({ entitlement: opts.entitlement, consent, initializer });
  return { runtime, calls };
}

function ent(store = createMemoryStore(), owned = false) {
  const fake = createFakeBilling({ store: createMemoryStore(), initial: { owned } });
  return {
    controller: createEntitlementController({
      billing: fake,
      store,
      productId: 'kbfit_premium',
      now: () => 1_000_000,
      sleep: async () => {},
    }),
    store,
  };
}

test('엔타이틀먼트가 loading 인 동안은 동의 확인도 SDK 초기화도 하지 않는다', async () => {
  const { controller } = ent();
  const { runtime, calls } = build({ entitlement: controller });
  runtime.start();
  await tick(5);
  assert.equal(controller.getState().status, 'loading');
  assert.equal(calls.gather, 0);
  assert.equal(calls.init, 0);
  assert.deepEqual(runtime.getState(), { canRequestAds: false, initialized: false });
});

test('무료로 확정되면 동의 확인 -> canRequestAds -> SDK 초기화 순서로 진행한다', async () => {
  const { controller } = ent();
  const { runtime, calls } = build({ entitlement: controller });
  runtime.start();
  await controller.start(); // 가짜 결제: notOwned -> free/play
  await tick(5);
  assert.equal(calls.gather, 1);
  assert.equal(calls.init, 1);
  assert.deepEqual(runtime.getState(), { canRequestAds: true, initialized: true });
});

test('동의가 아직 없으면(canRequestAds=false) SDK 를 초기화하지 않는다', async () => {
  const { controller } = ent();
  const { runtime, calls } = build({
    entitlement: controller,
    info: { canRequestAds: false, privacyOptionsRequired: false },
  });
  runtime.start();
  await controller.start();
  await tick(5);
  assert.equal(calls.gather, 1);
  assert.equal(calls.init, 0);
  assert.equal(runtime.getState().initialized, false);
});

test('양식이 진행 중인 동안에는 초기화하지 않고, 끝난 뒤에 초기화한다', async () => {
  const { controller } = ent();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { runtime, calls } = build({ entitlement: controller, gather: () => gate });
  runtime.start();
  await controller.start();
  await tick(5);
  assert.equal(calls.gather, 1);
  assert.equal(calls.init, 0);
  release();
  await tick(5);
  assert.equal(calls.init, 1);
});

test('프리미엄(캐시)이면 동의 확인도 SDK 초기화도 생략한다', async () => {
  const store = createMemoryStore({
    [ENTITLEMENT_KEY]: JSON.stringify({ v: 1, premium: true, lastVerifiedAt: 999_000, source: 'fake' }),
  });
  const { controller } = ent(store, true);
  const { runtime, calls } = build({ entitlement: controller });
  runtime.start();
  await controller.start();
  await tick(5);
  assert.equal(controller.getState().status, 'premium');
  assert.equal(calls.gather, 0);
  assert.equal(calls.init, 0);
});

test('캐시 없는 재설치 프리미엄 사용자: free/none 동안은 보류하고 premium 으로 확인되면 끝까지 생략', async () => {
  const { controller } = ent(createMemoryStore(), true);
  const { runtime, calls } = build({ entitlement: controller });
  runtime.start();
  await controller.start();
  await tick(5);
  assert.equal(controller.getState().status, 'premium');
  assert.equal(calls.gather, 0);
  assert.equal(calls.init, 0);
});

test('Play 포트 로드 실패(오류 응답)이면 free/unverified 로 광고를 진행한다(data.md 3-2)', async () => {
  const controller = createEntitlementController({
    billing: createPlayBilling({
      loadPort: () => {
        throw new Error('no native module');
      },
      now: () => 1,
    }),
    store: createMemoryStore(),
    productId: 'kbfit_premium',
    now: () => 1_000_000,
    sleep: async () => {},
  });
  const { runtime, calls } = build({ entitlement: controller });
  runtime.start();
  await controller.start();
  await tick(5);
  assert.deepEqual(controller.getState(), { status: 'free', basis: 'unverified' });
  assert.equal(calls.init, 1);
  assert.deepEqual(runtime.getState(), { canRequestAds: true, initialized: true });
});

test('구독자는 값이 바뀔 때만 알림을 받는다', async () => {
  const { controller } = ent();
  const { runtime } = build({ entitlement: controller });
  const seen: string[] = [];
  runtime.subscribe((s) => seen.push(JSON.stringify(s)));
  runtime.start();
  await controller.start();
  await tick(5);
  assert.deepEqual(seen, [
    JSON.stringify({ canRequestAds: true, initialized: false }),
    JSON.stringify({ canRequestAds: true, initialized: true }),
  ]);
});

// 초기화가 계속 reject 하는 가짜 포트. 폭주 감지용으로 호출이 limit 을 넘으면 pending 으로 멈춘다(테스트가 멈추지 않게).
function buildFailing(controller: ReturnType<typeof createEntitlementController>, now: () => number) {
  const calls = { init: 0 };
  const consent = createConsentController({
    async gather() {},
    async getInfo() {
      return { canRequestAds: true, privacyOptionsRequired: false };
    },
  });
  const initializer = createAdsInitializer({
    initialize: () => {
      calls.init += 1;
      if (calls.init > 100) return new Promise<never>(() => {}); // 폭주 차단 장치
      return Promise.reject(new Error('sdk down'));
    },
  });
  const runtime = createAdsRuntime({
    entitlement: controller,
    consent,
    initializer,
    now,
    maxInitAttempts: 3,
    minRetryIntervalMs: 30_000,
  });
  return { runtime, calls, initializer };
}

test('초기화가 계속 실패해도 호출 횟수는 유한하다(최대 3회, 구독 콜백이 재시도 루프를 만들지 않는다)', async () => {
  const { controller } = ent();
  let t = 0;
  const { runtime, calls } = buildFailing(controller, () => t);
  runtime.start();
  await controller.start();
  await tick(20);
  assert.ok(calls.init <= 3, `init 호출 ${calls.init}회: 상한 3회 초과(폭주)`);
  assert.equal(runtime.getState().initialized, false);
});

test('실패 후 명시적 트리거(포그라운드 복귀)로만 재시도하고, 최소 간격 30초와 총 3회 상한을 지킨다', async () => {
  const { controller } = ent();
  let t = 0;
  const { runtime, calls } = buildFailing(controller, () => t);
  runtime.start();
  await controller.start();
  await tick(20);
  assert.equal(calls.init, 1); // 첫 시도 후 스스로 재시도하지 않는다
  await tick(20);
  assert.equal(calls.init, 1);

  runtime.retry(); // 간격 미달(0초)
  await tick(5);
  assert.equal(calls.init, 1);

  t = 30_000;
  runtime.retry();
  await tick(5);
  assert.equal(calls.init, 2);

  t = 40_000; // 직전 시도로부터 10초
  runtime.retry();
  await tick(5);
  assert.equal(calls.init, 2);

  t = 60_000;
  runtime.retry();
  await tick(5);
  assert.equal(calls.init, 3);

  t = 1_000_000; // 간격은 충분하지만 상한 도달
  runtime.retry();
  await tick(5);
  assert.equal(calls.init, 3);
});

test('실패 상태에서 retry 해도 허용되지 않은 상태(프리미엄)면 호출하지 않는다', async () => {
  const store = createMemoryStore({
    [ENTITLEMENT_KEY]: JSON.stringify({ v: 1, premium: true, lastVerifiedAt: 999_000, source: 'fake' }),
  });
  const { controller } = ent(store, true);
  const { runtime, calls } = buildFailing(controller, () => 0);
  runtime.start();
  await controller.start();
  runtime.retry();
  await tick(5);
  assert.equal(calls.init, 0);
});

test('start 를 여러 번 불러도 한 번만 구독하고, 해제하면 더 이상 반응하지 않는다', async () => {
  const { controller } = ent();
  const { runtime, calls } = build({ entitlement: controller });
  const stop = runtime.start();
  runtime.start();
  stop();
  await controller.start();
  await tick(5);
  assert.equal(calls.gather, 0);
});

test('동의 철회(refresh): 이미 초기화된 SDK 라도 canRequestAds 가 내려가 배너가 내려가고, 새로 초기화/요청하지 않는다', async () => {
  const { controller } = ent();
  let info: ConsentInfo = { canRequestAds: true, privacyOptionsRequired: true };
  const calls = { gather: 0, init: 0 };
  const consent = createConsentController({
    async gather() {
      calls.gather += 1;
    },
    async getInfo() {
      return info;
    },
  });
  const initializer = createAdsInitializer({
    initialize: async () => {
      calls.init += 1;
    },
  });
  const runtime = createAdsRuntime({ entitlement: controller, consent, initializer });
  runtime.start();
  await controller.start();
  await tick(5);
  assert.deepEqual(runtime.getState(), { canRequestAds: true, initialized: true });
  const free = controller.getState();
  const bannerOf = () =>
    decideBanner({
      entitlement: free,
      canRequestAds: runtime.getState().canRequestAds,
      adsInitialized: runtime.getState().initialized,
      load: 'loaded',
      keyboardVisible: false,
    });
  assert.equal(bannerOf().visible, true);

  info = { canRequestAds: false, privacyOptionsRequired: true }; // 양식에서 철회
  await consent.refresh();
  await tick(5);
  assert.deepEqual(runtime.getState(), { canRequestAds: false, initialized: true });
  assert.deepEqual(bannerOf(), { eligible: false, mount: false, visible: false });
  assert.equal(calls.init, 1);
  assert.equal(calls.gather, 1);

  info = { canRequestAds: true, privacyOptionsRequired: true }; // 다시 허용
  await consent.refresh();
  await tick(5);
  assert.deepEqual(runtime.getState(), { canRequestAds: true, initialized: true });
  assert.equal(calls.init, 1); // 재초기화 없음
});
