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

  const refs = new Map<number, ImageRef>();
  const outputs = new Map<string, { uri: string; width: number; height: number }>();
  const keyOf = (scale: number, quality: number) => `${scale}:${quality}`;

  const encode = async (scale: number, quality: number) => {
    let ref = refs.get(scale);
    if (!ref) {
      const ctx = ImageManipulator.manipulate(sourceUri);
      if (scale < 1) ctx.resize({ width: Math.max(1, Math.round(sourceWidth * scale)) });
      ref = await ctx.renderAsync();
      refs.set(scale, ref);
    }
    const saved = await ref.saveAsync({ compress: quality, format: SaveFormat.JPEG });
    outputs.set(keyOf(scale, quality), { uri: saved.uri, width: saved.width, height: saved.height });
    return fileSize(saved.uri);
  };

  const startedAt = Date.now();
  let outcome: SearchOutcome;
  let renders = 0;
  try {
    outcome = await searchTargetSize(encode, targetBytes);
  } catch (e) {
    outputs.forEach((o) => safeDelete(o.uri));
    throw e;
  } finally {
    // 렌더된 비트맵(특히 원본 해상도)이 검색 후에도 메모리에 남지 않게 해제한다.
    renders = refs.size;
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
