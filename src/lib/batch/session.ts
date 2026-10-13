// 일괄 처리 세션 상태 전이 (docs/data.md 6-1 ~ 6-3). 순수 리듀서: React/네이티브에 의존하지 않는다.
// phase 는 select -> configure -> processing -> summary 로 단방향이다. `batchAgain` 은 새 세션을 만든다.
import { MAX_BATCH, type BatchItem, type BatchPhase, type ErrorCode, type UsedEntitlement } from './types.ts';

export type BatchSession = {
  phase: BatchPhase;
  /** 처리가 시작된 뒤에만 값이 있다(처리 시작 후 변경 불가) */
  targetKB: number | null;
  items: BatchItem[];
  usedEntitlement: UsedEntitlement | null;
  /** 직전 추가에서 20장 상한 때문에 뒤를 잘랐다면, 실제로 추가한 장수(`batchLimit` 안내). 다음 조작에서 지워진다. */
  limitNotice: number | null;
};

export function createSession(): BatchSession {
  return { phase: 'select', targetKB: null, items: [], usedEntitlement: null, limitNotice: null };
}

export type ItemOutcome =
  | { status: 'hit' | 'missed'; resultUri: string; resultBytes: number; resultWidth: number; resultHeight: number }
  | { status: 'unchanged'; resultBytes: number }
  | { status: 'failed'; errorCode: ErrorCode };

export type SessionAction =
  | { type: 'reset' }
  | { type: 'add'; items: BatchItem[]; limited: boolean }
  | { type: 'remove'; id: string }
  | { type: 'start'; targetKB: number; used: UsedEntitlement }
  | { type: 'itemStarted'; id: string }
  | { type: 'itemFinished'; id: string; outcome: ItemOutcome }
  | { type: 'processed' }
  | { type: 'saveStarted'; ids: string[] }
  | { type: 'saveResult'; id: string; ok: boolean };

function patchItem(items: BatchItem[], id: string, patch: (item: BatchItem) => BatchItem): BatchItem[] {
  return items.map((it) => (it.id === id ? patch(it) : it));
}

export function reduceSession(state: BatchSession, action: SessionAction): BatchSession {
  switch (action.type) {
    case 'reset':
      return createSession();
    case 'add': {
      if (state.phase !== 'select' && state.phase !== 'configure') return state;
      // 방어: 호출자가 상한을 지키지 않아도 20장을 넘지 않는다.
      const room = Math.max(0, MAX_BATCH - state.items.length);
      const accepted = action.items.slice(0, room);
      const items = [...state.items, ...accepted];
      const limited = action.limited || accepted.length < action.items.length;
      return {
        ...state,
        items,
        phase: items.length > 0 ? 'configure' : 'select',
        limitNotice: limited ? accepted.length : null,
      };
    }
    case 'remove': {
      if (state.phase !== 'configure') return state;
      const items = state.items.filter((it) => it.id !== action.id);
      return { ...state, items, phase: items.length > 0 ? 'configure' : 'select', limitNotice: null };
    }
    case 'start': {
      // 재진입 방지: configure 가 아니면(이미 처리 중 등) 무시한다. 장수 0 도 시작하지 않는다.
      if (state.phase !== 'configure' || state.items.length === 0) return state;
      return {
        ...state,
        phase: 'processing',
        targetKB: action.targetKB,
        usedEntitlement: action.used,
        limitNotice: null,
        items: state.items.map((it) => ({ ...it, status: 'queued' as const })),
      };
    }
    case 'itemStarted': {
      if (state.phase !== 'processing') return state;
      return { ...state, items: patchItem(state.items, action.id, (it) => ({ ...it, status: 'processing' })) };
    }
    case 'itemFinished': {
      if (state.phase !== 'processing') return state;
      const { outcome } = action;
      return {
        ...state,
        items: patchItem(state.items, action.id, (it) => {
          if (outcome.status === 'failed') {
            return { ...it, status: 'failed', errorCode: outcome.errorCode, saveStatus: 'notApplicable' };
          }
          if (outcome.status === 'unchanged') {
            // 결과 URI 는 원본 URI 다(결과 파일이 따로 없다). 저장 대상도 아니다(원본을 갤러리에 중복 저장하지 않는다).
            return {
              ...it,
              status: 'unchanged',
              resultUri: it.sourceUri,
              resultBytes: outcome.resultBytes,
              resultWidth: it.width,
              resultHeight: it.height,
              saveStatus: 'notApplicable',
            };
          }
          return {
            ...it,
            status: outcome.status,
            resultUri: outcome.resultUri,
            resultBytes: outcome.resultBytes,
            resultWidth: outcome.resultWidth,
            resultHeight: outcome.resultHeight,
            // 확정 D1: 목표에 맞춘 장(hit)만 저장 대상. 미달(missed)은 저장하지 않는다.
            saveStatus: outcome.status === 'hit' ? 'pending' : 'notApplicable',
          };
        }),
      };
    }
    case 'processed': {
      if (state.phase !== 'processing') return state;
      return { ...state, phase: 'summary' };
    }
    case 'saveStarted': {
      if (state.phase !== 'summary') return state;
      const ids = new Set(action.ids);
      return {
        ...state,
        items: state.items.map((it) =>
          ids.has(it.id) && (it.saveStatus === 'pending' || it.saveStatus === 'failed')
            ? { ...it, saveStatus: 'saving' as const }
            : it,
        ),
      };
    }
    case 'saveResult': {
      if (state.phase !== 'summary') return state;
      return {
        ...state,
        items: patchItem(state.items, action.id, (it) =>
          it.saveStatus === 'saving' ? { ...it, saveStatus: action.ok ? 'saved' : 'failed' } : it,
        ),
      };
    }
  }
}

export type Summary = {
  total: number;
  /** 목표 이하로 맞춘 장(저장 가능) */
  ok: number;
  /** 목표 미달 */
  miss: number;
  /** 이미 작음 */
  small: number;
  fail: number;
};

export function summarize(items: readonly BatchItem[]): Summary {
  const s: Summary = { total: items.length, ok: 0, miss: 0, small: 0, fail: 0 };
  for (const it of items) {
    if (it.status === 'hit') s.ok += 1;
    else if (it.status === 'missed') s.miss += 1;
    else if (it.status === 'unchanged') s.small += 1;
    else if (it.status === 'failed') s.fail += 1;
  }
  return s;
}

/** 이번 저장 시도의 대상: 목표에 맞춘 장 중 아직 저장하지 못한 것(대기 또는 이전에 실패). */
export function saveCandidates(items: readonly BatchItem[]): BatchItem[] {
  return items.filter((it) => it.status === 'hit' && (it.saveStatus === 'pending' || it.saveStatus === 'failed'));
}

export type SaveProgress = {
  /** 저장 대상(hit) 전체 */
  total: number;
  saved: number;
  failed: number;
  pending: number;
  saving: number;
};

export function saveProgress(items: readonly BatchItem[]): SaveProgress {
  const p: SaveProgress = { total: 0, saved: 0, failed: 0, pending: 0, saving: 0 };
  for (const it of items) {
    if (it.status !== 'hit') continue;
    p.total += 1;
    if (it.saveStatus === 'saved') p.saved += 1;
    else if (it.saveStatus === 'failed') p.failed += 1;
    else if (it.saveStatus === 'saving') p.saving += 1;
    else if (it.saveStatus === 'pending') p.pending += 1;
  }
  return p;
}

/**
 * 나가기(뒤로가기/완료)와 "더 압축하기"가 공유하는 폐기 확인 판정:
 * 처리 중이거나, 요약인데 저장하지 않은 목표 달성(hit) 결과가 남아 있으면 확인이 필요하다.
 */
export function needsLeaveConfirm(phase: BatchPhase, items: readonly BatchItem[]): boolean {
  if (phase === 'processing') return true;
  if (phase !== 'summary') return false;
  const p = saveProgress(items);
  return p.total > 0 && p.saved < p.total;
}

export type SaveState = 'idle' | 'saving' | 'done' | 'partial' | 'failed';

/** 저장 버튼/문구 상태. idle = 아직 저장을 시도하지 않음. */
export function deriveSaveState(items: readonly BatchItem[]): SaveState {
  const p = saveProgress(items);
  if (p.saving > 0) return 'saving';
  if (p.total === 0) return 'idle';
  if (p.saved === p.total) return 'done';
  if (p.failed > 0) return p.saved > 0 ? 'partial' : 'failed';
  return 'idle';
}
