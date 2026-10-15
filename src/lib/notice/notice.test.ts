import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEntitlementController, deriveEvent, type EntitlementState } from '../billing/entitlement.ts';
import { createMemoryStore } from '../storage/keyValueStore.ts';
import { createNoticeStore, noticeForEvent, resolveShownNotice } from './notice.ts';

test('noticeForEvent: unlocked/revoked 만 알림이 된다', () => {
  assert.equal(noticeForEvent('unlocked'), 'premiumUnlocked');
  assert.equal(noticeForEvent('revoked'), 'premiumRevoked');
  assert.equal(noticeForEvent(null), null);
});

test('deriveEvent 와 이어 붙이면: 최초 판정(loading -> premium/free)은 알림이 아니다', () => {
  const loading: EntitlementState = { status: 'loading' };
  assert.equal(noticeForEvent(deriveEvent(loading, { status: 'premium', basis: 'cache' })), null);
  assert.equal(noticeForEvent(deriveEvent(loading, { status: 'free', basis: 'none' })), null);
});

test('deriveEvent 와 이어 붙이면: 무료 -> 프리미엄 = 승격, 프리미엄 -> 무료 = 해제 (보류 후 완료도 승격)', () => {
  const free: EntitlementState = { status: 'free', basis: 'play' };
  const premium: EntitlementState = { status: 'premium', basis: 'play' };
  assert.equal(noticeForEvent(deriveEvent(free, premium)), 'premiumUnlocked');
  assert.equal(noticeForEvent(deriveEvent({ status: 'free', basis: 'none' }, premium)), 'premiumUnlocked');
  assert.equal(noticeForEvent(deriveEvent({ status: 'free', basis: 'unverified' }, premium)), 'premiumUnlocked');
  assert.equal(noticeForEvent(deriveEvent(premium, free)), 'premiumRevoked');
  // 같은 프리미엄 안에서 근거만 바뀌는 것(cache -> play)은 알림이 아니다
  assert.equal(noticeForEvent(deriveEvent({ status: 'premium', basis: 'cache' }, premium)), null);
});

test('resolveShownNotice: 대기 중인 알림이 없으면 아무것도 그리지 않는다', () => {
  assert.equal(resolveShownNotice(null, null, false), null);
  assert.equal(resolveShownNotice('premiumUnlocked', null, false), null); // 닫으면 사라진다
  assert.equal(resolveShownNotice('premiumUnlocked', null, true), null);
});

test('resolveShownNotice: 키보드가 열려 있거나 압축 중이면 새로 끼워 넣는 것을 미룬다', () => {
  assert.equal(resolveShownNotice(null, 'premiumUnlocked', true), null);
  assert.equal(resolveShownNotice(null, 'premiumRevoked', true), null);
});

test('resolveShownNotice: 막힌 상태가 끝나면 표시한다', () => {
  assert.equal(resolveShownNotice(null, 'premiumUnlocked', false), 'premiumUnlocked');
});

test('resolveShownNotice: 이미 보이는 줄은 막힌 상태에서도 유지되고 새 알림으로 바뀐다', () => {
  assert.equal(resolveShownNotice('premiumUnlocked', 'premiumUnlocked', true), 'premiumUnlocked');
  assert.equal(resolveShownNotice('premiumUnlocked', 'premiumRevoked', true), 'premiumRevoked');
  assert.equal(resolveShownNotice('premiumRevoked', 'premiumUnlocked', false), 'premiumUnlocked');
});

test('store: publish -> get, 새 알림이 이전 것을 대체한다', () => {
  const s = createNoticeStore();
  assert.equal(s.get(), null);
  s.publish('premiumUnlocked');
  assert.equal(s.get(), 'premiumUnlocked');
  s.publish('premiumRevoked');
  assert.equal(s.get(), 'premiumRevoked');
});

test('store: dismiss 하면 사라지고 같은 사건으로 다시 뜨지 않는다(구독자는 변화 때만 불린다)', () => {
  const s = createNoticeStore();
  const seen: (string | null)[] = [];
  s.subscribe((c) => seen.push(c));
  s.publish('premiumUnlocked');
  s.publish('premiumUnlocked'); // 같은 값은 알리지 않는다
  s.dismiss();
  s.dismiss(); // 이미 비어 있으면 알리지 않는다
  assert.deepEqual(seen, ['premiumUnlocked', null]);
  assert.equal(s.get(), null);
});

test('store: dismiss(kind)는 지금 알림이 그 종류일 때만 닫는다', () => {
  const s = createNoticeStore();
  s.publish('premiumRevoked');
  s.dismiss('premiumUnlocked');
  assert.equal(s.get(), 'premiumRevoked');
  s.dismiss('premiumRevoked');
  assert.equal(s.get(), null);
});

test('store: 구독 해제 뒤에는 알리지 않고, 한 구독자의 오류가 다른 구독자를 막지 않는다', () => {
  const s = createNoticeStore();
  const seen: (string | null)[] = [];
  s.subscribe(() => {
    throw new Error('boom');
  });
  const off = s.subscribe((c) => seen.push(c));
  s.publish('premiumUnlocked');
  off();
  s.dismiss();
  assert.deepEqual(seen, ['premiumUnlocked']);
});

test('attach: 컨트롤러 이벤트 unlocked/revoked 를 알림으로 올리고, 해제하면 더는 올리지 않는다', () => {
  const s = createNoticeStore();
  let fire: ((state: unknown, event: 'unlocked' | 'revoked' | null) => void) | null = null;
  const off = s.attach({
    subscribe(l) {
      fire = l;
      return () => {
        fire = null;
      };
    },
  });
  assert.ok(fire);
  (fire as (state: unknown, event: 'unlocked' | 'revoked' | null) => void)({}, null);
  assert.equal(s.get(), null);
  (fire as (state: unknown, event: 'unlocked' | 'revoked' | null) => void)({}, 'unlocked');
  assert.equal(s.get(), 'premiumUnlocked');
  (fire as (state: unknown, event: 'unlocked' | 'revoked' | null) => void)({}, 'revoked');
  assert.equal(s.get(), 'premiumRevoked');
  off();
  assert.equal(fire, null);
});

test('통합: 실제 컨트롤러의 보류 후 완료/환불 흐름이 알림 한 줄로 이어진다', async () => {
  const store = createMemoryStore();
  let owned: 'owned' | 'notOwned' | 'pending' = 'pending';
  const controller = createEntitlementController({
    billing: {
      source: 'play',
      getProduct: async () => ({ state: 'ok', localizedPrice: 'TEST' }),
      purchase: async () => 'pending',
      queryOwned: async () => ({ result: owned, checkedAt: 1 }),
      restore: async () => 'none',
    },
    store,
    productId: 'kbfit_premium',
    sleep: async () => {},
  });
  const notices = createNoticeStore();
  notices.attach(controller);

  await controller.start(); // 보류: 무료로 유지, 알림 없음
  assert.equal(notices.get(), null);
  owned = 'owned';
  await controller.verify(); // 보류가 나중에 완료됨 -> 승격 알림 한 줄
  assert.equal(notices.get(), 'premiumUnlocked');
  notices.dismiss();
  owned = 'notOwned';
  await controller.verify(); // 환불/계정 변경 -> 해제 알림
  assert.equal(notices.get(), 'premiumRevoked');
});

test('suppress: 작업 중에는 그 종류의 알림을 올리지 않고, 끝나면(오류여도) 풀린다', async () => {
  const s = createNoticeStore();
  let fire: ((state: unknown, event: 'unlocked' | 'revoked' | null) => void) | null = null;
  s.attach({
    subscribe(l) {
      fire = l;
      return () => {};
    },
  });
  const emit = (e: 'unlocked' | 'revoked') => (fire as unknown as (st: unknown, ev: 'unlocked' | 'revoked') => void)({}, e);

  const result = await s.suppress('premiumUnlocked', async () => {
    emit('unlocked'); // 억제됨
    assert.equal(s.get(), null);
    emit('revoked'); // 다른 종류는 억제하지 않는다
    assert.equal(s.get(), 'premiumRevoked');
    return 'restored';
  });
  assert.equal(result, 'restored');

  emit('unlocked'); // 풀림
  assert.equal(s.get(), 'premiumUnlocked');

  s.dismiss();
  await assert.rejects(
    s.suppress('premiumUnlocked', async () => {
      throw new Error('boom');
    }),
    /boom/,
  );
  emit('unlocked'); // 오류로 끝나도 풀린다
  assert.equal(s.get(), 'premiumUnlocked');
});

test('suppress: 겹쳐 불러도 마지막 작업이 끝나야 풀린다', async () => {
  const s = createNoticeStore();
  let fire: ((state: unknown, event: 'unlocked' | 'revoked' | null) => void) | null = null;
  s.attach({
    subscribe(l) {
      fire = l;
      return () => {};
    },
  });
  const emit = () => (fire as unknown as (st: unknown, ev: 'unlocked') => void)({}, 'unlocked');
  let releaseA!: () => void;
  let releaseB!: () => void;
  const a = s.suppress('premiumUnlocked', () => new Promise<void>((r) => (releaseA = r)));
  const b = s.suppress('premiumUnlocked', () => new Promise<void>((r) => (releaseB = r)));
  releaseA();
  await a;
  emit();
  assert.equal(s.get(), null); // B 가 아직 진행 중
  releaseB();
  await b;
  emit();
  assert.equal(s.get(), 'premiumUnlocked');
});

// 표시되는 알림은 항상 현재 엔타이틀먼트 상태와 맞아야 한다: revoked 는 free 일 때만, unlocked 는 premium 일 때만.
type Ev = 'unlocked' | 'revoked' | null;
function attached() {
  const s = createNoticeStore();
  let fire: ((state: unknown, event: Ev) => void) | null = null;
  s.attach({
    subscribe(l) {
      fire = l;
      return () => {};
    },
  });
  const emit = (e: 'unlocked' | 'revoked') => (fire as unknown as (st: unknown, ev: Ev) => void)({}, e);
  return { s, emit };
}

test('상태 일치 (a): revoked 가 떠 있는 중 복원 성공(premium)이 되면 revoked 가 사라지고 unlocked 는 억제된다', async () => {
  const { s, emit } = attached();
  emit('revoked');
  assert.equal(s.get(), 'premiumRevoked');
  const r = await s.suppress(
    'premiumUnlocked',
    async () => {
      emit('unlocked'); // 복원 성공으로 premium 이 됨
      return 'restored';
    },
    { handled: (x) => x === 'restored' },
  );
  assert.equal(r, 'restored');
  assert.equal(s.get(), null);
});

test('상태 일치 (b): unlocked 가 떠 있는 중 환불로 free 가 되면 unlocked 가 사라지고 revoked 가 뜬다', () => {
  const { s, emit } = attached();
  emit('unlocked');
  assert.equal(s.get(), 'premiumUnlocked');
  emit('revoked');
  assert.equal(s.get(), 'premiumRevoked');
});

test('상태 일치 (b2): revoked 가 억제 중이어도 떠 있던 unlocked 는 폐기된다', async () => {
  const { s, emit } = attached();
  emit('unlocked');
  await s.suppress('premiumRevoked', async () => {
    emit('revoked');
  });
  assert.notEqual(s.get(), 'premiumUnlocked');
});

test('억제 (c1): 억제 중 발생한 알림을 작업이 설명하지 못하면(복원 결과가 none/오류) 끝난 뒤 뜬다', async () => {
  const { s, emit } = attached();
  await s.suppress(
    'premiumUnlocked',
    async () => {
      emit('unlocked'); // 복원과 무관한 승격(보류 결제 완료 등)
      assert.equal(s.get(), null);
      return 'none';
    },
    { handled: (x) => x === 'restored' },
  );
  assert.equal(s.get(), 'premiumUnlocked');
});

test('억제 (c2): 작업이 오류로 끝나도 억제 중 발생한 알림은 뜬다', async () => {
  const { s, emit } = attached();
  await assert.rejects(
    s.suppress('premiumUnlocked', async () => {
      emit('unlocked');
      throw new Error('boom');
    }),
    /boom/,
  );
  assert.equal(s.get(), 'premiumUnlocked');
});

test('억제 (c3): 억제 중 unlocked 뒤에 revoked 가 오면 끝난 뒤 unlocked 를 되살리지 않는다', async () => {
  const { s, emit } = attached();
  await s.suppress('premiumUnlocked', async () => {
    emit('unlocked');
    emit('revoked');
    return 'none';
  });
  assert.equal(s.get(), 'premiumRevoked');
});

test('억제 (c4): 작업이 설명한 알림(복원 성공)은 끝난 뒤에도 뜨지 않는다', async () => {
  const { s, emit } = attached();
  await s.suppress(
    'premiumUnlocked',
    async () => {
      emit('unlocked');
      return 'restored';
    },
    { handled: (x) => x === 'restored' },
  );
  assert.equal(s.get(), null);
});
