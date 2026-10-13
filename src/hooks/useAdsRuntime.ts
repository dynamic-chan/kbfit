// 광고 런타임 상태(동의로 광고 요청 가능한가, SDK 초기화가 끝났는가) 구독 훅.
import { useSyncExternalStore } from 'react';
import { getAdsRuntime } from '../lib/ads/native';
import type { AdsRuntimeState } from '../lib/ads/runtime.ts';

function subscribe(onStoreChange: () => void): () => void {
  return getAdsRuntime().subscribe(() => onStoreChange());
}

function getSnapshot(): AdsRuntimeState {
  return getAdsRuntime().getState();
}

export function useAdsRuntime(): AdsRuntimeState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
