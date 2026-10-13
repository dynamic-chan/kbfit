import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../storage/keyValueStore.ts';
import {
  ENTITLEMENT_KEY,
  parseEntitlementRecord,
  readEntitlementCache,
  writeEntitlementCache,
} from './entitlementCache.ts';

const NOW = 1_760_400_000_000;
const DAY = 24 * 60 * 60 * 1000;
const ok = { v: 1, premium: true, lastVerifiedAt: NOW - DAY, source: 'play' };
const opts = { now: NOW, expectedSource: 'play' as const };

test('parse: 정상 레코드', () => {
  const r = parseEntitlementRecord(JSON.stringify(ok), opts);
  assert.equal(r.kind, 'valid');
});

test('parse: lastVerifiedAt이 현재+1일 이하면 허용, 초과면 무효(미래/시계 조작)', () => {
  const edge = { ...ok, lastVerifiedAt: NOW + DAY };
  assert.equal(parseEntitlementRecord(JSON.stringify(edge), opts).kind, 'valid');
  const future = { ...ok, lastVerifiedAt: NOW + DAY + 1 };
  assert.equal(parseEntitlementRecord(JSON.stringify(future), opts).kind, 'invalid');
});

test('parse: 타입/값 위반은 invalid (data.md 9절)', () => {
  const bad = [
    { ...ok, premium: 'true' },
    { ...ok, premium: 1 },
    { ...ok, premium: false },
    { ...ok, lastVerifiedAt: 0 },
    { ...ok, lastVerifiedAt: -5 },
    { ...ok, lastVerifiedAt: 1.5 },
    { ...ok, lastVerifiedAt: '123' },
    { ...ok, source: 'other' },
    { ...ok, source: undefined },
    { ...ok, v: '1' },
    { ...ok, v: 1.5 },
    { v: 1 },
    [],
    null,
    'str',
    42,
  ];
  for (const b of bad) {
    assert.equal(parseEntitlementRecord(JSON.stringify(b), opts).kind, 'invalid', JSON.stringify(b));
  }
  assert.equal(parseEntitlementRecord('{not json', opts).kind, 'invalid');
  assert.equal(parseEntitlementRecord('', opts).kind, 'invalid');
});

test('parse: 모르는 버전은 unknownVersion', () => {
  assert.equal(parseEntitlementRecord(JSON.stringify({ ...ok, v: 2 }), opts).kind, 'unknownVersion');
});

test('parse: source가 현재 결제 구현과 다르면 invalid (fake 레코드가 play에 섞이는 것을 막는다)', () => {
  const fake = { ...ok, source: 'fake' };
  assert.equal(parseEntitlementRecord(JSON.stringify(fake), opts).kind, 'invalid');
  assert.equal(
    parseEntitlementRecord(JSON.stringify(fake), { now: NOW, expectedSource: 'fake' }).kind,
    'valid',
  );
  assert.equal(
    parseEntitlementRecord(JSON.stringify(ok), { now: NOW, expectedSource: 'fake' }).kind,
    'invalid',
  );
});

test('read: 레코드가 없으면 none', async () => {
  const store = createMemoryStore();
  assert.deepEqual(await readEntitlementCache(store, opts), { kind: 'none' });
});

test('read: 정상 레코드는 premium, 저장소를 건드리지 않는다', async () => {
  const store = createMemoryStore({ [ENTITLEMENT_KEY]: JSON.stringify(ok) });
  const r = await readEntitlementCache(store, opts);
  assert.equal(r.kind, 'premium');
  assert.equal(store.data.has(ENTITLEMENT_KEY), true);
});

test('read: 손상/source 불일치/미래 값은 삭제하고 none', async () => {
  const cases = [
    '{broken',
    JSON.stringify({ ...ok, premium: 'true' }),
    JSON.stringify({ ...ok, source: 'fake' }),
    JSON.stringify({ ...ok, lastVerifiedAt: NOW + 10 * DAY }),
  ];
  for (const raw of cases) {
    const store = createMemoryStore({ [ENTITLEMENT_KEY]: raw });
    assert.deepEqual(await readEntitlementCache(store, opts), { kind: 'none' }, raw);
    assert.equal(store.data.has(ENTITLEMENT_KEY), false, `삭제되어야 함: ${raw}`);
  }
});

test('read: 모르는 버전은 none이지만 삭제하지 않는다', async () => {
  const raw = JSON.stringify({ ...ok, v: 2 });
  const store = createMemoryStore({ [ENTITLEMENT_KEY]: raw });
  assert.deepEqual(await readEntitlementCache(store, opts), { kind: 'none' });
  assert.equal(store.data.get(ENTITLEMENT_KEY), raw);
});

test('read: 저장소 읽기가 실패해도 던지지 않고 none', async () => {
  const store = {
    get: async () => {
      throw new Error('io');
    },
    set: async () => {},
    remove: async () => {},
  };
  assert.deepEqual(await readEntitlementCache(store, opts), { kind: 'none' });
});

test('read: 삭제가 실패해도 던지지 않고 none', async () => {
  const store = {
    get: async () => '{broken',
    set: async () => {},
    remove: async () => {
      throw new Error('io');
    },
  };
  assert.deepEqual(await readEntitlementCache(store, opts), { kind: 'none' });
});

test('write: 쓰고 다시 읽을 수 있다 / 쓰기 실패는 false', async () => {
  const store = createMemoryStore();
  const rec = { v: 1 as const, premium: true as const, lastVerifiedAt: NOW, source: 'play' as const };
  assert.equal(await writeEntitlementCache(store, rec), true);
  assert.equal((await readEntitlementCache(store, opts)).kind, 'premium');

  const failing = {
    get: async () => null,
    set: async () => {
      throw new Error('disk full');
    },
    remove: async () => {},
  };
  assert.equal(await writeEntitlementCache(failing, rec), false);
});

test('저장된 JSON에는 구매 토큰 등 불필요한 필드가 없다 (개인정보 최소화)', async () => {
  const store = createMemoryStore();
  await writeEntitlementCache(store, { v: 1, premium: true, lastVerifiedAt: NOW, source: 'play' });
  const keys = Object.keys(JSON.parse(store.data.get(ENTITLEMENT_KEY) as string)).sort();
  assert.deepEqual(keys, ['lastVerifiedAt', 'premium', 'source', 'v']);
});
