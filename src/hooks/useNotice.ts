// 알림 줄 훅 (docs/screens.md 2-1 9번). 대기 중인 알림을 읽고, 화면에 실제로 끼워 넣을 시점을 정한다.
import { useState, useSyncExternalStore } from 'react';
import { resolveShownNotice, type NoticeKind } from '../lib/notice/notice.ts';
import { getNoticeStore } from '../lib/notice/noticeStore';

function subscribe(onStoreChange: () => void): () => void {
  return getNoticeStore().subscribe(() => onStoreChange());
}

function getSnapshot(): NoticeKind | null {
  return getNoticeStore().get();
}

/**
 * 화면이 그릴 알림과 닫기 함수. blocked(키보드가 열려 있거나 압축 중)이면 새로 끼워 넣는 것을 미루고 끝난 뒤 표시한다.
 * 이미 보이는 줄은 blocked 가 돼도 유지한다(레이아웃이 밀리지 않으므로).
 */
export function useNoticeSlot(blocked: boolean): { notice: NoticeKind | null; dismiss: () => void } {
  const pending = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [shown, setShown] = useState<NoticeKind | null>(null);
  const next = resolveShownNotice(shown, pending, blocked);
  // 이펙트 대신 렌더 중 파생 상태 갱신(AdBanner 와 같은 방식)
  if (next !== shown) setShown(next);
  return { notice: next, dismiss: () => getNoticeStore().dismiss() };
}
