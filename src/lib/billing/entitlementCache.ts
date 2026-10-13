// 프리미엄 캐시 레코드의 검증/읽기/쓰기/삭제 (docs/data.md 3-1). 저장소는 인터페이스로 주입한다.
import type { KeyValueStore } from '../storage/keyValueStore.ts';
import type { BillingSource } from './types.ts';

export const ENTITLEMENT_KEY = 'kbfit.entitlement.v1';
const SCHEMA_VERSION = 1;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type EntitlementRecord = {
  v: 1;
  premium: true;
  /** 마지막으로 Play가 보유로 성공 응답한 시각(epoch ms) */
  lastVerifiedAt: number;
  source: BillingSource;
};

export type ParseOutcome =
  | { kind: 'valid'; record: EntitlementRecord }
  /** 모르는 버전: 레코드 없음으로 취급하되 지우지 않는다(새 쓰기가 덮어쓴다). */
  | { kind: 'unknownVersion' }
  /** 손상/타입 오류/검증 실패/source 불일치: 호출자가 삭제한다. */
  | { kind: 'invalid' };

/**
 * 순수 검증. `expectedSource`는 지금 쓰는 결제 구현의 source이다.
 * 레코드 source가 이와 다르면 무효다(가짜 구현이 만든 레코드가 실제 결제 구현에 섞이는 것을 막는 방어선).
 */
export function parseEntitlementRecord(
  raw: string,
  opts: { now: number; expectedSource: BillingSource },
): ParseOutcome {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { kind: 'invalid' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { kind: 'invalid' };
  }
  const r = value as Record<string, unknown>;

  if (typeof r.v !== 'number' || !Number.isInteger(r.v)) return { kind: 'invalid' };
  if (r.v !== SCHEMA_VERSION) return { kind: 'unknownVersion' };

  if (r.premium !== true) return { kind: 'invalid' };
  const at = r.lastVerifiedAt;
  if (typeof at !== 'number' || !Number.isInteger(at) || at <= 0) return { kind: 'invalid' };
  if (at > opts.now + ONE_DAY_MS) return { kind: 'invalid' }; // 미래 값(시계 조작)
  if (r.source !== 'play' && r.source !== 'fake') return { kind: 'invalid' };
  if (r.source !== opts.expectedSource) return { kind: 'invalid' };

  return {
    kind: 'valid',
    record: { v: 1, premium: true, lastVerifiedAt: at, source: r.source },
  };
}

export type CacheReadResult =
  | { kind: 'premium'; record: EntitlementRecord }
  | { kind: 'none' };

/**
 * 캐시를 읽는다. 어떤 경우에도 throw 하지 않는다(앱이 죽거나 오류를 띄우면 안 됨).
 * 손상/source 불일치면 레코드를 삭제하고 무료(`none`)로 돌려준다. 읽기 자체가 실패해도 `none`.
 */
export async function readEntitlementCache(
  store: KeyValueStore,
  opts: { now: number; expectedSource: BillingSource },
): Promise<CacheReadResult> {
  let raw: string | null;
  try {
    raw = await store.get(ENTITLEMENT_KEY);
  } catch {
    return { kind: 'none' };
  }
  if (raw === null) return { kind: 'none' };

  const parsed = parseEntitlementRecord(raw, opts);
  if (parsed.kind === 'valid') return { kind: 'premium', record: parsed.record };
  if (parsed.kind === 'invalid') await clearEntitlementCache(store);
  return { kind: 'none' };
}

/** 저장 실패는 false. 호출자는 실패해도 사용자에게 프리미엄을 준다(다음 확인 때 다시 쓴다). */
export async function writeEntitlementCache(
  store: KeyValueStore,
  record: EntitlementRecord,
): Promise<boolean> {
  try {
    await store.set(ENTITLEMENT_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export async function clearEntitlementCache(store: KeyValueStore): Promise<boolean> {
  try {
    await store.remove(ENTITLEMENT_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Play 확인이 보유일 때 lastVerifiedAt 쓰기를 24시간에 한 번 이하로 제한한다(data.md 7-1). */
export const REWRITE_INTERVAL_MS = ONE_DAY_MS;
