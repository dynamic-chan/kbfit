import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConsentController, type ConsentInfo, type ConsentPort } from './consent.ts';

function port(over: Partial<{ gather: () => Promise<void>; getInfo: () => Promise<ConsentInfo> }> = {}) {
  const calls = { gather: 0, getInfo: 0 };
  const p: ConsentPort = {
    async gather() {
      calls.gather += 1;
      if (over.gather) await over.gather();
    },
    async getInfo() {
      calls.getInfo += 1;
      return over.getInfo ? over.getInfo() : { canRequestAds: true, privacyOptionsRequired: false };
    },
  };
  return { p, calls };
}

test('시작 상태: idle, 광고 요청 불가', () => {
  const c = createConsentController(port().p);
  assert.deepEqual(c.getState(), { phase: 'idle', canRequestAds: false, privacyOptionsRequired: false });
});

test('gather 후 SDK 값을 그대로 반영', async () => {
  const { p } = port({ getInfo: async () => ({ canRequestAds: true, privacyOptionsRequired: true }) });
  const c = createConsentController(p);
  const s = await c.gather();
  assert.deepEqual(s, { phase: 'done', canRequestAds: true, privacyOptionsRequired: true });
});

test('양식 진행 중에는 canRequestAds 가 false (결정 전에는 광고 요청 불가)', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { p } = port({ gather: () => gate });
  const c = createConsentController(p);
  const pending = c.gather();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(c.getState().phase, 'gathering');
  assert.equal(c.getState().canRequestAds, false);
  release();
  await pending;
  assert.equal(c.getState().phase, 'done');
  assert.equal(c.getState().canRequestAds, true);
});

test('동의 필요 + 아직 미결정이면 SDK가 false 를 주고 앱도 false', async () => {
  const { p } = port({ getInfo: async () => ({ canRequestAds: false, privacyOptionsRequired: false }) });
  const c = createConsentController(p);
  assert.equal((await c.gather()).canRequestAds, false);
});

test('정보 갱신/양식 오류여도 중단하지 않고 SDK의 이전 세션 값을 쓴다', async () => {
  const { p, calls } = port({
    gather: async () => {
      throw new Error('offline');
    },
    getInfo: async () => ({ canRequestAds: true, privacyOptionsRequired: false }),
  });
  const c = createConsentController(p);
  const s = await c.gather();
  assert.equal(s.phase, 'done');
  assert.equal(s.canRequestAds, true);
  assert.equal(calls.getInfo, 1);
});

test('조회까지 실패하면 광고 요청 불가(동의 확인 없이 요청하지 않음)', async () => {
  const { p } = port({
    gather: async () => {
      throw new Error('x');
    },
    getInfo: async () => {
      throw new Error('y');
    },
  });
  const c = createConsentController(p);
  assert.deepEqual(await c.gather(), { phase: 'done', canRequestAds: false, privacyOptionsRequired: false });
});

test('SDK가 불리언이 아닌 값을 주면 true 로 보지 않는다', async () => {
  const { p } = port({
    getInfo: async () => ({ canRequestAds: 'true', privacyOptionsRequired: 1 }) as unknown as ConsentInfo,
  });
  const c = createConsentController(p);
  const s = await c.gather();
  assert.equal(s.canRequestAds, false);
  assert.equal(s.privacyOptionsRequired, false);
});

test('gather 는 세션에 한 번만 실행하고 호출자 모두 같은 결과를 받는다', async () => {
  const { p, calls } = port();
  const c = createConsentController(p);
  const [a, b] = await Promise.all([c.gather(), c.gather()]);
  await c.gather();
  assert.equal(calls.gather, 1);
  assert.deepEqual(a, b);
});

test('구독자는 상태 변화마다 알림을 받고, 구독자 오류가 흐름을 막지 않는다', async () => {
  const c = createConsentController(port().p);
  const seen: string[] = [];
  c.subscribe(() => {
    throw new Error('boom');
  });
  const off = c.subscribe((s) => seen.push(s.phase));
  await c.gather();
  off();
  assert.deepEqual(seen, ['gathering', 'done']);
});

test('구독자 안에서 gather 를 다시 불러도 중복 실행되지 않는다(재진입)', async () => {
  const { p, calls } = port();
  const c = createConsentController(p);
  c.subscribe(() => void c.gather());
  await c.gather();
  assert.equal(calls.gather, 1);
});
