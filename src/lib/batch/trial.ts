// 리워드 체험권 (docs/data.md 5절, scope A7). 세션 메모리만: 디스크에 쓰지 않는다. 순수 로직.
// 0 또는 1. 보상 확정 이벤트에서만 부여하고, '처리 시작' 순간 원자적으로 소모하며, 프리미엄이 되면 0으로 지운다.

export type TrialListener = (credits: number) => void;

export interface TrialStore {
  getCredits(): number;
  subscribe(listener: TrialListener): () => void;
  /** 0 -> 1. 이미 1이면 1로 유지(보상 이벤트가 중복으로 와도 누적되지 않는다). */
  grant(): void;
  /** 1 -> 0 이면 true, 이미 0이면 false. 같은 탭이 두 번 와도 한 번만 true (JS 단일 스레드에서 읽고-쓰기가 한 동기 구간). */
  consume(): boolean;
  /** 프리미엄이 되면 호출한다. */
  clear(): void;
}

export function createTrialStore(): TrialStore {
  let credits = 0;
  const listeners = new Set<TrialListener>();

  function set(next: number): void {
    if (next === credits) return;
    credits = next;
    for (const l of [...listeners]) {
      try {
        l(credits);
      } catch {
        // 구독자 오류 격리
      }
    }
  }

  return {
    getCredits: () => credits,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    grant() {
      set(1);
    },
    consume() {
      if (credits < 1) return false;
      set(0);
      return true;
    },
    clear() {
      set(0);
    },
  };
}
