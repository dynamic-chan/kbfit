// 일괄 처리 진입/실행 판정 (docs/screens.md 1절 이동 규칙, docs/data.md 3-2, 6-3). 순수 함수.
import { isPremium, type EntitlementState } from '../billing/entitlement.ts';
import type { TrialStore } from './trial.ts';
import type { UsedEntitlement } from './types.ts';

export type BatchEntry =
  /** 프리미엄 판정이 끝나지 않았다(캐시 읽기 전). 끝날 때까지 기다린 뒤 다시 판정한다(G를 먼저 띄우지 않는다). */
  | 'wait'
  /** 프리미엄이거나 체험권이 있다 -> B */
  | 'batch'
  /** 둘 다 없다 -> G */
  | 'gate';

export function decideBatchEntry(entitlement: EntitlementState, trialCredits: number): BatchEntry {
  if (entitlement.status === 'loading') return 'wait';
  if (isPremium(entitlement)) return 'batch';
  return trialCredits >= 1 ? 'batch' : 'gate';
}

export type RunAuthorization = { ok: true; used: UsedEntitlement } | { ok: false };

/**
 * `batchRun` 시점의 재확인. 프리미엄이면 그대로 통과(체험권은 건드리지 않는다).
 * 아니면 체험권을 원자적으로 소모하고, 소모에 성공했을 때만 통과한다. 실패하면 처리를 시작하지 않는다(G로).
 * 소모는 이 호출 안에서 한 번만 일어난다: 이후 처리가 중단/실패해도 돌려주지 않는다(확정 D4).
 */
export function authorizeRun(entitlement: EntitlementState, trial: Pick<TrialStore, 'consume'>): RunAuthorization {
  if (isPremium(entitlement)) return { ok: true, used: 'premium' };
  if (entitlement.status === 'loading') return { ok: false };
  return trial.consume() ? { ok: true, used: 'trial' } : { ok: false };
}
