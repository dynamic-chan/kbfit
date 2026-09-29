import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchTargetSize } from './search.ts';

// 가짜 인코더: 용량이 해상도^2 * (0.1 + 화질)에 비례
const fake = (base: number) => async (scale: number, quality: number) =>
  Math.round(base * scale * scale * (0.1 + quality));

test('화질만 낮춰서 목표에 맞추고 목표를 넘지 않는다', async () => {
  const target = 500_000;
  const r = await searchTargetSize(fake(1_000_000), target);
  assert.equal(r.hit, true);
  assert.equal(r.scale, 1);
  assert.ok(r.bytes <= target);
  assert.ok(r.bytes > target * 0.9, `너무 작게 압축됨: ${r.bytes}`);
});

test('목표가 원본 최대 화질보다 크면 화질 1로 끝낸다', async () => {
  const r = await searchTargetSize(fake(100_000), 500_000);
  assert.equal(r.quality, 1);
  assert.equal(r.hit, true);
});

test('화질만으로 안 되면 해상도를 줄인다', async () => {
  const target = 50_000;
  const r = await searchTargetSize(fake(1_000_000), target);
  assert.equal(r.hit, true);
  assert.ok(r.scale < 1);
  assert.ok(r.bytes <= target);
});

test('불가능한 목표는 hit=false를 반환한다', async () => {
  const r = await searchTargetSize(fake(1_000_000_000), 10);
  assert.equal(r.hit, false);
});
