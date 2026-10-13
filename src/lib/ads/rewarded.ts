// 리워드 광고 컨트롤러 (docs/screens.md 2-4 G, docs/data.md 4-2 `rewardedState`, 5절). 순수 로직: 네이티브 광고는 RewardedPort 로 주입한다.
// 규칙:
//  - 로드는 load() 가 불릴 때만(= 호출자가 동의/SDK 초기화를 확인한 뒤), 표시는 show() 가 불릴 때만(= 사용자가 체험 버튼을 누를 때).
//  - 체험권은 보상 획득 이벤트(onEarned)를 받았을 때만 onReward 로 부여한다. 로드 실패/중도 닫힘/표시 실패는 부여하지 않는다.
//  - 광고 인스턴스는 한 번 쓰면 버린다(닫히면 destroy). 다시 보려면 load() 를 다시 부른다.

export type RewardedPhase = 'idle' | 'loading' | 'ready' | 'failed' | 'showing';

export type RewardedOutcome =
  /** 보상이 확정됐다(onReward 가 이미 불렸다) */
  | 'granted'
  /** 보상 없이 닫혔다 */
  | 'closedEarly'
  /** 광고를 표시하지 못했다(준비 안 됨, 표시 오류) */
  | 'failed';

export type RewardedEvents = {
  onLoaded: () => void;
  /** 로드 오류 또는 표시 오류(컨트롤러가 현재 phase 로 구분한다) */
  onError: () => void;
  onEarned: () => void;
  onClosed: () => void;
};

export interface RewardedHandle {
  /** 로드된 광고를 표시한다. 표시할 수 없으면 reject. */
  show(): Promise<void>;
  /** 이벤트 구독 해제와 네이티브 해제. 여러 번 불러도 안전해야 한다. */
  destroy(): void;
}

export interface RewardedPort {
  /** 새 광고를 만들고 로드를 시작한다. 던지면 로드 실패로 본다. */
  create(events: RewardedEvents): RewardedHandle;
}

export type RewardedState = { phase: RewardedPhase };

export type RewardedListener = (state: RewardedState) => void;

export interface RewardedController {
  getState(): RewardedState;
  subscribe(listener: RewardedListener): () => void;
  /** idle/failed 일 때만 로드를 시작한다(이미 로딩/준비/재생 중이면 무시). */
  load(): void;
  /** ready 일 때만 표시한다. 닫힐 때(또는 실패할 때) 결과로 resolve. 준비가 안 됐으면 즉시 'failed'. */
  show(): Promise<RewardedOutcome>;
  /** 화면을 떠날 때. 재생 중이 아니면 광고를 해제한다(재생 중이면 닫힐 때까지 둔다). */
  dispose(): void;
}

export type RewardedDeps = {
  port: RewardedPort;
  /** 보상 확정 때 한 번 호출된다(체험권 +1). */
  onReward: () => void;
  /** 로드가 끝나지 않을 때 실패로 보는 시간 */
  loadTimeoutMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
};

export const REWARDED_LOAD_TIMEOUT_MS = 20_000;

export function createRewardedController(deps: RewardedDeps): RewardedController {
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const timeoutMs = deps.loadTimeoutMs ?? REWARDED_LOAD_TIMEOUT_MS;

  let state: RewardedState = { phase: 'idle' };
  const listeners = new Set<RewardedListener>();
  let handle: RewardedHandle | null = null;
  let loadTimer: unknown = null;
  let earned = false;
  let resolveShow: ((o: RewardedOutcome) => void) | null = null;
  let disposed = false;
  let current: object | null = null;

  function setPhase(phase: RewardedPhase): void {
    if (state.phase === phase) return;
    state = { phase };
    for (const l of [...listeners]) {
      try {
        l(state);
      } catch {
        // 구독자 오류 격리
      }
    }
  }

  function stopTimer(): void {
    if (loadTimer !== null) {
      clearTimer(loadTimer);
      loadTimer = null;
    }
  }

  function release(): void {
    const h = handle;
    handle = null;
    if (h) {
      try {
        h.destroy();
      } catch {
        // 해제 실패는 무시
      }
    }
  }

  function finishShow(outcome: RewardedOutcome, nextPhase: RewardedPhase): void {
    stopTimer();
    release();
    const r = resolveShow;
    resolveShow = null;
    earned = false;
    setPhase(nextPhase);
    r?.(outcome);
  }

  function load(): void {
    if (disposed) return;
    if (state.phase !== 'idle' && state.phase !== 'failed') return;
    setPhase('loading');
    let created: RewardedHandle;
    // 오래된 인스턴스의 늦은 이벤트를 무시하기 위한 토큰
    const token = {};
    current = token;
    const live = () => current === token && !disposed;
    try {
      created = deps.port.create({
        onLoaded: () => {
          if (!live() || state.phase !== 'loading') return;
          stopTimer();
          setPhase('ready');
        },
        onError: () => {
          if (!live()) return;
          if (state.phase === 'loading') {
            stopTimer();
            release();
            setPhase('failed');
          } else if (state.phase === 'showing') {
            // 표시 중 오류: 이미 보상을 받았다면 보상은 유효하다.
            finishShow(earned ? 'granted' : 'failed', earned ? 'idle' : 'failed');
          }
        },
        onEarned: () => {
          // 표시 중이고 이번 표시에서 처음 받은 보상만 인정한다(중복 이벤트로 두 번 부여하지 않는다).
          if (!live() || state.phase !== 'showing' || earned) return;
          earned = true;
          try {
            deps.onReward();
          } catch {
            // 보상 처리 오류가 광고 흐름을 깨지 않게 한다
          }
        },
        onClosed: () => {
          if (!live() || state.phase !== 'showing') return;
          finishShow(earned ? 'granted' : 'closedEarly', 'idle');
        },
      });
    } catch {
      current = null;
      setPhase('failed');
      return;
    }
    handle = created;
    loadTimer = setTimer(() => {
      loadTimer = null;
      if (state.phase === 'loading' && current === token) {
        release();
        current = null;
        setPhase('failed');
      }
    }, timeoutMs);
  }

  function show(): Promise<RewardedOutcome> {
    if (disposed || state.phase !== 'ready' || !handle) return Promise.resolve('failed');
    earned = false;
    setPhase('showing');
    const result = new Promise<RewardedOutcome>((resolve) => {
      resolveShow = resolve;
    });
    const h = handle;
    let p: Promise<void>;
    try {
      p = h.show();
    } catch {
      finishShow('failed', 'failed');
      return result;
    }
    p.catch(() => {
      // 표시 거부(이미 요청됨, 준비 안 됨 등). 광고가 열린 적이 없으니 닫힘 이벤트를 기다리지 않는다.
      if (state.phase === 'showing' && handle === h) finishShow(earned ? 'granted' : 'failed', earned ? 'idle' : 'failed');
    });
    return result;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load,
    show,
    dispose() {
      if (state.phase === 'showing') return; // 재생 중에는 닫힘 이벤트까지 둔다
      disposed = true;
      stopTimer();
      current = null;
      release();
      listeners.clear();
    },
  };
}
