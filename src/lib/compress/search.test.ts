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

test('전형적인 경우 인코딩 횟수가 적다 (성능 회귀 방지)', async () => {
  const r = await searchTargetSize(fake(1_000_000), 100_000);
  assert.equal(r.hit, true);
  assert.ok(r.encodes <= 11, `인코딩 ${r.encodes}회`);
});

test('용량이 해상도^3에 비례해도 목표에 가깝게 맞춘다 (해상도 재확장)', async () => {
  const cubic = async (scale: number, quality: number) =>
    Math.round(1_000_000 * scale ** 3 * (0.1 + quality));
  const target = 100_000;
  const r = await searchTargetSize(cubic, target);
  assert.equal(r.hit, true);
  assert.ok(r.bytes <= target);
  assert.ok(r.bytes >= target * 0.85, `너무 작게 압축됨: ${r.bytes}`);
  assert.ok(r.encodes <= 14, `인코딩 ${r.encodes}회`);
});

test('용량이 해상도에 선형 비례해도 수렴한다', async () => {
  const linear = async (scale: number, quality: number) =>
    Math.round(1_000_000 * scale * (0.1 + quality));
  const r = await searchTargetSize(linear, 100_000);
  assert.equal(r.hit, true);
  assert.ok(r.bytes <= 100_000);
});

test('고정 오버헤드가 있어도 성공 가능한 목표를 실패로 판정하지 않는다', async () => {
  // 용량 = 5000 (해상도와 무관한 고정분) + 해상도^2 비례분
  const overhead = async (scale: number, quality: number) =>
    Math.round(5_000 + 1_000_000 * scale ** 2 * (0.1 + quality));
  const r = await searchTargetSize(overhead, 7_000);
  assert.equal(r.hit, true, `실패 판정: scale=${r.scale} bytes=${r.bytes}`);
  assert.ok(r.bytes <= 7_000);
});

test('가능한 최소 용량 바로 위의 목표도 성공으로 판정한다 (최소 해상도 확인)', async () => {
  const overhead = async (scale: number, quality: number) =>
    Math.round(5_000 + 1_000_000 * scale ** 2 * (0.1 + quality));
  // MIN_SCALE(0.05), 최소 화질에서의 용량은 6000. 6100이면 간신히 가능하다.
  const r = await searchTargetSize(overhead, 6_100);
  assert.equal(r.hit, true, `실패 판정: scale=${r.scale} bytes=${r.bytes}`);
  assert.ok(r.bytes <= 6_100);
});
