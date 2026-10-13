import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EntitlementState } from '../billing/entitlement.ts';
import { adsAllowedFor, decideBanner, shouldGatherConsent, shouldInitializeAds } from './policy.ts';

const loading: EntitlementState = { status: 'loading' };
const premiumCache: EntitlementState = { status: 'premium', basis: 'cache' };
const premiumPlay: EntitlementState = { status: 'premium', basis: 'play' };
const freeNone: EntitlementState = { status: 'free', basis: 'none' };
const freePlay: EntitlementState = { status: 'free', basis: 'play' };
const freeUnverified: EntitlementState = { status: 'free', basis: 'unverified' };

test('광고 작업 허용: free(play/unverified)만. loading, premium, free/none 은 보류/생략', () => {
  assert.equal(adsAllowedFor(freePlay), true);
  assert.equal(adsAllowedFor(freeUnverified), true);
  assert.equal(adsAllowedFor(loading), false);
  assert.equal(adsAllowedFor(freeNone), false);
  assert.equal(adsAllowedFor(premiumCache), false);
  assert.equal(adsAllowedFor(premiumPlay), false);
});

test('동의 확인은 광고가 허용될 때만 시작한다(프리미엄에게 동의 양식을 띄우지 않는다)', () => {
  assert.equal(shouldGatherConsent(freeUnverified), true);
  assert.equal(shouldGatherConsent(premiumCache), false);
  assert.equal(shouldGatherConsent(loading), false);
});

test('SDK 초기화: 엔타이틀먼트 허용 AND canRequestAds', () => {
  assert.equal(shouldInitializeAds(freePlay, true), true);
  assert.equal(shouldInitializeAds(freePlay, false), false);
  assert.equal(shouldInitializeAds(loading, true), false);
  assert.equal(shouldInitializeAds(premiumPlay, true), false);
  assert.equal(shouldInitializeAds(freeNone, true), false);
});

const base = {
  entitlement: freeUnverified,
  canRequestAds: true,
  adsInitialized: true,
  load: 'loaded' as const,
  keyboardVisible: false,
};

test('배너: 모든 조건이 맞고 로드 성공일 때만 보인다', () => {
  assert.deepEqual(decideBanner(base), { eligible: true, mount: true, visible: true });
});

test('배너: 로드 전에는 마운트(요청)만 하고 영역은 보이지 않는다', () => {
  assert.deepEqual(decideBanner({ ...base, load: 'idle' }), { eligible: true, mount: true, visible: false });
});

test('배너: 로드 실패면 마운트도 하지 않는다(재요청 반복 없음), 영역 없음', () => {
  assert.deepEqual(decideBanner({ ...base, load: 'failed' }), { eligible: true, mount: false, visible: false });
});

test('배너: 키보드가 열려 있으면 숨기지만 마운트는 유지한다', () => {
  assert.deepEqual(decideBanner({ ...base, keyboardVisible: true }), {
    eligible: true,
    mount: true,
    visible: false,
  });
});

test('배너: 동의 없음 / 초기화 전 / 프리미엄 / loading / free+none 이면 자격 없음(영역 없음)', () => {
  const none = { eligible: false, mount: false, visible: false };
  assert.deepEqual(decideBanner({ ...base, canRequestAds: false }), none);
  assert.deepEqual(decideBanner({ ...base, adsInitialized: false }), none);
  assert.deepEqual(decideBanner({ ...base, entitlement: premiumPlay }), none);
  assert.deepEqual(decideBanner({ ...base, entitlement: premiumCache }), none);
  assert.deepEqual(decideBanner({ ...base, entitlement: loading }), none);
  assert.deepEqual(decideBanner({ ...base, entitlement: freeNone }), none);
});

test('배너: 로드 성공 상태여도 자격을 잃으면(프리미엄 전환) 영역이 즉시 사라진다', () => {
  assert.equal(decideBanner({ ...base, entitlement: premiumPlay }).visible, false);
});
