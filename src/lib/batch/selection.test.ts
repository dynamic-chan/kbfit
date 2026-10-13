import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptAssets, remainingSlots, toBatchItem } from './selection.ts';
import { MAX_BATCH } from './types.ts';

const asset = (n: number) => ({ uri: `file:///cache/ImagePicker/${n}.jpg`, width: 4000, height: 3000, fileSize: 3_000_000 });
const assets = (count: number, from = 0) => Array.from({ length: count }, (_, i) => asset(from + i));
let seq = 0;
const makeId = () => `id${++seq}`;

test('상한은 20장이다', () => {
  assert.equal(MAX_BATCH, 20);
});

test('첫 선택 21장 -> 앞의 20장만, limited (확정 D5)', () => {
  const r = acceptAssets(0, assets(21), makeId);
  assert.equal(r.items.length, 20);
  assert.equal(r.limited, true);
  assert.equal(r.items[0].sourceUri, asset(0).uri);
  assert.equal(r.items[19].sourceUri, asset(19).uri); // 앞에서부터
});

test('정확히 20장은 limited 가 아니다', () => {
  const r = acceptAssets(0, assets(20), makeId);
  assert.equal(r.items.length, 20);
  assert.equal(r.limited, false);
});

test('이미 18장 + 5장 추가 -> 앞의 2장만, limited (D5)', () => {
  const r = acceptAssets(18, assets(5, 100), makeId);
  assert.equal(r.items.length, 2);
  assert.equal(r.limited, true);
  assert.equal(r.items[0].sourceUri, asset(100).uri);
  assert.equal(r.items[1].sourceUri, asset(101).uri);
});

test('이미 20장이면 아무것도 받지 않는다', () => {
  const r = acceptAssets(20, assets(3), makeId);
  assert.equal(r.items.length, 0);
  assert.equal(r.limited, true);
  assert.equal(remainingSlots(20), 0);
  assert.equal(remainingSlots(25), 0); // 음수가 되지 않는다
});

test('남은 자리 안에서 추가하면 limited 가 아니다', () => {
  const r = acceptAssets(10, assets(10), makeId);
  assert.equal(r.items.length, 10);
  assert.equal(r.limited, false);
});

test('유효하지 않은 항목은 무시하고 개수에도 포함하지 않는다 (data.md 7-3, 9절)', () => {
  const bad = [
    { uri: '', width: 100, height: 100 },
    { uri: '   ', width: 100 },
    { uri: 'file:///a.jpg', width: 0 },
    { uri: 'file:///a.jpg', width: -5 },
    { uri: 'file:///a.jpg', width: 1.5 },
    { uri: 'file:///a.jpg', width: '100' },
    { uri: 42, width: 100 },
    { width: 100 },
    null as unknown as object,
  ];
  const r = acceptAssets(0, [...bad, asset(1)], makeId);
  assert.equal(r.items.length, 1);
  assert.equal(r.limited, false);
});

test('유효하지 않은 항목 때문에 잘렸다고 안내하지 않는다', () => {
  const list = [...assets(19), { uri: '', width: 10 }];
  const r = acceptAssets(0, list, makeId);
  assert.equal(r.items.length, 19);
  assert.equal(r.limited, false);
});

test('fileSize 가 없거나 이상하면 0 (압축 함수가 실제 크기를 다시 읽는다)', () => {
  assert.equal(toBatchItem({ uri: 'file:///a.jpg', width: 10 }, 'x')?.originalBytes, 0);
  assert.equal(toBatchItem({ uri: 'file:///a.jpg', width: 10, fileSize: -1 }, 'x')?.originalBytes, 0);
  assert.equal(toBatchItem({ uri: 'file:///a.jpg', width: 10, fileSize: Number.NaN }, 'x')?.originalBytes, 0);
  assert.equal(toBatchItem({ uri: 'file:///a.jpg', width: 10, fileSize: 1234.9 }, 'x')?.originalBytes, 1234);
});

test('새 항목의 초기 상태', () => {
  const it = toBatchItem(asset(1), 'x');
  assert.ok(it);
  assert.equal(it.status, 'queued');
  assert.equal(it.saveStatus, 'notApplicable');
  assert.equal(it.resultUri, null);
});
