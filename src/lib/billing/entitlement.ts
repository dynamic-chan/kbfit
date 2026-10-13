// 프리미엄 엔타이틀먼트 상태와 컨트롤러 (docs/data.md 3-2 ~ 3-4). 순수 로직: 결제와 저장소는 주입한다.
// React/네이티브에 의존하지 않는다. 화면은 getState/subscribe(useSyncExternalStore 등)로 읽는다.
import type { KeyValueStore } from '../storage/keyValueStore.ts';
import {
  REWRITE_INTERVAL_MS,
  clearEntitlementCache,
  readEntitlementCache,
  writeEntitlementCache,
  type EntitlementRecord,
} from './entitlementCache.ts';
import type { BillingService, OwnedResult, PurchaseResult, RestoreResult } from './types.ts';

export type EntitlementState =
  /** 캐시 읽기 전. 배너를 그리지 않고, 일괄 압축 진입은 판정이 끝날 때까지 기다린다. */
  | { status: 'loading' }
  /** cache: 캐시만 믿는 중(Play 확인 전/실패). play: 이번 세션에 Play가 보유로 응답. */
  | { status: 'premium'; basis: 'cache' | 'play' }
  /**
   * none: 캐시 없음 + Play 확인 아직 (배너를 그리지 않는다: 재설치한 프리미엄 사용자에게 깜빡임 방지).
   * play: Play가 미보유(또는 보류)로 성공 응답.
   * unverified: 캐시 없음 + Play 확인이 오류로 끝남(무료 취급, 이후 확인되면 승격).
   */
  | { status: 'free'; basis: 'none' | 'play' | 'unverified' };

export const INITIAL_ENTITLEMENT: EntitlementState = { status: 'loading' };

/** 상태 변화로 알릴 일: 무료->프리미엄 = unlocked, 프리미엄->무료 = revoked. loading에서의 최초 판정은 알림이 아니다. */
export type EntitlementEvent = 'unlocked' | 'revoked';

export function isPremium(s: EntitlementState): boolean {
  return s.status === 'premium';
}

/** 엔타이틀먼트 쪽 배너 조건(동의/광고 로드 조건은 별도). loading과 free/none에서는 그리지 않는다. */
export function canShowBanner(s: EntitlementState): boolean {
  return s.status === 'free' && s.basis !== 'none';
}

export function deriveEvent(prev: EntitlementState, next: EntitlementState): EntitlementEvent | null {
  if (prev.status === 'free' && next.status === 'premium') return 'unlocked';
  if (prev.status === 'premium' && next.status === 'free') return 'revoked';
  return null;
}

function sameState(a: EntitlementState, b: EntitlementState): boolean {
  if (a.status !== b.status) return false;
  const ab = 'basis' in a ? a.basis : undefined;
  const bb = 'basis' in b ? b.basis : undefined;
  return ab === bb;
}

export type EntitlementListener = (state: EntitlementState, event: EntitlementEvent | null) => void;

export interface EntitlementController {
  getState(): EntitlementState;
  subscribe(listener: EntitlementListener): () => void;
  /** 캐시를 읽어 loading을 벗어난다(여러 번 불러도 한 번만 읽는다). throw 하지 않는다. */
  loadCache(): Promise<void>;
  /** Play에 보유 여부를 묻고 상태/캐시에 반영한다. 진행 중이면 같은 호출을 공유한다. throw 하지 않는다. */
  verify(): Promise<EntitlementState>;
  /** 포그라운드 복귀용: 마지막 Play 응답이 24시간 이상 지났거나 마지막 응답이 보류였을 때만 verify. */
  verifyIfStale(): Promise<EntitlementState>;
  /** loadCache -> verify. 앱 시작 때 한 번. */
  start(): Promise<EntitlementState>;
  /** 진행 중에 다시 부르면 같은 결과를 공유한다(중복 결제 방지). */
  purchase(): Promise<PurchaseResult>;
  /** 복원은 해제를 하지 않는다. 해제는 verify의 "성공 + 미보유"(재조회 후)뿐이다. */
  restore(): Promise<RestoreResult>;
}

export type EntitlementOptions = {
  billing: BillingService;
  store: KeyValueStore;
  productId: string;
  now?: () => number;
  /** 해제 전 재조회 대기에 쓴다 */
  sleep?: (ms: number) => Promise<void>;
  recheckDelayMs?: number;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createEntitlementController(opts: EntitlementOptions): EntitlementController {
  const { billing, store, productId } = opts;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? defaultSleep;
  const recheckDelayMs = opts.recheckDelayMs ?? 3000;

  let state: EntitlementState = INITIAL_ENTITLEMENT;
  let record: EntitlementRecord | null = null;
  const listeners = new Set<EntitlementListener>();

  let cachePromise: Promise<void> | null = null;
  let verifyPromise: Promise<EntitlementState> | null = null;
  let purchasePromise: Promise<PurchaseResult> | null = null;

  /** 구매/복원 성공 때마다 올린다. 그 전에 시작한 verify의 "미보유" 응답으로 해제하지 않기 위함. */
  let generation = 0;
  let lastAnswerAt: number | null = null;
  let lastAnswerWasPending = false;

  function setState(next: EntitlementState): void {
    if (sameState(state, next)) return;
    const prev = state;
    state = next;
    const event = deriveEvent(prev, next);
    for (const l of [...listeners]) {
      try {
        l(state, event);
      } catch {
        // 한 구독자의 오류가 다른 구독자/상태 전환을 막지 않는다
      }
    }
  }

  async function grantPremium(): Promise<void> {
    generation += 1;
    const at = now();
    const needsWrite =
      record === null ||
      record.source !== billing.source ||
      at - record.lastVerifiedAt >= REWRITE_INTERVAL_MS;
    if (needsWrite) {
      const next: EntitlementRecord = { v: 1, premium: true, lastVerifiedAt: at, source: billing.source };
      // 쓰기 순서: 캐시 저장 -> UI 반영. 저장에 실패해도 프리미엄은 준다(다음 확인 때 다시 쓴다).
      if (await writeEntitlementCache(store, next)) record = next;
    }
    setState({ status: 'premium', basis: 'play' });
  }

  async function revoke(): Promise<void> {
    record = null;
    await clearEntitlementCache(store);
    setState({ status: 'free', basis: 'play' });
  }

  async function safeQuery(): Promise<OwnedResult> {
    try {
      const r = await billing.queryOwned(productId);
      // 오류 응답은 "마지막 Play 응답"이 아니다: 시각/보류 여부를 갱신하지 않는다(다음 포그라운드 복귀에 다시 묻는다).
      if (r.result !== 'error') {
        lastAnswerAt = now();
        lastAnswerWasPending = r.result === 'pending';
      }
      return r;
    } catch {
      return { result: 'error', checkedAt: now() };
    }
  }

  function loadCache(): Promise<void> {
    if (!cachePromise) {
      cachePromise = (async () => {
        const read = await readEntitlementCache(store, { now: now(), expectedSource: billing.source });
        if (state.status !== 'loading') return; // 그 사이 다른 경로가 판정을 끝냈다
        if (read.kind === 'premium') {
          record = read.record;
          setState({ status: 'premium', basis: 'cache' });
        } else {
          setState({ status: 'free', basis: 'none' });
        }
      })();
    }
    return cachePromise;
  }

  async function runVerify(): Promise<EntitlementState> {
    await loadCache();
    const startGeneration = generation;
    const first = await safeQuery();

    switch (first.result) {
      case 'owned':
        await grantPremium();
        break;
      case 'pending':
        // 보류는 프리미엄이 아니다. 캐시를 믿는 중이면 건드리지 않는다.
        if (state.status !== 'premium') setState({ status: 'free', basis: 'play' });
        break;
      case 'error':
        // 확인 실패: 캐시 유지. 캐시도 없었으면 "확인 못 한 무료".
        if (state.status === 'free' && state.basis === 'none') {
          setState({ status: 'free', basis: 'unverified' });
        }
        break;
      case 'notOwned': {
        if (state.status !== 'premium') {
          setState({ status: 'free', basis: 'play' });
          break;
        }
        // 오탐 방지: 해제 전 1회 재조회. 둘 다 "성공 + 미보유"일 때만 해제한다.
        await sleep(recheckDelayMs);
        const second = await safeQuery();
        if (second.result === 'owned') {
          await grantPremium();
        } else if (second.result === 'notOwned') {
          // 재조회 사이에 구매/복원이 성공했다면 오래된 응답으로 해제하지 않는다.
          if (generation === startGeneration) await revoke();
        }
        // pending/error: 확인 실패로 보고 캐시 유지
        break;
      }
    }
    return state;
  }

  function verify(): Promise<EntitlementState> {
    if (!verifyPromise) {
      verifyPromise = runVerify().finally(() => {
        verifyPromise = null;
      });
    }
    return verifyPromise;
  }

  function verifyIfStale(): Promise<EntitlementState> {
    const stale =
      lastAnswerAt === null || lastAnswerWasPending || now() - lastAnswerAt >= REWRITE_INTERVAL_MS;
    return stale ? verify() : Promise.resolve(state);
  }

  async function start(): Promise<EntitlementState> {
    await loadCache();
    return verify();
  }

  function purchase(): Promise<PurchaseResult> {
    if (!purchasePromise) {
      purchasePromise = (async (): Promise<PurchaseResult> => {
        await loadCache();
        let result: PurchaseResult;
        try {
          result = await billing.purchase(productId);
        } catch {
          result = 'error';
        }
        // alreadyOwned는 복원 성공과 같게 처리한다(screens.md)
        if (result === 'success' || result === 'alreadyOwned') await grantPremium();
        // 구매 보류: 승인되면 앱이 닫혀 있는 동안 보유가 될 수 있으니 다음 포그라운드 복귀에 바로 재확인한다.
        if (result === 'pending') lastAnswerWasPending = true;
        return result;
      })().finally(() => {
        purchasePromise = null;
      });
    }
    return purchasePromise;
  }

  async function restore(): Promise<RestoreResult> {
    await loadCache();
    let result: RestoreResult;
    try {
      result = await billing.restore(productId);
    } catch {
      result = 'error';
    }
    if (result === 'restored') {
      await grantPremium();
    } else if (result === 'none' && state.status === 'free') {
      setState({ status: 'free', basis: 'play' }); // Play가 성공으로 미보유라고 답했다
    }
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
    loadCache,
    verify,
    verifyIfStale,
    start,
    purchase,
    restore,
  };
}
