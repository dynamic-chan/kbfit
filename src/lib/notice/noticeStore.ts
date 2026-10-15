// 알림 전역 스토어: 앱에 하나뿐인 NoticeStore 를 만들고 엔타이틀먼트 컨트롤러의 이벤트(unlocked/revoked)를 연결한다.
// 컨트롤러 로직은 건드리지 않고 구독만 한다. 홈(H)과 설정(S)이 같은 스토어를 읽으므로 알림 하나는 한 번만 뜬다
// (S에서 닫으면 H에서 다시 뜨지 않는다). 저장하지 않는다: 프로세스가 끝나면 사라진다.
import { getEntitlementController } from '../billing/entitlementStore';
import { createNoticeStore, type NoticeStore } from './notice.ts';

let store: NoticeStore | null = null;

export function getNoticeStore(): NoticeStore {
  if (!store) store = createNoticeStore();
  return store;
}

/** 앱 시작 때 한 번. 엔타이틀먼트 시작(startEntitlement)보다 먼저 구독해야 첫 확인의 승격도 놓치지 않는다. */
export function startNotices(): () => void {
  return getNoticeStore().attach(getEntitlementController());
}
