// 개발/테스트 전용 가짜 결제 (docs/data.md 3-6). 릴리스에서 쓰이면 안 된다: 선택은 select.ts의 가드를 거친다.
// 고유 표식 문자열은 릴리스 번들에 이 모듈이 남았는지 grep 으로 확인하기 위한 것이다(release-checker).
import type { KeyValueStore } from '../storage/keyValueStore.ts';
import type {
  BillingService,
  OwnedResult,
  ProductResult,
  PurchaseResult,
  RestoreResult,
} from './types.ts';

export const FAKE_BILLING_MARKER = 'KBFIT_FAKE_BILLING';
export const FAKE_BILLING_KEY = 'kbfit.dev.fakeBilling.v1';

export const FAKE_SCENARIOS = [
  'success',
  'cancel',
  'pending',
  'fail',
  'billingUnavailable',
  'priceError',
  'refunded',
] as const;
export type FakeScenario = (typeof FAKE_SCENARIOS)[number];

export type FakeBillingState = {
  scenario: FakeScenario;
  /** 가짜 "Play 진실"의 보유 여부. 프리미엄 캐시와 별개 키라서 "캐시만 지우고 복원"을 흉내 낼 수 있다. */
  owned: boolean;
  /** 실제 가격처럼 보이지 않는 표시 */
  price: string;
  /** 조회 연산의 인위적 지연(0~5000ms). 시작 직후 loading/basis=none 동작 검증용 */
  queryDelayMs: number;
};

export const DEFAULT_FAKE_STATE: FakeBillingState = {
  scenario: 'success',
  owned: false,
  price: 'TEST $2.99',
  queryDelayMs: 0,
};

export const MAX_QUERY_DELAY_MS = 5000;
const MAX_PRICE_LENGTH = 40;

function isScenario(v: unknown): v is FakeScenario {
  return typeof v === 'string' && (FAKE_SCENARIOS as readonly string[]).includes(v);
}

function isPrice(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= MAX_PRICE_LENGTH;
}

function isDelay(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_QUERY_DELAY_MS;
}

/**
 * 외부 값(저장소/환경 변수)을 안전한 가짜 상태로 정규화한다. 모르는/잘못된 필드는 fallback 값을 쓴다.
 * 순수 함수이며 throw 하지 않는다.
 */
export function normalizeFakeState(
  input: unknown,
  fallback: FakeBillingState = DEFAULT_FAKE_STATE,
): FakeBillingState {
  const r: Record<string, unknown> =
    typeof input === 'object' && input !== null && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  return {
    scenario: isScenario(r.scenario) ? r.scenario : fallback.scenario,
    owned: typeof r.owned === 'boolean' ? r.owned : fallback.owned,
    price: isPrice(r.price) ? r.price : fallback.price,
    queryDelayMs: isDelay(r.queryDelayMs) ? r.queryDelayMs : fallback.queryDelayMs,
  };
}

/**
 * 빌드 환경 값(JSON 문자열, 예: `{"scenario":"refunded","owned":true}`)에서 유효한 필드만 골라 초기 설정으로 돌려준다.
 * 없거나 잘못된 필드는 빠진다(기본값으로 덮어쓰지 않는다). 순수 함수이며 throw 하지 않는다.
 */
export function parseFakeInitial(raw: string | undefined): Partial<FakeBillingState> {
  if (typeof raw !== 'string' || raw === '') return {};
  try {
    const r: unknown = JSON.parse(raw);
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return {};
    const rec = r as Record<string, unknown>;
    const out: Partial<FakeBillingState> = {};
    if (isScenario(rec.scenario)) out.scenario = rec.scenario;
    if (typeof rec.owned === 'boolean') out.owned = rec.owned;
    if (isPrice(rec.price)) out.price = rec.price;
    if (isDelay(rec.queryDelayMs)) out.queryDelayMs = rec.queryDelayMs;
    return out;
  } catch {
    return {};
  }
}

/** 저장된 값 중 유효한 필드만 돌려준다(없거나 잘못된 필드는 빠진다). throw 하지 않는다. */
export async function loadFakeState(store: KeyValueStore): Promise<Partial<FakeBillingState>> {
  try {
    const raw = await store.get(FAKE_BILLING_KEY);
    if (raw === null) return {};
    const r: unknown = JSON.parse(raw);
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return {};
    const rec = r as Record<string, unknown>;
    const out: Partial<FakeBillingState> = {};
    if (isScenario(rec.scenario)) out.scenario = rec.scenario;
    if (typeof rec.owned === 'boolean') out.owned = rec.owned;
    if (isPrice(rec.price)) out.price = rec.price;
    if (isDelay(rec.queryDelayMs)) out.queryDelayMs = rec.queryDelayMs;
    return out;
  } catch {
    return {};
  }
}

export type FakeBillingOptions = {
  store: KeyValueStore;
  /** 초기 설정(빌드 환경 값 등). 저장된 값보다 우선하되 `owned`는 저장된 값이 우선한다. */
  initial?: Partial<FakeBillingState>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type FakeBilling = BillingService & {
  readonly source: 'fake';
  getState(): Promise<FakeBillingState>;
  setScenario(scenario: FakeScenario): Promise<void>;
  /** 테스트/개발용: 보유 여부를 직접 바꾼다 */
  setOwned(owned: boolean): Promise<void>;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createFakeBilling(opts: FakeBillingOptions): FakeBilling {
  const { store } = opts;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? defaultSleep;

  let loaded: Promise<FakeBillingState> | null = null;
  let current: FakeBillingState = DEFAULT_FAKE_STATE;

  function ensureLoaded(): Promise<FakeBillingState> {
    if (!loaded) {
      loaded = (async () => {
        const stored = await loadFakeState(store);
        // 우선순위: initial(빌드 환경 값) > 저장값 > 기본값. 단 owned 는 저장값이 우선(앱 재시작 후에도 "보유"가 이어지게).
        const merged = { ...DEFAULT_FAKE_STATE, ...stored, ...(opts.initial ?? {}) };
        current = normalizeFakeState({ ...merged, owned: stored.owned ?? merged.owned });
        return current;
      })();
    }
    return loaded;
  }

  async function persist(): Promise<void> {
    try {
      await store.set(FAKE_BILLING_KEY, JSON.stringify(current));
    } catch {
      // dev 전용 저장 실패는 무시
    }
  }

  async function queryDelay(): Promise<void> {
    if (current.queryDelayMs > 0) await sleep(current.queryDelayMs);
  }

  return {
    source: 'fake',

    async getState() {
      return ensureLoaded();
    },

    async setScenario(scenario) {
      await ensureLoaded();
      current = { ...current, scenario };
      await persist();
    },

    async setOwned(owned) {
      await ensureLoaded();
      current = { ...current, owned };
      await persist();
    },

    async getProduct(): Promise<ProductResult> {
      await ensureLoaded();
      await queryDelay();
      switch (current.scenario) {
        case 'billingUnavailable':
          return { state: 'unavailable', localizedPrice: null };
        case 'priceError':
          return { state: 'error', localizedPrice: null };
        default:
          return { state: 'ok', localizedPrice: current.price };
      }
    },

    async purchase(): Promise<PurchaseResult> {
      await ensureLoaded();
      switch (current.scenario) {
        case 'cancel':
          return 'cancelled';
        case 'pending':
          return 'pending';
        case 'fail':
          return 'error';
        case 'billingUnavailable':
          return 'unavailable';
        default: {
          // success, priceError, refunded: 결제는 성공한다(refunded는 보유 조회가 계속 notOwned)
          if (current.owned) return 'alreadyOwned';
          current = { ...current, owned: true };
          await persist();
          return 'success';
        }
      }
    },

    async queryOwned(): Promise<OwnedResult> {
      await ensureLoaded();
      await queryDelay();
      const checkedAt = now();
      switch (current.scenario) {
        case 'billingUnavailable':
          return { result: 'error', checkedAt };
        case 'refunded':
          return { result: 'notOwned', checkedAt };
        default:
          return { result: current.owned ? 'owned' : 'notOwned', checkedAt };
      }
    },

    async restore(): Promise<RestoreResult> {
      await ensureLoaded();
      await queryDelay();
      switch (current.scenario) {
        case 'billingUnavailable':
          return 'error';
        case 'refunded':
          return 'none';
        default:
          return current.owned ? 'restored' : 'none';
      }
    },
  };
}
