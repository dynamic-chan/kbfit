// 광고 런타임: 엔타이틀먼트 변화를 보고 동의 확인과 SDK 초기화를 지휘한다. 순수 로직(컨트롤러를 주입).
// 순서: 엔타이틀먼트 확정(무료) -> 동의 확인(필요하면 양식) -> canRequestAds -> SDK 초기화 -> 배너 요청.
// 프리미엄이면 동의 확인도 초기화도 하지 않는다. 엔타이틀먼트가 loading 이면 보류한다.
import type { EntitlementController } from '../billing/entitlement.ts';
import type { ConsentController } from './consent.ts';
import type { AdsInitializer } from './initializer.ts';
import { shouldGatherConsent, shouldInitializeAds } from './policy.ts';

export type AdsRuntimeState = {
  canRequestAds: boolean;
  /** 광고 SDK 초기화가 끝났는가(배너를 마운트해도 되는가) */
  initialized: boolean;
};

export const INITIAL_ADS_RUNTIME: AdsRuntimeState = { canRequestAds: false, initialized: false };

export type AdsRuntimeListener = (state: AdsRuntimeState) => void;

export interface AdsRuntime {
  getState(): AdsRuntimeState;
  subscribe(listener: AdsRuntimeListener): () => void;
  /** 구독을 시작하고 현재 상태를 한 번 평가한다. 되돌리는 함수는 구독 해제. 여러 번 불러도 한 번만 구독한다. */
  start(): () => void;
  /**
   * 명시적 재시도 트리거(앱 포그라운드 복귀). 초기화가 실패한 상태일 때만 의미가 있고,
   * 세션당 상한과 최소 간격을 지킨다. 초기화 상태 변화(failed)로는 스스로 재시도하지 않는다.
   */
  retry(): void;
}

/** 세션당 SDK 초기화 시도 상한(첫 시도 포함) */
export const MAX_INIT_ATTEMPTS = 3;
/** 초기화 재시도 최소 간격(ms) */
export const MIN_RETRY_INTERVAL_MS = 30_000;

export type AdsRuntimeDeps = {
  entitlement: Pick<EntitlementController, 'getState' | 'subscribe'>;
  consent: ConsentController;
  initializer: AdsInitializer;
  now?: () => number;
  maxInitAttempts?: number;
  minRetryIntervalMs?: number;
};

export function createAdsRuntime(deps: AdsRuntimeDeps): AdsRuntime {
  const { entitlement, consent, initializer } = deps;
  const now = deps.now ?? Date.now;
  const maxAttempts = deps.maxInitAttempts ?? MAX_INIT_ATTEMPTS;
  const minInterval = deps.minRetryIntervalMs ?? MIN_RETRY_INTERVAL_MS;
  let attempts = 0;
  let lastAttemptAt = 0;
  let state: AdsRuntimeState = INITIAL_ADS_RUNTIME;
  const listeners = new Set<AdsRuntimeListener>();
  let stop: (() => void) | null = null;

  function publish(): void {
    const next: AdsRuntimeState = {
      canRequestAds: consent.getState().canRequestAds,
      initialized: initializer.getState() === 'ready',
    };
    if (next.canRequestAds === state.canRequestAds && next.initialized === state.initialized) return;
    state = next; // 값이 바뀔 때만 새 객체(useSyncExternalStore 스냅샷 안정성)
    for (const l of [...listeners]) {
      try {
        l(state);
      } catch {
        // 구독자 오류 격리
      }
    }
  }

  function evaluate(): void {
    const e = entitlement.getState();
    if (shouldGatherConsent(e)) void consent.gather();
    if (shouldInitializeAds(e, consent.getState().canRequestAds)) {
      const init = initializer.getState();
      // idle: 첫 시도. failed: 상한과 최소 간격 안에서만 재시도(initializer 가 failed 에서 즉시 다시 시작하므로 여기서 막는다).
      const mayStart =
        init === 'idle' || (init === 'failed' && attempts < maxAttempts && now() - lastAttemptAt >= minInterval);
      if (mayStart) {
        attempts += 1;
        lastAttemptAt = now();
        initializer.evaluate(true);
      }
    }
    publish();
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      if (!stop) {
        const offs = [
          entitlement.subscribe(evaluate),
          consent.subscribe(evaluate),
          // 초기화 상태 변화는 화면 상태만 갱신한다. 여기서 evaluate 를 부르면 failed -> 재시도 -> failed 무한 루프가 된다.
          initializer.subscribe(publish),
        ];
        stop = () => {
          for (const off of offs) off();
          stop = null;
        };
        evaluate();
      }
      return () => stop?.();
    },
    retry() {
      if (stop) evaluate();
    },
  };
}
