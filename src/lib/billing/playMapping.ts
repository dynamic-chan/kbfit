// expo-iap(Google Play) 응답 -> BillingService 결과로 옮기는 순수 매핑 (docs/billing-research.md 7절).
// 라이브러리/네이티브에 의존하지 않는다. 입력은 모두 `unknown`(외부 값)으로 보고 좁게 검증한다.
//
// 안전 규칙 (이것이 깨지면 프리미엄이 풀린다):
// - `notOwned` 는 "정상 배열 + 모든 항목의 구조/상태가 해석됨 + 일치 상품 없음"일 때만 나온다.
//   throw, 알 수 없는 상태, 알 수 없는 응답 형태는 전부 `error`(또는 사용 불가)이며 절대 `notOwned` 가 아니다.
// - 에러 코드로 "이건 미보유일 것"이라고 추측하는 분기는 없다.
// - 승인(acknowledge)이 필요한 구매를 골라내기만 한다. 소비(consume)와 관련된 값은 이 파일에 없다.
import type { OwnedResult, ProductResult, RestoreResult } from './types.ts';

/** 포트(expo-iap) 로드 실패를 나타내는 우리 쪽 에러 코드. */
export const PORT_UNAVAILABLE_CODE = 'kbfit-port-unavailable';
/** 포트 호출이 시간 안에 끝나지 않았다. 사용 불가가 아니라 일시적인 오류로 본다. */
export const TIMEOUT_CODE = 'kbfit-timeout';
/** initConnection 이 true 를 돌려주지 않았다. 라이브러리의 `init-connection` 과 같은 취급(사용 불가). */
export const INIT_FAILED_CODE = 'init-connection';

/** 우리 쪽에서 코드를 붙여 던지는 에러. */
export class PlayBillingError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'PlayBillingError';
    this.code = code;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

// ---------------------------------------------------------------------------
// 던져진 값(에러) 분류
// ---------------------------------------------------------------------------

/** 던져진 값에서 에러 코드를 뽑는다. `E_` 접두와 밑줄/대소문자 차이만 정규화한다. 없거나 문자열이 아니면 null. */
export function errorCodeOf(err: unknown): string | null {
  try {
    const raw = typeof err === 'string' ? err : isRecord(err) && typeof err.code === 'string' ? err.code : null;
    if (raw === null) return null;
    const code = raw.trim().toLowerCase().replace(/_/g, '-').replace(/^e-/, '');
    return code === '' ? null : code;
  } catch {
    return null;
  }
}

function messageOf(err: unknown): string {
  try {
    if (typeof err === 'string') return err;
    if (isRecord(err) && typeof err.message === 'string') return err.message;
  } catch {
    // 접근자가 던지는 객체 방어
  }
  return '';
}

/** 결제를 쓸 수 없는 상태(기기/설정/미등록 상품/네이티브 모듈 없음)를 뜻하는 코드. 재시도해도 소용없다. */
const UNAVAILABLE_CODES: ReadonlySet<string> = new Set([
  'billing-unavailable',
  'iap-not-available',
  'feature-not-supported',
  'init-connection',
  'sku-not-found',
  'item-unavailable',
  PORT_UNAVAILABLE_CODE,
]);

const CANCELLED_CODES: ReadonlySet<string> = new Set(['user-cancelled', 'user-canceled']);
const PENDING_CODES: ReadonlySet<string> = new Set(['pending', 'deferred-payment']);
const ALREADY_OWNED_CODES: ReadonlySet<string> = new Set(['already-owned']);

/** 연결이 끊겼다는 뜻의 코드. 다음 호출에서 다시 연결해 보게 한다. */
const RECONNECT_CODES: ReadonlySet<string> = new Set([
  'not-prepared',
  'service-disconnected',
  'connection-closed',
  TIMEOUT_CODE,
]);

export function isUnavailableError(err: unknown): boolean {
  const code = errorCodeOf(err);
  if (code !== null && UNAVAILABLE_CODES.has(code)) return true;
  // Expo Go 등 네이티브 모듈이 없는 환경: 코드 없이 메시지로만 온다. 사용 불가로 올리는 것은 안전한 쪽이다.
  return /cannot find native module/i.test(messageOf(err));
}

export function shouldReconnectAfter(err: unknown): boolean {
  const code = errorCodeOf(err);
  return code !== null && RECONNECT_CODES.has(code);
}

export type PurchaseErrorClass = 'cancelled' | 'pending' | 'alreadyOwned' | 'unavailable' | 'error';

/** requestPurchase 가 reject 됐을 때의 분류. 모르는 것은 전부 `error`. */
export function classifyPurchaseError(err: unknown): PurchaseErrorClass {
  const code = errorCodeOf(err);
  if (code !== null) {
    if (CANCELLED_CODES.has(code)) return 'cancelled';
    if (PENDING_CODES.has(code)) return 'pending';
    if (ALREADY_OWNED_CODES.has(code)) return 'alreadyOwned';
  }
  if (isUnavailableError(err)) return 'unavailable';
  return 'error';
}

// ---------------------------------------------------------------------------
// 구매 목록(getAvailablePurchases / requestPurchase 결과) 해석
// ---------------------------------------------------------------------------

export type PlayPurchaseState = 'pending' | 'purchased' | 'unknown';

export type ParsedPurchase = {
  /** `productId` 와 `ids` 를 합친 목록 */
  productIds: string[];
  state: PlayPurchaseState;
  /** `isAcknowledgedAndroid === true` 일 때만 true. 없거나 이상하면 false(승인을 다시 시도해도 해롭지 않다). */
  acknowledged: boolean;
  /** 라이브러리가 준 원본 객체. finishTransaction 에 그대로 넘긴다. */
  raw: unknown;
};

const PURCHASE_STATES: ReadonlySet<string> = new Set(['pending', 'purchased', 'unknown']);

/**
 * 구매 목록을 검증한다. 배열이 아니거나 **어느 한 항목이라도** 구조/상태를 해석할 수 없으면 null
 * ("모든 항목이 해석됨"이 notOwned 의 전제이므로 일부만 믿지 않는다). throw 하지 않는다.
 */
export function parsePurchases(raw: unknown): ParsedPurchase[] | null {
  try {
    if (!Array.isArray(raw)) return null;
    const out: ParsedPurchase[] = [];
    for (const item of raw) {
      if (!isRecord(item)) return null;
      const productId = item.productId;
      if (typeof productId !== 'string' || productId === '') return null;
      const productIds = [productId];
      const ids = item.ids;
      if (ids !== undefined && ids !== null) {
        if (!Array.isArray(ids)) return null;
        for (const id of ids) {
          if (typeof id !== 'string') return null;
          productIds.push(id);
        }
      }
      const state = item.purchaseState;
      if (typeof state !== 'string' || !PURCHASE_STATES.has(state)) return null;
      out.push({
        productIds,
        state: state as PlayPurchaseState,
        acknowledged: item.isAcknowledgedAndroid === true,
        raw: item,
      });
    }
    return out;
  } catch {
    return null;
  }
}

function forProduct(purchases: ParsedPurchase[], productId: string): ParsedPurchase[] {
  return purchases.filter((p) => p.productIds.includes(productId));
}

// ---------------------------------------------------------------------------
// 보유 조회 / 복원
// ---------------------------------------------------------------------------

export type OwnedMapping = {
  result: OwnedResult['result'];
  /** result 가 owned 일 때, 승인이 아직 안 된 일치 구매. 승인 결과는 result 에 영향을 주지 않는다. */
  toAcknowledge: ParsedPurchase[];
};

const ERROR_MAPPING: OwnedMapping = { result: 'error', toAcknowledge: [] };

/**
 * getAvailablePurchases 의 (파싱된) 결과를 보유 상태로 옮긴다. `null`(파싱 실패)은 error.
 * 우선순위: 일치하는 purchased -> owned, 일치하는 pending -> pending, 일치하는 unknown 뿐 -> error,
 * 일치 항목 없음 -> notOwned (정상 배열일 때만 도달하는 유일한 경로).
 */
export function mapOwned(purchases: ParsedPurchase[] | null, productId: string): OwnedMapping {
  if (purchases === null) return ERROR_MAPPING;
  const mine = forProduct(purchases, productId);
  const purchased = mine.filter((p) => p.state === 'purchased');
  if (purchased.length > 0) {
    return { result: 'owned', toAcknowledge: purchased.filter((p) => !p.acknowledged) };
  }
  if (mine.some((p) => p.state === 'pending')) return { result: 'pending', toAcknowledge: [] };
  if (mine.length > 0) return ERROR_MAPPING; // 일치하지만 상태 불명(unknown)
  return { result: 'notOwned', toAcknowledge: [] };
}

/** 복원은 보유 조회와 같은 데이터에서 파생한다. 보류는 프리미엄을 주지 않으므로 `none`. */
export function mapRestore(result: OwnedResult['result']): RestoreResult {
  switch (result) {
    case 'owned':
      return 'restored';
    case 'notOwned':
    case 'pending':
      return 'none';
    default:
      return 'error';
  }
}

// ---------------------------------------------------------------------------
// 구매 결과 (requestPurchase 가 resolve 한 경우)
// ---------------------------------------------------------------------------

export type PurchaseDecision =
  /** 일치하는 purchased 구매. 승인이 안 된 것(`toAcknowledge`)을 승인에 성공해야 success 가 된다. */
  | { kind: 'purchased'; toAcknowledge: ParsedPurchase[] }
  | { kind: 'pending' }
  /** 빈 배열, 일치 항목 없음, unknown 상태, 형태 이상: 의미 불명이므로 부여하지 않는다. */
  | { kind: 'error' };

export function decidePurchase(raw: unknown, productId: string): PurchaseDecision {
  const parsed = parsePurchases(raw);
  if (parsed === null) return { kind: 'error' };
  const mine = forProduct(parsed, productId);
  const purchased = mine.filter((p) => p.state === 'purchased');
  if (purchased.length > 0) {
    return { kind: 'purchased', toAcknowledge: purchased.filter((p) => !p.acknowledged) };
  }
  if (mine.some((p) => p.state === 'pending')) return { kind: 'pending' };
  return { kind: 'error' };
}

// ---------------------------------------------------------------------------
// 상품 조회 (가격 문자열)
// ---------------------------------------------------------------------------

const MAX_PRICE_LENGTH = 64;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const PRODUCT_ERROR: ProductResult = { state: 'error', localizedPrice: null };
const PRODUCT_UNAVAILABLE: ProductResult = { state: 'unavailable', localizedPrice: null };

/**
 * fetchProducts 결과를 가격 상태로 옮긴다. 가격은 Play 가 준 문자열을 그대로 쓴다(숫자 가격을 만들지 않는다).
 * - 배열이 아니거나 항목 구조 이상: error
 * - 일치 항목 없음, displayPrice 가 빔, productStatusAndroid 가 ok 가 아님(not-found 자리표시 객체 등): unavailable
 */
export function mapProduct(raw: unknown, productId: string): ProductResult {
  try {
    if (!Array.isArray(raw)) return PRODUCT_ERROR;
    let match: Record<string, unknown> | null = null;
    for (const item of raw) {
      if (!isRecord(item)) return PRODUCT_ERROR;
      if (match === null && item.id === productId) match = item;
    }
    if (match === null) return PRODUCT_UNAVAILABLE;

    const status = match.productStatusAndroid;
    if (status !== undefined && status !== null) {
      if (typeof status !== 'string') return PRODUCT_ERROR;
      if (status !== 'ok') return PRODUCT_UNAVAILABLE; // not-found / no-offers-available / unknown / 모르는 값
    }

    const price = match.displayPrice;
    if (typeof price !== 'string') return PRODUCT_ERROR;
    if (price.trim() === '') return PRODUCT_UNAVAILABLE; // 미등록 자리표시 객체는 빈 문자열이다
    // 화면에 그대로 쓰는 외부 문자열: 비정상적으로 길거나 제어 문자가 있으면 쓰지 않는다.
    if (price.length > MAX_PRICE_LENGTH || CONTROL_CHARS.test(price)) return PRODUCT_ERROR;
    return { state: 'ok', localizedPrice: price };
  } catch {
    return PRODUCT_ERROR;
  }
}
