import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAdsInitializer } from './initializer.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

test('허용되지 않으면 초기화를 호출하지 않는다', async () => {
  let n = 0;
  const init = createAdsInitializer({ initialize: async () => void (n += 1) });
  init.evaluate(false);
  await tick();
  assert.equal(n, 0);
  assert.equal(init.getState(), 'idle');
});

test('허용되면 한 번만 초기화한다(여러 번 평가해도)', async () => {
  let n = 0;
  const init = createAdsInitializer({ initialize: async () => void (n += 1) });
  init.evaluate(true);
  init.evaluate(true);
  await tick();
  init.evaluate(true);
  await tick();
  assert.equal(n, 1);
  assert.equal(init.getState(), 'ready');
});

test('초기화 중에 허용이 취소돼도 그대로 진행한다(취소 없음), 이후 재호출은 없다', async () => {
  let n = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const init = createAdsInitializer({
    initialize: async () => {
      n += 1;
      await gate;
    },
  });
  init.evaluate(true);
  assert.equal(init.getState(), 'initializing');
  init.evaluate(false);
  release();
  await tick();
  assert.equal(init.getState(), 'ready');
  assert.equal(n, 1);
});

test('실패하면 failed, 다음 평가(허용)에서 다시 시도한다', async () => {
  let n = 0;
  const init = createAdsInitializer({
    initialize: async () => {
      n += 1;
      if (n === 1) throw new Error('x');
    },
  });
  init.evaluate(true);
  await tick();
  assert.equal(init.getState(), 'failed');
  init.evaluate(false);
  await tick();
  assert.equal(n, 1);
  init.evaluate(true);
  await tick();
  assert.equal(init.getState(), 'ready');
  assert.equal(n, 2);
});

test('동기로 던지는 초기화 함수도 failed 로 처리한다', async () => {
  const init = createAdsInitializer({
    initialize: () => {
      throw new Error('sync');
    },
  });
  init.evaluate(true);
  await tick();
  assert.equal(init.getState(), 'failed');
});
