// 일괄 압축 실행기 (docs/data.md 6-3). 순수 로직: 압축/파일 이동/삭제는 주입한다(UI와 네이티브에 의존하지 않는다).
// - 순차 1장씩. 한 장의 예외는 그 항목만 failed 로 만들고 다음 장을 계속한다.
// - 압축 함수가 장마다 비트맵을 해제하고 끝나므로, 여기서는 한 장이 끝난 뒤에만 다음 장을 시작해 동시에 한 장만 메모리에 둔다.
// - 취소(나가기 확인)되면 진행 중이던 장이 끝나는 대로 그 결과를 버리고 멈춘다. 이후 onItem 을 호출하지 않는다.
import type { BatchItem, ErrorCode } from './types.ts';
import type { ItemOutcome } from './session.ts';

/** compress.ts 의 CompressResult 중 실행기가 쓰는 부분 */
export type CompressOutput = {
  uri: string;
  bytes: number;
  width: number;
  height: number;
  hit: boolean;
  unchanged: boolean;
};

export type RunnerDeps = {
  compress: (sourceUri: string, sourceWidth: number, targetKB: number) => Promise<CompressOutput>;
  /**
   * 결과 파일을 세션 폴더(kbfit-batch/<세션>/)로 옮기고 새 URI 를 돌려준다.
   * 던지면 원래 URI 를 그대로 쓴다(여전히 앱 캐시 안이라 정리 대상이다). unchanged 결과에는 부르지 않는다.
   */
  adopt: (resultUri: string, itemId: string) => string;
  /** 취소로 버려야 하는 결과 파일 삭제(실패는 호출자가 삼킨다). unchanged 결과에는 부르지 않는다. */
  discard: (resultUri: string) => void;
  isCancelled: () => boolean;
  onStart: (id: string) => void;
  onFinish: (id: string, outcome: ItemOutcome) => void;
  /** 장 사이에 UI 가 그릴 틈을 준다(선택). */
  yieldToUi?: () => Promise<void>;
};

/** 예외를 내부 분류로 바꾼다. 사용자 문구는 `batchRowFail` 하나이므로 분류는 진단용이다. */
export function classifyError(e: unknown): ErrorCode {
  const text = (e instanceof Error ? `${e.name} ${e.message}` : String(e)).toLowerCase();
  if (/out ?of ?memory|oom|memory/.test(text)) return 'memory';
  if (/decode|decod|corrupt|unsupported|invalid image|bitmap/.test(text)) return 'decode';
  if (/no space|enospc|permission|denied|write|read|file|io ?error|not found|exist/.test(text)) return 'io';
  return 'unknown';
}

export type RunSummary = {
  /** 처리를 마친(성공/실패 포함) 장수 */
  processed: number;
  cancelled: boolean;
};

export async function runBatch(
  items: readonly BatchItem[],
  targetKB: number,
  deps: RunnerDeps,
): Promise<RunSummary> {
  let processed = 0;
  for (const item of items) {
    if (deps.isCancelled()) return { processed, cancelled: true };
    deps.onStart(item.id);

    let outcome: ItemOutcome;
    let produced: string | null = null; // 이번 장이 새로 만든 결과 파일(unchanged 는 원본이라 null)
    try {
      const r = await deps.compress(item.sourceUri, item.width, targetKB);
      if (r.unchanged) {
        outcome = { status: 'unchanged', resultBytes: r.bytes };
      } else {
        produced = r.uri;
        if (deps.isCancelled()) {
          // 결과 폐기: 나가기를 확인한 뒤에 끝난 장이다.
          safely(() => deps.discard(r.uri));
          return { processed, cancelled: true };
        }
        let uri = r.uri;
        try {
          uri = deps.adopt(r.uri, item.id);
        } catch {
          // 이동 실패: 원래 위치(앱 캐시)에 둔다
        }
        produced = uri;
        outcome = {
          status: r.hit ? 'hit' : 'missed',
          resultUri: uri,
          resultBytes: r.bytes,
          resultWidth: r.width,
          resultHeight: r.height,
        };
      }
    } catch (e) {
      if (produced) safely(() => deps.discard(produced as string));
      outcome = { status: 'failed', errorCode: classifyError(e) };
    }

    if (deps.isCancelled()) {
      // unchanged/failed 로 끝났어도 취소됐으면 더 이상 화면을 갱신하지 않는다.
      if (produced) safely(() => deps.discard(produced as string));
      return { processed, cancelled: true };
    }
    processed += 1;
    deps.onFinish(item.id, outcome);
    if (deps.yieldToUi) await deps.yieldToUi();
  }
  return { processed, cancelled: false };
}

function safely(fn: () => void): void {
  try {
    fn();
  } catch {
    // 정리 실패는 무시한다(앱 흐름을 막지 않는다)
  }
}
