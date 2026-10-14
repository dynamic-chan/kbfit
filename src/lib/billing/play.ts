// Google Play 결제 어댑터 (docs/billing-research.md 7절, expo-iap 6.0.2). BillingService 의 실제 구현.
// 라이브러리 호출은 playPort(지연 로드), 응답 해석은 playMapping(순수)에 있고 이 파일은 그 둘을 이어 붙인다.
//
// 안전 원칙:
// - `notOwned`/`none` 은 "연결 성공 + 정상 배열 + 일치 상품 없음"일 때만. throw/타임아웃/연결 실패/포트 로드 실패/
//   알 수 없는 응답은 `error`(구매·가격은 사용 불가일 수 있음)이며 절대 `notOwned` 가 아니다(그러면 프리미엄이 풀린다).
// - 구매는 승인(finishTransaction, 소비 아님)에 성공한 뒤에만 `success`. 승인이 실패하면 짧은 지연 뒤 1회 재시도하고,
//   그래도 거부되면 `error` 로 돌려준다.
//   이미 결제는 된 상태이므로 다음 queryOwned(앱 시작/포그라운드/복원)가 미승인 구매를 찾아 승인을 다시 시도한다.
//   (승인은 3일 안에 하지 않으면 Play 가 자동 환불한다.)
// - 보유 조회/복원에서의 승인은 best-effort 이고 응답을 기다리지 않는다(뒤에서 수행). 승인 결과가 owned/restored 판정을 바꾸지 않는다.
// - 같은 토큰의 승인은 하나로 합치고(진행 중이면 같은 promise), 승인에 성공한 토큰은 다시 승인하지 않는다.
import {
  PlayBillingError,
  INIT_FAILED_CODE,
  TIMEOUT_CODE,
  PORT_UNAVAILABLE_CODE,
  classifyPurchaseError,
  decidePurchase,
  isUnavailableError,
  mapOwned,
  mapProduct,
  mapRestore,
  parsePurchases,
  shouldReconnectAfter,
  type OwnedMapping,
  type ParsedPurchase,
} from './playMapping.ts';
import { loadExpoIapPort, type PlayPort } from './playPort.ts';
import { isValidPlayProductId } from './productId.ts';
import type {
  BillingService,
  OwnedResult,
  ProductResult,
  PurchaseResult,
  RestoreResult,
} from './types.ts';

/** 연결/조회/승인 호출의 제한 시간. 구매 화면(사용자 조작)에는 적용하지 않는다. */
export const DEFAULT_PLAY_TIMEOUT_MS = 20_000;

export type PlayBillingOptions = {
  /** 포트를 만든다. 던지면 "사용 불가"로 취급한다. 기본: expo-iap 지연 로드. 테스트에서 가짜 포트를 주입한다. */
  loadPort?: () => PlayPort;
  now?: () => number;
  timeoutMs?: number;
  /** purchase 의 승인이 실패했을 때 재시도 전 지연(ms). 기본 1000. */
  ackRetryDelayMs?: number;
};

/** purchase 승인 재시도 전 지연. */
export const DEFAULT_ACK_RETRY_DELAY_MS = 1_000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new PlayBillingError(TIMEOUT_CODE, 'Play call timed out')), ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export function createPlayBilling(options: PlayBillingOptions = {}): BillingService {
  const now = options.now ?? Date.now;
  const loadPort = options.loadPort ?? loadExpoIapPort;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PLAY_TIMEOUT_MS;
  const ackRetryDelayMs = options.ackRetryDelayMs ?? DEFAULT_ACK_RETRY_DELAY_MS;

  let port: PlayPort | null = null;
  let connecting: Promise<PlayPort> | null = null;

  /** 성공한 포트만 기억한다(로드 실패는 다음 호출에서 다시 시도). 로드 실패는 어떤 형태든 "사용 불가". */
  function getPort(): PlayPort {
    if (port) return port;
    try {
      port = loadPort();
    } catch (e) {
      if (isUnavailableError(e)) throw e;
      throw new PlayBillingError(PORT_UNAVAILABLE_CODE, 'Play billing port could not be loaded');
    }
    return port;
  }

  /** 첫 호출 때 한 번만 연결한다. 실패하면 기억을 버려 다음 호출에서 다시 시도한다. */
  function connect(): Promise<PlayPort> {
    if (!connecting) {
      const attempt = (async (): Promise<PlayPort> => {
        const p = getPort();
        const ok = await withTimeout(Promise.resolve(p.initConnection()), timeoutMs);
        if (ok !== true) throw new PlayBillingError(INIT_FAILED_CODE, 'initConnection did not succeed');
        return p;
      })();
      connecting = attempt;
      attempt.catch(() => {
        if (connecting === attempt) connecting = null;
      });
    }
    return connecting;
  }

  /** 연결이 끊긴 듯한 오류 뒤에는 다음 호출에서 다시 연결해 본다(라이브러리는 이미 연결돼 있으면 즉시 true). */
  function noteFailure(e: unknown): void {
    if (shouldReconnectAfter(e)) connecting = null;
  }

  /** 승인에 성공한 토큰(같은 구매를 다시 승인하지 않는다)과 진행 중인 승인(같은 토큰은 하나로 합친다). */
  const acknowledgedTokens = new Set<string>();
  const inFlight = new Map<string, Promise<boolean>>();

  /** 구매 식별자. Play 의 purchaseToken, 없으면 상품 ID 조합(같은 구매는 같은 키가 된다). */
  function tokenOf(purchase: ParsedPurchase): string {
    const raw = purchase.raw;
    const token = typeof raw === 'object' && raw !== null ? (raw as { purchaseToken?: unknown }).purchaseToken : undefined;
    return typeof token === 'string' && token !== '' ? `t:${token}` : `p:${purchase.productIds.join(',')}`;
  }

  async function doAcknowledge(purchase: ParsedPurchase): Promise<boolean> {
    try {
      const p = getPort();
      await withTimeout(Promise.resolve(p.finishTransaction(purchase.raw)), timeoutMs);
      return true;
    } catch (e) {
      noteFailure(e);
      return false;
    }
  }

  /**
   * 승인(소비 아님). resolve 하면 true, 거부/예외/시간 초과는 false(throw 하지 않는다).
   * 이미 승인에 성공한 토큰은 호출 없이 true, 같은 토큰의 승인이 진행 중이면 그 결과를 함께 기다린다
   * (이미 승인된 구매를 또 승인하면 Play 가 오류를 줄 수 있다). 실패한 토큰은 기억하지 않아 다시 시도할 수 있다.
   */
  function acknowledge(purchase: ParsedPurchase): Promise<boolean> {
    const key = tokenOf(purchase);
    if (acknowledgedTokens.has(key)) return Promise.resolve(true);
    const running = inFlight.get(key);
    if (running) return running;
    const attempt = doAcknowledge(purchase).then((ok) => {
      if (ok) acknowledgedTokens.add(key);
      inFlight.delete(key);
      return ok;
    });
    inFlight.set(key, attempt);
    return attempt;
  }

  const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  /** purchase 용: 실패하면 짧은 지연 뒤 1회 더 시도한다. */
  async function acknowledgeWithRetry(purchase: ParsedPurchase): Promise<boolean> {
    if (await acknowledge(purchase)) return true;
    await delay(ackRetryDelayMs);
    return acknowledge(purchase);
  }

  /** 보유 조회의 공통 경로. throw 하지 않는다. 어떤 실패도 `error`. */
  async function readOwned(productId: string): Promise<OwnedMapping> {
    if (!isValidPlayProductId(productId)) return { result: 'error', toAcknowledge: [] };
    try {
      const p = await connect();
      const raw = await withTimeout(Promise.resolve(p.getAvailablePurchases()), timeoutMs);
      return mapOwned(parsePurchases(raw), productId);
    } catch (e) {
      noteFailure(e);
      return { result: 'error', toAcknowledge: [] };
    }
  }

  /**
   * owned 판정을 먼저 돌려주고, 미승인 구매의 승인은 응답을 기다리지 않고 뒤에서 시도한다
   * (승인이 멈춰도 owned 응답이 늦어지지 않는다. 실패는 삼키며 다음 조회가 다시 시도한다).
   */
  async function readOwnedAndSettle(productId: string): Promise<OwnedResult['result']> {
    const mapping = await readOwned(productId);
    if (mapping.result === 'owned') {
      for (const purchase of mapping.toAcknowledge) void acknowledge(purchase);
    }
    return mapping.result;
  }

  return {
    source: 'play',

    async getProduct(productId: string): Promise<ProductResult> {
      if (!isValidPlayProductId(productId)) return { state: 'unavailable', localizedPrice: null };
      try {
        const p = await connect();
        const raw = await withTimeout(Promise.resolve(p.fetchProducts([productId])), timeoutMs);
        return mapProduct(raw, productId);
      } catch (e) {
        noteFailure(e);
        return { state: isUnavailableError(e) ? 'unavailable' : 'error', localizedPrice: null };
      }
    },

    async purchase(productId: string): Promise<PurchaseResult> {
      if (!isValidPlayProductId(productId)) return 'unavailable';

      let p: PlayPort;
      try {
        p = await connect();
      } catch (e) {
        noteFailure(e);
        return isUnavailableError(e) ? 'unavailable' : 'error';
      }

      let raw: unknown;
      try {
        // 사용자가 Play 결제 창에서 조작하는 동안 기다리므로 제한 시간을 두지 않는다.
        raw = await p.requestPurchase(productId);
      } catch (e) {
        noteFailure(e);
        switch (classifyPurchaseError(e)) {
          case 'cancelled':
            return 'cancelled';
          case 'pending':
            return 'pending';
          case 'unavailable':
            return 'unavailable';
          case 'alreadyOwned': {
            // 라이브러리 오류 코드만 믿지 않고 보유 조회로 확인한 뒤에만 alreadyOwned(컨트롤러가 곧바로 프리미엄을 준다).
            const owned = await readOwnedAndSettle(productId);
            if (owned === 'owned') return 'alreadyOwned';
            if (owned === 'pending') return 'pending';
            return 'error';
          }
          default:
            return 'error';
        }
      }

      const decision = decidePurchase(raw, productId);
      if (decision.kind === 'pending') return 'pending';
      if (decision.kind === 'error') return 'error';
      // 승인에 성공한 뒤에만 success. 실패하면 짧은 지연 뒤 1회 더 시도하고, 그래도 안 되면 error
      // (토큰이 미승인으로 남아 다음 queryOwned 가 재시도).
      for (const purchase of decision.toAcknowledge) {
        if (!(await acknowledgeWithRetry(purchase))) return 'error';
      }
      return 'success';
    },

    async queryOwned(productId: string): Promise<OwnedResult> {
      const result = await readOwnedAndSettle(productId);
      return { result, checkedAt: now() };
    },

    async restore(productId: string): Promise<RestoreResult> {
      return mapRestore(await readOwnedAndSettle(productId));
    },
  };
}
