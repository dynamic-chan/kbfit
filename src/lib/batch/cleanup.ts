// 임시 파일 정리 대상 선별 (docs/data.md 6-4). 순수 함수: 삭제 자체는 호출자가 한다.
// 핵심 금지 규칙:
//  (1) 앱 캐시 하위가 아닌 경로, content://, 갤러리 자산은 삭제하지 않는다.
//  (2) `unchanged` 항목의 resultUri 는 원본(sourceUri)이다. 결과 파일로 취급해 삭제하면 안 된다
//      (선택기 사본이 먼저 사라져 "이미 작음" 행의 썸네일이 깨진다). 결과 파일 선별은 sourceUri 와 같은 값을 모두 제외한다.
import type { BatchItem } from './types.ts';

const FILE_SCHEME = 'file://';

function withTrailingSlash(dirUri: string): string {
  return dirUri.endsWith('/') ? dirUri : `${dirUri}/`;
}

/**
 * 앱 캐시 폴더 안의 파일 URI 인가. 이 함수가 true 인 경로만 삭제해도 된다.
 * - file:// 만 허용(content://, http:// 등 거부), 캐시 폴더 자체는 거부.
 * - 상위 폴더 이동(`..`, 인코딩된 것 포함), 쿼리(?)/조각(#), 널 문자가 있으면 거부.
 * - 접두 비교는 경계(`/`)까지 포함해 `cache` 와 `cache2` 를 구별한다.
 */
export function isDeletableCachePath(uri: unknown, cacheDirUri: string): boolean {
  if (typeof uri !== 'string' || typeof cacheDirUri !== 'string') return false;
  if (!cacheDirUri.startsWith(FILE_SCHEME) || cacheDirUri.length <= FILE_SCHEME.length) return false;
  if (!uri.startsWith(FILE_SCHEME)) return false;
  if (/[?#\0]/.test(uri)) return false;

  let decoded: string;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    return false;
  }
  if (/[\0]/.test(decoded)) return false;
  if (decoded.split(/[\/]/).includes('..') || uri.split('/').includes('..')) return false;

  const root = withTrailingSlash(cacheDirUri);
  if (!uri.startsWith(root)) return false;
  return uri.length > root.length; // 캐시 폴더 자체는 제외
}

export type CleanupOptions = {
  /** 앱 캐시 폴더 URI(Paths.cache.uri) */
  cacheDirUri: string;
  /** true 면 선택기 사본(sourceUri)도 포함한다. 세션을 끝낼 때만 켠다(처리 중/저장 전에는 썸네일과 재저장이 필요하다). */
  includeSources: boolean;
};

/**
 * 삭제해도 되는 파일 URI 목록(중복 제거).
 * - 결과 파일: status 가 hit/missed 이고 resultUri 가 있고, 어떤 항목의 sourceUri 와도 같지 않으며, 캐시 안에 있는 것.
 * - 선택기 사본: includeSources 일 때만, 캐시 안에 있는 것(갤러리 원본/content:// 는 isDeletableCachePath 가 거른다).
 */
export function selectFilesToDelete(items: readonly BatchItem[], opts: CleanupOptions): string[] {
  const sources = new Set(items.map((it) => it.sourceUri));
  const out = new Set<string>();
  for (const it of items) {
    if ((it.status === 'hit' || it.status === 'missed') && it.resultUri) {
      if (!sources.has(it.resultUri) && isDeletableCachePath(it.resultUri, opts.cacheDirUri)) {
        out.add(it.resultUri);
      }
    }
    if (opts.includeSources && isDeletableCachePath(it.sourceUri, opts.cacheDirUri)) {
      out.add(it.sourceUri);
    }
  }
  return [...out];
}
