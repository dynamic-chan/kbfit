import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EntitlementState } from '../billing/entitlement.ts';
import { canTapTrial, decideRewardedAvailability } from './rewardedPolicy.ts';

const free: EntitlementState = { status: 'free', basis: 'play' };
const ready = { sdkAvailable: true, entitlement: free, canRequestAds: true, adsInitialized: true };

test('동의 + SDK 초기화가 끝난 무료 상태에서만 ok', () => {
  assert.equal(decideRewardedAvailability(ready), 'ok');
  assert.equal(decideRewardedAvailability({ ...ready, entitlement: { status: 'free', basis: 'unverified' } }), 'ok');
});

test('동의 결정 전(canRequestAds=false)이면 로드/표시하지 않는다', () => {
  assert.equal(decideRewardedAvailability({ ...ready, canRequestAds: false, adsInitialized: false }), 'consentNeeded');
  assert.equal(decideRewardedAvailability({ ...ready, canRequestAds: false }), 'consentNeeded');
});

test('SDK 초기화 전이면 기다린다 (canRequestAds 만으로는 부족)', () => {
  assert.equal(decideRewardedAvailability({ ...ready, adsInitialized: false }), 'loading');
});

test('프리미엄 판정/Play 확인 전에는 기다린다', () => {
  assert.equal(decideRewardedAvailability({ ...ready, entitlement: { status: 'loading' } }), 'loading');
  assert.equal(decideRewardedAvailability({ ...ready, entitlement: { status: 'free', basis: 'none' } }), 'loading');
});

test('프리미엄에는 광고 선택지가 없다', () => {
  assert.equal(decideRewardedAvailability({ ...ready, entitlement: { status: 'premium', basis: 'play' } }), 'unavailable');
  assert.equal(decideRewardedAvailability({ ...ready, entitlement: { status: 'premium', basis: 'cache' } }), 'unavailable');
});

test('광고 SDK 가 없으면(Expo Go 등) 쓸 수 없다', () => {
  assert.equal(decideRewardedAvailability({ ...ready, sdkAvailable: false }), 'unavailable');
});

test('체험 버튼은 ok + ready 일 때만 누를 수 있다', () => {
  assert.equal(canTapTrial('ok', 'ready'), true);
  for (const phase of ['idle', 'loading', 'failed', 'showing'] as const) assert.equal(canTapTrial('ok', phase), false);
  for (const a of ['loading', 'consentNeeded', 'unavailable'] as const) assert.equal(canTapTrial(a, 'ready'), false);
});
