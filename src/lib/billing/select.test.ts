import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../storage/keyValueStore.ts';
import { createEntitlementController } from './entitlement.ts';
import { ENTITLEMENT_KEY } from './entitlementCache.ts';
import { createFakeBilling } from './fake.ts';
import { createPlayBilling } from './play.ts';
import { selectBilling } from './select.ts';
import type { BillingService } from './types.ts';

// 포트 로드에 실패하는 Play 어댑터(Expo Go/네이티브 모듈 없음과 같은 상황). 이 파일에서는 source 와 안전 동작만 본다.
const noPort = () => {
  throw new Error('no native module');
};
const play = () => createPlayBilling({ loadPort: noPort, now: () => 1 });
const fake = () => createFakeBilling({ store: createMemoryStore() });

function pick(requested: string | undefined, isDev: boolean, withFake = true): BillingService {
  return selectBilling({ requested, isDev, createPlay: play, createFake: withFake ? fake : undefined });
}

test('기본값(요청 없음)은 Play', () => {
  assert.equal(pick(undefined, true).source, 'play');
  assert.equal(pick(undefined, false).source, 'play');
});

test('요청이 fake가 아니면(play, 빈 문자열, 오타, 대소문자) Play', () => {
  for (const v of ['play', '', 'Fake', 'FAKE', 'fake ', 'true', '1']) {
    assert.equal(pick(v, true).source, 'play', JSON.stringify(v));
  }
});

test('개발 빌드에서 fake를 명시적으로 요청하면 가짜', () => {
  assert.equal(pick('fake', true).source, 'fake');
});

test('릴리스(isDev=false)에서는 fake를 요청해도 던지지 않고 조용히 Play (3층 가드)', () => {
  assert.doesNotThrow(() => pick('fake', false));
  assert.equal(pick('fake', false).source, 'play');
});

test('가짜 팩토리가 없으면(릴리스 번들에서 제거된 경우) fake를 요청해도 Play', () => {
  assert.equal(pick('fake', true, false).source, 'play');
});

test('릴리스에서는 가짜 팩토리를 호출하지도 않는다', () => {
  let called = false;
  selectBilling({
    requested: 'fake',
    isDev: false,
    createPlay: play,
    createFake: () => {
      called = true;
      return fake();
    },
  });
  assert.equal(called, false);
});

test('포트 로드 실패 Play 어댑터는 notOwned/restored/success를 절대 돌려주지 않는다', async () => {
  const p = createPlayBilling({ loadPort: noPort, now: () => 42 });
  assert.deepEqual(await p.getProduct('x'), { state: 'unavailable', localizedPrice: null });
  assert.equal(await p.purchase('x'), 'unavailable');
  assert.deepEqual(await p.queryOwned('x'), { result: 'error', checkedAt: 42 });
  assert.equal(await p.restore('x'), 'error');
});

test('포트 로드 실패 Play 어댑터 + 캐시 premium: 해제되지 않고 캐시를 믿는다', async () => {
  const store = createMemoryStore({
    [ENTITLEMENT_KEY]: JSON.stringify({ v: 1, premium: true, lastVerifiedAt: 1_000, source: 'play' }),
  });
  const ctl = createEntitlementController({
    billing: play(),
    store,
    productId: 'x',
    now: () => 2_000,
    sleep: async () => {},
  });
  await ctl.start();
  assert.deepEqual(ctl.getState(), { status: 'premium', basis: 'cache' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('릴리스(Play) 구현에서 dev가 남긴 fake 캐시는 무효: 삭제하고 무료', async () => {
  const store = createMemoryStore({
    [ENTITLEMENT_KEY]: JSON.stringify({ v: 1, premium: true, lastVerifiedAt: 1_000, source: 'fake' }),
  });
  const ctl = createEntitlementController({
    billing: pick('fake', false),
    store,
    productId: 'x',
    now: () => 2_000,
    sleep: async () => {},
  });
  await ctl.loadCache();
  assert.deepEqual(ctl.getState(), { status: 'free', basis: 'none' });
  assert.equal(store.data.has(ENTITLEMENT_KEY), false);
});
