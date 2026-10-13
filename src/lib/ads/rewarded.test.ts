import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createRewardedController,
  type RewardedEvents,
  type RewardedHandle,
  type RewardedPort,
} from './rewarded.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

type Fake = {
  port: RewardedPort;
  creates: number;
  shows: number;
  destroys: number;
  events: RewardedEvents | null;
  showImpl: () => Promise<void>;
  createImpl: (() => void) | null;
};

function fakePort(): Fake {
  const f: Fake = {
    creates: 0,
    shows: 0,
    destroys: 0,
    events: null,
    showImpl: async () => undefined,
    createImpl: null,
    port: {
      create(events: RewardedEvents): RewardedHandle {
        f.createImpl?.();
        f.creates += 1;
        f.events = events;
        return {
          show: () => {
            f.shows += 1;
            return f.showImpl();
          },
          destroy: () => {
            f.destroys += 1;
          },
        };
      },
    },
  };
  return f;
}

function setup(opts: { loadTimeoutMs?: number } = {}) {
  const fake = fakePort();
  let rewards = 0;
  // 가짜 타이머: 수동으로 시간을 넘긴다
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const c = createRewardedController({
    port: fake.port,
    onReward: () => void (rewards += 1),
    loadTimeoutMs: opts.loadTimeoutMs,
    setTimer: (fn) => {
      timers.set(nextTimer, fn);
      return nextTimer++;
    },
    clearTimer: (id) => void timers.delete(id as number),
  });
  return { fake, c, rewards: () => rewards, timers };
}

test('load 는 로드만 한다: 표시(show)는 호출되지 않는다 (사용자가 누를 때만 표시)', () => {
  const { fake, c } = setup();
  c.load();
  assert.equal(c.getState().phase, 'loading');
  fake.events?.onLoaded();
  assert.equal(c.getState().phase, 'ready');
  assert.equal(fake.shows, 0);
});

test('보상 획득 이벤트가 있을 때만 onReward + granted', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  assert.equal(c.getState().phase, 'showing');
  fake.events?.onEarned();
  assert.equal(rewards(), 1);
  fake.events?.onClosed();
  assert.equal(await p, 'granted');
  assert.equal(c.getState().phase, 'idle');
  assert.equal(fake.destroys, 1); // 한 번 쓰면 해제
});

test('보상 없이 닫으면 체험권을 부여하지 않는다 (closedEarly)', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  fake.events?.onClosed();
  assert.equal(await p, 'closedEarly');
  assert.equal(rewards(), 0);
  assert.equal(c.getState().phase, 'idle');
});

test('보상 이벤트가 중복으로 와도 한 번만 부여한다', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  fake.events?.onEarned();
  fake.events?.onEarned();
  fake.events?.onClosed();
  await p;
  assert.equal(rewards(), 1);
});

test('재생 중이 아닐 때 온 보상 이벤트는 무시한다 (로드 중/준비 상태)', () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onEarned();
  fake.events?.onLoaded();
  fake.events?.onEarned();
  assert.equal(rewards(), 0);
});

test('로드 실패: 부여 없음, failed, 다시 load 하면 재시도', () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onError();
  assert.equal(c.getState().phase, 'failed');
  assert.equal(rewards(), 0);
  assert.equal(fake.destroys, 1);
  c.load();
  assert.equal(c.getState().phase, 'loading');
  assert.equal(fake.creates, 2);
});

test('create 가 던지면 로드 실패로 본다', () => {
  const { fake, c } = setup();
  fake.createImpl = () => {
    throw new Error('sdk unavailable');
  };
  c.load();
  assert.equal(c.getState().phase, 'failed');
});

test('로드 시간 초과: failed, 늦게 온 LOADED 는 무시', () => {
  const { fake, c, timers } = setup();
  c.load();
  const events = fake.events;
  for (const fn of [...timers.values()]) fn();
  assert.equal(c.getState().phase, 'failed');
  events?.onLoaded(); // 이미 해제된 인스턴스의 늦은 이벤트
  assert.equal(c.getState().phase, 'failed');
});

test('준비되지 않았는데 show 하면 즉시 failed (광고를 띄우지 않는다)', async () => {
  const { fake, c } = setup();
  assert.equal(await c.show(), 'failed'); // idle
  c.load();
  assert.equal(await c.show(), 'failed'); // loading
  assert.equal(fake.shows, 0);
});

test('표시 중 오류(보상 전): failed, 부여 없음', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  fake.events?.onError();
  assert.equal(await p, 'failed');
  assert.equal(rewards(), 0);
  assert.equal(c.getState().phase, 'failed');
});

test('보상을 받은 뒤 오류가 나도 보상은 유효하다', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  fake.events?.onEarned();
  fake.events?.onError();
  assert.equal(await p, 'granted');
  assert.equal(rewards(), 1);
});

test('show() 가 reject 되면(이미 요청됨 등) failed 로 끝나고 부여하지 않는다', async () => {
  const { fake, c, rewards } = setup();
  fake.showImpl = () => Promise.reject(new Error('already requested'));
  c.load();
  fake.events?.onLoaded();
  assert.equal(await c.show(), 'failed');
  assert.equal(rewards(), 0);
  assert.equal(c.getState().phase, 'failed');
});

test('show() 가 동기로 던져도 failed', async () => {
  const { fake, c } = setup();
  fake.showImpl = () => {
    throw new Error('destroyed');
  };
  c.load();
  fake.events?.onLoaded();
  assert.equal(await c.show(), 'failed');
});

test('재생 중에 show 를 또 불러도 광고를 두 번 띄우지 않는다', async () => {
  const { fake, c } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  assert.equal(await c.show(), 'failed');
  assert.equal(fake.shows, 1);
  fake.events?.onClosed();
  await p;
});

test('로딩/준비 중 load 를 또 불러도 광고를 다시 만들지 않는다', () => {
  const { fake, c } = setup();
  c.load();
  c.load();
  fake.events?.onLoaded();
  c.load();
  assert.equal(fake.creates, 1);
});

test('closedEarly 뒤 load 로 다시 볼 수 있다. 이전 인스턴스의 늦은 이벤트는 무시한다', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  const first = fake.events;
  first?.onLoaded();
  const p = c.show();
  first?.onClosed();
  assert.equal(await p, 'closedEarly');
  c.load();
  const second = fake.events;
  assert.notEqual(first, second);
  first?.onEarned(); // 오래된 인스턴스
  first?.onLoaded();
  assert.equal(c.getState().phase, 'loading');
  assert.equal(rewards(), 0);
  second?.onLoaded();
  assert.equal(c.getState().phase, 'ready');
});

test('dispose: 재생 중이 아니면 광고를 해제하고 이후 이벤트/로드를 무시한다', () => {
  const { fake, c, rewards } = setup();
  c.load();
  const events = fake.events;
  c.dispose();
  assert.equal(fake.destroys, 1);
  events?.onLoaded();
  c.load();
  assert.equal(fake.creates, 1);
  assert.equal(rewards(), 0);
});

test('dispose: 재생 중에는 닫힘 이벤트까지 둔다(보상이 유실되지 않는다)', async () => {
  const { fake, c, rewards } = setup();
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  c.dispose();
  assert.equal(fake.destroys, 0);
  fake.events?.onEarned();
  fake.events?.onClosed();
  assert.equal(await p, 'granted');
  assert.equal(rewards(), 1);
});

test('onReward 가 던져도 광고 흐름은 계속된다', async () => {
  const fake = fakePort();
  const c = createRewardedController({
    port: fake.port,
    onReward: () => {
      throw new Error('boom');
    },
  });
  c.load();
  fake.events?.onLoaded();
  const p = c.show();
  fake.events?.onEarned();
  fake.events?.onClosed();
  assert.equal(await p, 'granted');
  await tick();
});

test('구독자는 phase 가 바뀔 때만 불린다', () => {
  const { fake, c } = setup();
  const seen: string[] = [];
  c.subscribe((s) => seen.push(s.phase));
  c.load();
  fake.events?.onLoaded();
  assert.deepEqual(seen, ['loading', 'ready']);
});
