import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import { searchTargetSize, type SearchOutcome } from './search';

// 1KB = 1000B 로 계산한다. 1024 기준으로 검사하는 폼에서도 통과하도록 보수적으로 잡는다.
export const BYTES_PER_KB = 1000;

export type CompressResult = {
  uri: string;
  bytes: number;
  width: number;
  height: number;
  /** 목표 용량 이하로 만들었는지 */
  hit: boolean;
  /** 원본이 이미 목표 이하라 그대로 반환했는지 */
  unchanged: boolean;
};

function fileSize(uri: string): number {
  return new File(uri).size ?? 0;
}

function safeDelete(uri: string) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // 임시 파일 정리 실패는 무시
  }
}

export async function compressToTargetKB(
  sourceUri: string,
  sourceWidth: number,
  targetKB: number,
): Promise<CompressResult> {
  const targetBytes = Math.floor(targetKB * BYTES_PER_KB);
  const originalBytes = fileSize(sourceUri);
  if (originalBytes > 0 && originalBytes <= targetBytes) {
    return { uri: sourceUri, bytes: originalBytes, width: sourceWidth, height: 0, hit: true, unchanged: true };
  }

  // 렌더된 비트맵(원본 해상도는 수십 MB)을 모두 들고 있으면 저사양 기기에서 메모리 부족으로 앱이 종료될 수 있다.
  // 렌더 후 최근에 쓴 2개(현재 해상도 + 직전 해상도)만 남도록, 새로 렌더하기 전에 오래된 것부터 해제한다.
  // 검색은 해상도를 한 방향으로 옮기고 실패 시 직전 값으로 돌아가므로 2개면 충분하며,
  // 해제된 해상도가 다시 필요하면 재렌더한다 (정확성에는 영향 없음).
  const MAX_LIVE_REFS = 2;
  const refs = new Map<number, ImageRef>();
  let renders = 0;
  const outputs = new Map<string, { uri: string; width: number; height: number }>();
  const keyOf = (scale: number, quality: number) => `${scale}:${quality}`;

  const refFor = async (scale: number): Promise<ImageRef> => {
    const cached = refs.get(scale);
    if (cached) {
      refs.delete(scale); // 사용 순서 갱신 (Map은 삽입 순서를 유지)
      refs.set(scale, cached);
      return cached;
    }
    // 렌더 전에 먼저 퇴출한다. 렌더 후에 퇴출하면 순간적으로 비트맵이 MAX_LIVE_REFS + 1개 살아 있다.
    while (refs.size >= MAX_LIVE_REFS) {
      const oldest = refs.keys().next().value as number;
      const stale = refs.get(oldest);
      refs.delete(oldest); // release()가 던져도 finally에서 이중 해제되지 않도록 먼저 뺀다
      stale?.release();
    }
    const ctx = ImageManipulator.manipulate(sourceUri);
    if (scale < 1) ctx.resize({ width: Math.max(1, Math.round(sourceWidth * scale)) });
    const ref = await ctx.renderAsync();
    renders++;
    refs.set(scale, ref);
    return ref;
  };

  const encode = async (scale: number, quality: number) => {
    const ref = await refFor(scale);
    const saved = await ref.saveAsync({ compress: quality, format: SaveFormat.JPEG });
    outputs.set(keyOf(scale, quality), { uri: saved.uri, width: saved.width, height: saved.height });
    return fileSize(saved.uri);
  };

  const startedAt = Date.now();
  let outcome: SearchOutcome;
  try {
    outcome = await searchTargetSize(encode, targetBytes);
  } catch (e) {
    outputs.forEach((o) => safeDelete(o.uri));
    throw e;
  } finally {
    // 렌더된 비트맵(특히 원본 해상도)이 검색 후에도 메모리에 남지 않게 해제한다.
    refs.forEach((r) => r.release());
    refs.clear();
  }

  if (__DEV__) {
    console.log(
      `[kbfit] compress target=${targetKB}KB encodes=${outcome.encodes} renders=${renders} ms=${Date.now() - startedAt} scale=${outcome.scale.toFixed(2)} q=${outcome.quality.toFixed(2)} bytes=${outcome.bytes}`,
    );
  }

  const chosen = outputs.get(keyOf(outcome.scale, outcome.quality));
  outputs.forEach((o) => {
    if (o !== chosen) safeDelete(o.uri);
  });
  if (!chosen) throw new Error('compress failed');

  return {
    uri: chosen.uri,
    bytes: outcome.bytes,
    width: chosen.width,
    height: chosen.height,
    hit: outcome.hit,
    unchanged: false,
  };
}
