// 사진 선택 결과를 항목으로 바꾸고 20장 상한을 적용한다 (docs/data.md 7-3, 확정 D5). 순수 함수.
import { MAX_BATCH, type BatchItem, type PickedAsset } from './types.ts';

export type AcceptResult = {
  items: BatchItem[];
  /** 남은 자리보다 많이 골라서 뒤를 잘랐는가 -> `batchLimit` 안내 */
  limited: boolean;
};

let counter = 0;
/** 목록 키용 임의 ID. 사진 식별자가 아니다. */
export function makeItemId(): string {
  counter += 1;
  return `i${counter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** 선택기 값이 비정상이면 항목으로 만들지 않는다(실패로 만들지 않고 무시, data.md 7-3 "항목 유효성"). */
export function toBatchItem(asset: PickedAsset, id: string): BatchItem | null {
  if (typeof asset.uri !== 'string' || asset.uri.trim() === '') return null;
  const width = asset.width;
  if (typeof width !== 'number' || !Number.isInteger(width) || width < 1) return null;
  const height = typeof asset.height === 'number' && Number.isFinite(asset.height) && asset.height > 0 ? asset.height : 0;
  const bytes =
    typeof asset.fileSize === 'number' && Number.isFinite(asset.fileSize) && asset.fileSize > 0
      ? Math.floor(asset.fileSize)
      : 0;
  return {
    id,
    sourceUri: asset.uri,
    originalBytes: bytes,
    width,
    height,
    status: 'queued',
    resultUri: null,
    resultBytes: null,
    resultWidth: null,
    resultHeight: null,
    errorCode: null,
    saveStatus: 'notApplicable',
  };
}

/** 남은 자리. 상한을 넘은 값이 들어와도 음수가 되지 않는다. */
export function remainingSlots(currentCount: number, max: number = MAX_BATCH): number {
  return Math.max(0, max - Math.max(0, currentCount));
}

/**
 * 선택기가 돌려준 목록에서 유효한 것만 골라 앞에서부터 남은 자리만큼만 받는다.
 * - 첫 선택 21장 -> 앞의 20장. 18장 + 5장 추가 -> 앞의 2장.
 * - 유효하지 않은 항목은 개수에 포함하지 않는다(그것 때문에 잘렸다고 안내하지도 않는다).
 */
export function acceptAssets(
  currentCount: number,
  assets: readonly PickedAsset[],
  makeId: () => string = makeItemId,
  max: number = MAX_BATCH,
): AcceptResult {
  const slots = remainingSlots(currentCount, max);
  const valid: BatchItem[] = [];
  for (const asset of assets) {
    if (valid.length >= slots + 1) break; // 잘렸는지 판정하려면 한 개만 더 보면 된다
    const item = toBatchItem(asset ?? {}, makeId());
    if (item) valid.push(item);
  }
  return { items: valid.slice(0, slots), limited: valid.length > slots };
}
