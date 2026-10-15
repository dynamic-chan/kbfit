// 동의(UMP) 상태 구독 훅. 컨트롤러가 값이 바뀔 때만 새 객체를 주므로 스냅샷이 안정적이다.
// 앱은 동의 상태를 복사해 저장하지 않는다: SDK 판정을 메모리에서 읽기만 한다.
import { useSyncExternalStore } from 'react';
import { getConsentController } from '../lib/ads/native';
import type { ConsentState } from '../lib/ads/consent.ts';

function subscribe(onStoreChange: () => void): () => void {
  return getConsentController().subscribe(() => onStoreChange());
}

function getSnapshot(): ConsentState {
  return getConsentController().getState();
}

export function useConsentState(): ConsentState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
