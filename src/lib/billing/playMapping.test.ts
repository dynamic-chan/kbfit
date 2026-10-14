import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PORT_UNAVAILABLE_CODE,
  classifyPurchaseError,
  decidePurchase,
  errorCodeOf,
  isUnavailableError,
  mapOwned,
  mapProduct,
  mapRestore,
  parsePurchases,
  shouldReconnectAfter,
} from './playMapping.ts';

const PID = 'kbfit_premium';

function purchase(productId: string, purchaseState: string, extra: Record<string, unknown> = {}) {
  return { productId, purchaseState, purchaseToken: 'tok', store: 'play', ...extra };
}

test('errorCodeOf: 코드 문자열을 정규화하고, 없거나 이상하면 null', () => {
  assert.equal(errorCodeOf({ code: 'user-cancelled' }), 'user-cancelled');
  assert.equal(errorCodeOf({ code: 'E_USER_CANCELED' }), 'user-canceled');
  assert.equal(errorCodeOf({ code: ' Network_Error ' }), 'network-error');
  assert.equal(errorCodeOf('already-owned'), 'already-owned');
  for (const v of [null, undefined, 5, {}, { code: 3 }, { code: '' }, '  ', []]) {
    assert.equal(errorCodeOf(v), null, JSON.stringify(v));
  }
});

test('errorCodeOf: code 접근자가 던지는 객체도 throw 하지 않는다', () => {
  const evil = {
    get code(): string {
      throw new Error('boom');
    },
  };
  assert.equal(errorCodeOf(evil), null);
  assert.equal(isUnavailableError(evil), false);
});

test('classifyPurchaseError: 취소/보류/이미 보유/사용 불가/그 외', () => {
  assert.equal(classifyPurchaseError({ code: 'user-cancelled' }), 'cancelled');
  assert.equal(classifyPurchaseError({ code: 'user-canceled' }), 'cancelled');
  assert.equal(classifyPurchaseError({ code: 'pending' }), 'pending');
  assert.equal(classifyPurchaseError({ code: 'deferred-payment' }), 'pending');
  assert.equal(classifyPurchaseError({ code: 'already-owned' }), 'alreadyOwned');
  for (const code of [
    'billing-unavailable',
    'iap-not-available',
    'feature-not-supported',
    'init-connection',
    'sku-not-found',
    'item-unavailable',
    PORT_UNAVAILABLE_CODE,
  ]) {
    assert.equal(classifyPurchaseError({ code }), 'unavailable', code);
  }
  for (const v of [
    { code: 'network-error' },
    { code: 'service-unavailable' },
    { code: 'service-error' },
    { code: 'developer-error' },
    { code: 'activity-unavailable' },
    { code: 'interrupted' },
    { code: 'unknown' },
    { code: 'something-new' },
    new Error('no code'),
    undefined,
    null,
  ]) {
    assert.equal(classifyPurchaseError(v), 'error', JSON.stringify(v));
  }
});

test('isUnavailableError: Expo Go 의 네이티브 모듈 없음(코드 없이 메시지만)도 사용 불가', () => {
  assert.equal(isUnavailableError(new Error("Cannot find native module 'ExpoIap'")), true);
  assert.equal(isUnavailableError(new Error('network down')), false);
});

test('shouldReconnectAfter: 연결 끊김 계열만', () => {
  assert.equal(shouldReconnectAfter({ code: 'not-prepared' }), true);
  assert.equal(shouldReconnectAfter({ code: 'service-disconnected' }), true);
  assert.equal(shouldReconnectAfter({ code: 'network-error' }), false);
  assert.equal(shouldReconnectAfter(undefined), false);
});

test('parsePurchases: 배열이 아니거나 한 항목이라도 해석 불가면 null', () => {
  for (const v of [
    null,
    undefined,
    {},
    'x',
    5,
    [null],
    [5],
    ['x'],
    [{}],
    [{ productId: '' , purchaseState: 'purchased' }],
    [{ productId: PID }],
    [{ productId: PID, purchaseState: 'bogus' }],
    [{ productId: PID, purchaseState: 3 }],
    [{ productId: PID, purchaseState: 'purchased', ids: 'x' }],
    [{ productId: PID, purchaseState: 'purchased', ids: [1] }],
    [purchase(PID, 'purchased'), { nope: true }],
  ]) {
    assert.equal(parsePurchases(v), null, JSON.stringify(v));
  }
});

test('parsePurchases: 정상 항목(ids 합침, 승인 여부, 원본 유지)', () => {
  const raw = purchase(PID, 'purchased', { ids: ['other'], isAcknowledgedAndroid: true });
  const parsed = parsePurchases([raw, purchase('x', 'pending')]);
  assert.ok(parsed);
  assert.deepEqual(parsed[0]?.productIds, [PID, 'other']);
  assert.equal(parsed[0]?.state, 'purchased');
  assert.equal(parsed[0]?.acknowledged, true);
  assert.equal(parsed[0]?.raw, raw);
  assert.equal(parsed[1]?.acknowledged, false);
  assert.deepEqual(parsePurchases([]), []);
});

test('mapOwned: 표(7-2)의 각 행', () => {
  const m = (v: unknown) => mapOwned(parsePurchases(v), PID);
  assert.equal(m(undefined).result, 'error'); // 배열 아님
  assert.equal(m([null]).result, 'error'); // 구조 이상
  assert.equal(m([purchase(PID, 'purchased')]).result, 'owned');
  assert.equal(m([purchase('x', 'purchased'), purchase(PID, 'purchased')]).result, 'owned');
  assert.equal(m([purchase('x', 'purchased', { ids: [PID] })]).result, 'owned'); // ids 로 일치
  assert.equal(m([purchase(PID, 'pending')]).result, 'pending');
  assert.equal(m([purchase(PID, 'pending'), purchase(PID, 'purchased')]).result, 'owned'); // purchased 우선
  assert.equal(m([purchase(PID, 'unknown')]).result, 'error'); // 불명 상태는 미보유가 아니다
  assert.equal(m([purchase(PID, 'unknown'), purchase(PID, 'pending')]).result, 'pending');
  assert.equal(m([]).result, 'notOwned');
  assert.equal(m([purchase('other', 'purchased')]).result, 'notOwned');
});

test('mapOwned: 승인할 구매는 owned 이면서 미승인인 일치 항목만', () => {
  const unacked = purchase(PID, 'purchased');
  const acked = purchase(PID, 'purchased', { isAcknowledgedAndroid: true });
  const other = purchase('other', 'purchased');
  const r = mapOwned(parsePurchases([acked, unacked, other]), PID);
  assert.equal(r.result, 'owned');
  assert.equal(r.toAcknowledge.length, 1);
  assert.equal(r.toAcknowledge[0]?.raw, unacked);
  assert.deepEqual(mapOwned(parsePurchases([purchase(PID, 'pending')]), PID).toAcknowledge, []);
  assert.deepEqual(mapOwned(parsePurchases([]), PID).toAcknowledge, []);
});

test('mapRestore: owned 만 restored, 보류/미보유는 none, 오류는 error', () => {
  assert.equal(mapRestore('owned'), 'restored');
  assert.equal(mapRestore('notOwned'), 'none');
  assert.equal(mapRestore('pending'), 'none');
  assert.equal(mapRestore('error'), 'error');
});

test('decidePurchase: purchased/pending/그 외(error)', () => {
  assert.equal(decidePurchase([purchase(PID, 'purchased')], PID).kind, 'purchased');
  assert.equal(decidePurchase([purchase(PID, 'pending')], PID).kind, 'pending');
  for (const v of [[], [purchase('x', 'purchased')], [purchase(PID, 'unknown')], null, undefined, {}, [null]]) {
    assert.equal(decidePurchase(v, PID).kind, 'error', JSON.stringify(v));
  }
  const d = decidePurchase([purchase(PID, 'purchased', { isAcknowledgedAndroid: true })], PID);
  assert.equal(d.kind === 'purchased' && d.toAcknowledge.length, 0);
});

test('mapProduct: 가격 문자열은 그대로, 미등록/비정상은 구분', () => {
  const ok = (extra: Record<string, unknown> = {}) => [{ id: PID, displayPrice: 'US$2.99', ...extra }];
  assert.deepEqual(mapProduct(ok(), PID), { state: 'ok', localizedPrice: 'US$2.99' });
  assert.deepEqual(mapProduct(ok({ productStatusAndroid: 'ok' }), PID), { state: 'ok', localizedPrice: 'US$2.99' });
  assert.deepEqual(mapProduct(ok({ productStatusAndroid: null }), PID), { state: 'ok', localizedPrice: 'US$2.99' });
  const unavailable = { state: 'unavailable', localizedPrice: null };
  assert.deepEqual(mapProduct([], PID), unavailable);
  assert.deepEqual(mapProduct([{ id: 'x', displayPrice: '$1' }], PID), unavailable);
  assert.deepEqual(mapProduct(ok({ displayPrice: '' }), PID), unavailable);
  assert.deepEqual(mapProduct(ok({ displayPrice: '   ' }), PID), unavailable);
  for (const status of ['not-found', 'no-offers-available', 'unknown', 'brand-new']) {
    assert.deepEqual(mapProduct(ok({ productStatusAndroid: status }), PID), unavailable, status);
  }
  const error = { state: 'error', localizedPrice: null };
  for (const v of [null, undefined, {}, 'x', [null], ok({ displayPrice: 299 }), ok({ displayPrice: 'a'.repeat(65) })]) {
    assert.deepEqual(mapProduct(v, PID), error, JSON.stringify(v));
  }
  assert.deepEqual(mapProduct(ok({ displayPrice: '$2.99\u0000' }), PID), error);
  assert.deepEqual(mapProduct(ok({ productStatusAndroid: 5 }), PID), error);
});
