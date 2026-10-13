import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeletableCachePath, selectFilesToDelete } from './cleanup.ts';
import { acceptAssets } from './selection.ts';
import type { BatchItem } from './types.ts';

const CACHE = 'file:///data/user/0/com.example.kbfit/cache/';
const opts = { cacheDirUri: CACHE, includeSources: false };

let seq = 0;
function item(sourceUri: string, patch: Partial<BatchItem> = {}): BatchItem {
  const base = acceptAssets(0, [{ uri: sourceUri, width: 4000, height: 3000, fileSize: 3_000_000 }], () => `i${++seq}`).items[0];
  return { ...base, ...patch };
}

test('앱 캐시 하위 file:// 만 삭제 가능', () => {
  assert.equal(isDeletableCachePath(`${CACHE}ImagePicker/a.jpg`, CACHE), true);
  assert.equal(isDeletableCachePath(`${CACHE}kbfit-batch/s1/a.jpg`, CACHE), true);
  // 슬래시 없는 캐시 URI 도 같은 취급
  assert.equal(isDeletableCachePath(`${CACHE}x.jpg`, CACHE.slice(0, -1)), true);
});

test('외부 경로/content:// 는 삭제 불가 (금지 규칙 1)', () => {
  assert.equal(isDeletableCachePath('content://media/external/images/media/42', CACHE), false);
  assert.equal(isDeletableCachePath('content://com.android.providers.media.documents/document/image%3A42', CACHE), false);
  assert.equal(isDeletableCachePath('file:///storage/emulated/0/DCIM/Camera/IMG_1.jpg', CACHE), false);
  assert.equal(isDeletableCachePath('file:///data/user/0/com.example.kbfit/files/kbfit-kv/entitlement', CACHE), false); // 프리미엄 캐시 파일
  assert.equal(isDeletableCachePath('ph://ABC-123', CACHE), false);
  assert.equal(isDeletableCachePath('https://example.com/a.jpg', CACHE), false);
  assert.equal(isDeletableCachePath('/data/user/0/com.example.kbfit/cache/a.jpg', CACHE), false); // file:// 가 아니다
});

test('접두가 비슷한 다른 폴더(cache2)는 삭제 불가', () => {
  assert.equal(isDeletableCachePath('file:///data/user/0/com.example.kbfit/cache2/a.jpg', CACHE), false);
  assert.equal(isDeletableCachePath('file:///data/user/0/com.example.kbfit/cache-old/a.jpg', CACHE), false);
});

test('캐시 폴더 자체는 삭제 불가', () => {
  assert.equal(isDeletableCachePath(CACHE, CACHE), false);
  assert.equal(isDeletableCachePath(CACHE.slice(0, -1), CACHE), false);
});

test('상위 폴더 이동(.., 인코딩 포함)/쿼리/조각/널 문자는 거부', () => {
  assert.equal(isDeletableCachePath(`${CACHE}../files/kbfit-kv/entitlement`, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}a/../../files/x`, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}%2e%2e/files/x`, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}a.jpg?x=1`, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}a.jpg#frag`, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}a\0.jpg`, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}%`, CACHE), false); // 잘못된 인코딩
});

test('잘못된 입력 타입과 잘못된 캐시 URI 는 거부', () => {
  assert.equal(isDeletableCachePath(undefined, CACHE), false);
  assert.equal(isDeletableCachePath(null, CACHE), false);
  assert.equal(isDeletableCachePath(42, CACHE), false);
  assert.equal(isDeletableCachePath(`${CACHE}a.jpg`, ''), false);
  assert.equal(isDeletableCachePath(`${CACHE}a.jpg`, 'file://'), false);
  assert.equal(isDeletableCachePath(`${CACHE}a.jpg`, '/cache/'), false);
});

test('결과 파일 선별: hit/missed 의 결과만, 앱 캐시 안인 것만', () => {
  const items = [
    item(`${CACHE}ImagePicker/1.jpg`, { status: 'hit', resultUri: `${CACHE}kbfit-batch/s/1.jpg` }),
    item(`${CACHE}ImagePicker/2.jpg`, { status: 'missed', resultUri: `${CACHE}kbfit-batch/s/2.jpg` }),
    item(`${CACHE}ImagePicker/3.jpg`, { status: 'failed' }),
    item(`${CACHE}ImagePicker/4.jpg`, { status: 'queued' }),
  ];
  assert.deepEqual(selectFilesToDelete(items, opts), [`${CACHE}kbfit-batch/s/1.jpg`, `${CACHE}kbfit-batch/s/2.jpg`]);
});

test('unchanged: 결과 URI(= 원본)는 결과 파일로 취급하지 않는다 (data.md 6-4, 핵심 금지)', () => {
  const src = `${CACHE}ImagePicker/small.jpg`;
  const items = [item(src, { status: 'unchanged', resultUri: src })];
  assert.deepEqual(selectFilesToDelete(items, opts), []); // 세션 중 정리/저장 후 정리에서 지우지 않는다
});

test('unchanged 가 아닌 항목이라도 결과 URI 가 어떤 원본 URI 와 같으면 지우지 않는다 (방어)', () => {
  const shared = `${CACHE}ImagePicker/shared.jpg`;
  const items = [
    item(shared, { status: 'hit', resultUri: shared }), // 이동 실패 등으로 결과가 원본과 같은 값이 된 경우
  ];
  assert.deepEqual(selectFilesToDelete(items, opts), []);
});

test('결과 URI 가 외부 경로/content:// 이면 지우지 않는다', () => {
  const items = [
    item(`${CACHE}ImagePicker/1.jpg`, { status: 'hit', resultUri: 'content://media/external/images/media/9' }),
    item(`${CACHE}ImagePicker/2.jpg`, { status: 'missed', resultUri: 'file:///storage/emulated/0/Pictures/x.jpg' }),
  ];
  assert.deepEqual(selectFilesToDelete(items, opts), []);
});

test('세션 종료 정리(includeSources): 앱 캐시 안의 선택기 사본은 포함, 갤러리 원본/content:// 는 제외', () => {
  const items = [
    item(`${CACHE}ImagePicker/1.jpg`, { status: 'hit', resultUri: `${CACHE}kbfit-batch/s/1.jpg` }),
    item(`${CACHE}ImagePicker/small.jpg`, { status: 'unchanged', resultUri: `${CACHE}ImagePicker/small.jpg` }),
    item('content://media/external/images/media/42', { status: 'hit', resultUri: `${CACHE}kbfit-batch/s/3.jpg` }),
    item('file:///storage/emulated/0/DCIM/Camera/IMG_1.jpg', { status: 'unchanged', resultUri: 'file:///storage/emulated/0/DCIM/Camera/IMG_1.jpg' }),
  ];
  const out = selectFilesToDelete(items, { cacheDirUri: CACHE, includeSources: true });
  assert.deepEqual(out.sort(), [
    `${CACHE}ImagePicker/1.jpg`,
    `${CACHE}ImagePicker/small.jpg`, // unchanged 의 원본은 "선택기 사본"으로서 세션이 끝날 때만
    `${CACHE}kbfit-batch/s/1.jpg`,
    `${CACHE}kbfit-batch/s/3.jpg`,
  ].sort());
  assert.equal(out.some((u) => u.startsWith('content://')), false);
  assert.equal(out.some((u) => u.includes('DCIM')), false);
});

test('중복 제거', () => {
  const dup = `${CACHE}ImagePicker/same.jpg`;
  const items = [item(dup, { status: 'queued' }), item(dup, { status: 'queued' })];
  assert.deepEqual(selectFilesToDelete(items, { cacheDirUri: CACHE, includeSources: true }), [dup]);
});

test('includeSources 가 꺼져 있으면 선택기 사본은 포함하지 않는다(처리 중/저장 전)', () => {
  const items = [item(`${CACHE}ImagePicker/1.jpg`, { status: 'hit', resultUri: `${CACHE}kbfit-batch/s/1.jpg` })];
  assert.deepEqual(selectFilesToDelete(items, opts), [`${CACHE}kbfit-batch/s/1.jpg`]);
});
