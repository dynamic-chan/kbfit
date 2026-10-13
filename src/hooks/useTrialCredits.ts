import { useSyncExternalStore } from 'react';
import { getTrialStore } from '../lib/batch/trialStore';

/** 체험권 장수(0 또는 1) 구독 훅 */
export function useTrialCredits(): number {
  return useSyncExternalStore(
    (cb) => getTrialStore().subscribe(() => cb()),
    () => getTrialStore().getCredits(),
    () => getTrialStore().getCredits(),
  );
}
