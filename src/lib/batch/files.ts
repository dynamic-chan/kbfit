// 일괄 처리 임시 파일 (docs/data.md 6-4). expo-file-system(SDK 57) 새 API 사용: Directory/File/Paths.
// 결과 파일은 앱 캐시 하위 `kbfit-batch/<세션>/` 로 모아 폴더째 지운다. 경로 목록은 저장하지 않는다.
// 삭제는 항상 isDeletableCachePath(앱 캐시 안의 file:// 만) 를 통과한 경로에만 한다: 갤러리/content:// 는 절대 지우지 않는다.
// 네이티브 모듈을 쓰므로 node 단위 테스트 대상이 아니다(선별 로직은 cleanup.ts 에서 테스트).
import { Directory, File, Paths } from 'expo-file-system';
import { isDeletableCachePath, selectFilesToDelete } from './cleanup.ts';
import type { BatchItem } from './types.ts';

const ROOT_NAME = 'kbfit-batch';

function root(): Directory {
  return new Directory(Paths.cache, ROOT_NAME);
}

function sessionDir(sessionId: string): Directory {
  return new Directory(Paths.cache, ROOT_NAME, sessionId);
}

/** 결과 파일 하나를 세션 폴더로 옮기고 새 URI 를 돌려준다. 실패하면 던진다(호출자가 원래 URI 를 쓴다). */
export function adoptResult(sessionId: string, resultUri: string, itemId: string): string {
  const dir = sessionDir(sessionId);
  dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, `${itemId}.jpg`);
  new File(resultUri).moveSync(dest, { overwrite: true });
  return dest.uri;
}

/** 앱 캐시 안의 파일만 지운다. 실패는 무시한다(앱 흐름을 막지 않는다). */
export function deleteCacheFiles(uris: readonly string[]): void {
  const cacheDirUri = Paths.cache.uri;
  for (const uri of uris) {
    if (!isDeletableCachePath(uri, cacheDirUri)) continue;
    try {
      const f = new File(uri);
      if (f.exists) f.delete();
    } catch {
      // 정리 실패는 무시
    }
  }
}

/** 세션을 끝낼 때: 결과 파일 + 선택기 사본(앱 캐시 안인 것만)을 지우고 세션 폴더를 제거한다. unchanged 결과(=원본)는 사본으로서만 지운다. */
export function cleanupSession(sessionId: string, items: readonly BatchItem[]): void {
  deleteCacheFiles(selectFilesToDelete(items, { cacheDirUri: Paths.cache.uri, includeSources: true }));
  try {
    const dir = sessionDir(sessionId);
    if (dir.exists) dir.delete();
  } catch {
    // 무시
  }
}

let startupCleaned = false;

/** 앱 시작(콜드 스타트) 때 한 번: 세션이 메모리뿐이므로 남아 있는 `kbfit-batch/` 는 모두 고아다. */
export function cleanupBatchRootOnStart(): void {
  if (startupCleaned) return;
  startupCleaned = true;
  try {
    const dir = root();
    if (dir.exists) dir.delete();
  } catch {
    // 무시
  }
}
