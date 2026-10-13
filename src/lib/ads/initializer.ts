// 광고 SDK 초기화 컨트롤러. 순수 로직: 실제 초기화 함수(mobileAds().initialize)는 주입한다.
// 한 세션에 한 번만 초기화하고, 허용되지 않은 동안에는 절대 호출하지 않는다.

export type InitState = 'idle' | 'initializing' | 'ready' | 'failed';

export type InitListener = (state: InitState) => void;

export interface AdsInitializer {
  getState(): InitState;
  subscribe(listener: InitListener): () => void;
  /**
   * allowed 가 true 이고 아직 시작 전(idle)이거나 이전 시도가 실패(failed)했으면 초기화를 시작한다.
   * initializing/ready 에서는 아무 일도 하지 않는다. allowed 가 false 면 아무 일도 하지 않는다(진행 중인 것을 취소하지도 않는다).
   */
  evaluate(allowed: boolean): void;
}

export function createAdsInitializer(opts: { initialize: () => Promise<unknown> }): AdsInitializer {
  let state: InitState = 'idle';
  const listeners = new Set<InitListener>();

  function setState(next: InitState): void {
    if (next === state) return;
    state = next;
    for (const l of [...listeners]) {
      try {
        l(state);
      } catch {
        // 구독자 오류 격리
      }
    }
  }

  async function start(): Promise<void> {
    setState('initializing');
    try {
      await opts.initialize();
      setState('ready');
    } catch {
      setState('failed');
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    evaluate(allowed) {
      if (!allowed) return;
      if (state === 'idle' || state === 'failed') void start();
    },
  };
}
