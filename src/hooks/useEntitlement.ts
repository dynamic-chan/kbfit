// 엔타이틀먼트 상태 구독 훅. 컨트롤러가 상태가 바뀔 때만 새 객체를 주므로 스냅샷이 안정적이다.
import { useSyncExternalStore } from 'react';
import type { EntitlementState } from '../lib/billing/entitlement.ts';
import { getEntitlementController } from '../lib/billing/entitlementStore';

function subscribe(onStoreChange: () => void): () => void {
  return getEntitlementController().subscribe(() => onStoreChange());
}

function getSnapshot(): EntitlementState {
  return getEntitlementController().getState();
}

export function useEntitlement(): EntitlementState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
