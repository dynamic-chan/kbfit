// 전체 저장 실행기 (docs/screens.md 2-5, 확정 D1). 순수 로직: 실제 저장(갤러리)은 주입한다.
// 한 장의 실패가 나머지를 막지 않는다. 저장 대상은 호출자가 saveCandidates 로 골라 넘긴다(hit 만).
import type { BatchItem } from './types.ts';

export type SaveDeps = {
  /** 갤러리에 한 장 저장. 던지면 그 장만 실패로 센다. */
  save: (uri: string) => Promise<void>;
  onResult: (id: string, ok: boolean) => void;
  isCancelled?: () => boolean;
};

export type SaveRunResult = { saved: number; failed: number };

export async function runSave(items: readonly BatchItem[], deps: SaveDeps): Promise<SaveRunResult> {
  let saved = 0;
  let failed = 0;
  for (const it of items) {
    if (deps.isCancelled?.()) break;
    let ok = false;
    try {
      if (it.resultUri) {
        await deps.save(it.resultUri);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (ok) saved += 1;
    else failed += 1;
    deps.onResult(it.id, ok);
  }
  return { saved, failed };
}
