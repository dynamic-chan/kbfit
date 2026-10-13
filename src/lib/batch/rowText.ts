// 일괄 처리 목록 행의 용량 표시 문자열. 순수 함수.
// 1KB = 1000B (compress.ts 의 BYTES_PER_KB 와 같은 정책. compress.ts 는 네이티브 모듈을 불러와 여기서 가져오지 않는다).
const BYTES_PER_KB = 1000;

export function formatKb(bytes: number): string {
  return `${(bytes / BYTES_PER_KB).toFixed(1)} KB`;
}

/** 원본 크기가 유효하지 않으면(선택기가 fileSize 를 안 줌 -> 0) 원본 크기를 알 수 없다. */
export function isKnownSize(bytes: number | null | undefined): bytes is number {
  return typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0;
}

/** "원본 → 결과". 원본 크기를 모르면 "0.0 KB →" 로 오해시키지 않도록 결과 크기만 돌려준다. */
export function formatSizeChange(originalBytes: number | null | undefined, resultBytes: number | null | undefined): string {
  const result = formatKb(resultBytes ?? 0);
  return isKnownSize(originalBytes) ? `${formatKb(originalBytes)} → ${result}` : result;
}
