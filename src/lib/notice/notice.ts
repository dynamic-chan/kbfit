// 홈/설정의 알림 줄(notice slot) 규칙 (docs/screens.md 2-1 9번, 2-2, 5-2). 순수 로직: React/네이티브에 의존하지 않는다.
// - 알림은 premiumUnlocked(승격) / premiumRevoked(해제) 두 가지뿐이다. 한 번에 하나만 있고 새 알림이 이전 것을 대체한다.
// - 사용자가 닫을 때까지 남고 자동으로 사라지지 않는다. 앱 프로세스 안에서만 기억한다(저장 없음).
// - 구매 권유 버튼은 없다. 원인(환불/계정 변경)을 단정하지 않는다(문구는 i18n 키).
import type { EntitlementEvent } from '../billing/entitlement.ts';

/** 알림 종류. i18n 키와 같은 이름이다. */
export type NoticeKind = 'premiumUnlocked' | 'premiumRevoked';

/** 엔타이틀먼트 이벤트를 알림으로 바꾼다. 이벤트가 없으면(최초 판정, 같은 상태) 알림도 없다. */
export function noticeForEvent(event: EntitlementEvent | null): NoticeKind | null {
  if (event === 'unlocked') return 'premiumUnlocked';
  if (event === 'revoked') return 'premiumRevoked';
  return null;
}

/**
 * 화면이 실제로 그리는 알림을 정한다.
 * - 대기 중인 알림이 없으면 아무것도 그리지 않는다(닫으면 같은 사건으로 다시 뜨지 않는다).
 * - 이미 줄이 보이는 중이면 새 알림으로 그 자리에서 바꾼다(새로 끼워 넣는 것이 아니라 레이아웃이 밀리지 않는다).
 * - 줄이 없는 상태에서 새로 끼워 넣는 것은 blocked(키보드가 열려 있거나 압축 중)가 끝난 뒤로 미룬다.
 */
export function resolveShownNotice(
  shown: NoticeKind | null,
  pending: NoticeKind | null,
  blocked: boolean,
): NoticeKind | null {
  if (pending === null) return null;
  if (shown !== null) return pending;
  return blocked ? null : pending;
}

export type NoticeListener = (current: NoticeKind | null) => void;

export interface NoticeStore {
  /** 대기 중인(아직 닫지 않은) 알림 */
  get(): NoticeKind | null;
  subscribe(listener: NoticeListener): () => void;
  /** 알림을 올린다. 이전 알림은 대체된다. */
  publish(kind: NoticeKind): void;
  /** 알림을 닫는다. kind 를 주면 지금 알림이 그 종류일 때만 닫는다(오래된 사건의 닫기가 새 알림을 지우지 않게). */
  dismiss(kind?: NoticeKind): void;
  /**
   * work 가 끝날 때까지 그 종류의 알림을 올리지 않는다(결과를 화면이 직접 보여주는 사용자 조작, 예: 설정의 구매 복원).
   * work 의 결과/오류를 그대로 돌려주고, 끝나면(오류여도) 억제를 푼다.
   * 억제 중 발생한 알림은 버리지 않고 모아 둔다: 끝났을 때 handled(result)가 true(작업 결과가 그 사건을 직접 보여줌)이면 버리고,
   * 아니면(handled 가 없거나 false, 작업이 오류) 아직 현재 상태와 맞을 때 올린다.
   */
  suppress<T>(kind: NoticeKind, work: () => Promise<T>, opts?: { handled?: (result: T) => boolean }): Promise<T>;
  /** 엔타이틀먼트 이벤트를 구독해 알림으로 바꾼다. 되돌리는 함수는 구독 해제. */
  attach(source: { subscribe(listener: (state: unknown, event: EntitlementEvent | null) => void): () => void }): () => void;
}

const OPPOSITE: Record<NoticeKind, NoticeKind> = {
  premiumUnlocked: 'premiumRevoked',
  premiumRevoked: 'premiumUnlocked',
};

export function createNoticeStore(): NoticeStore {
  let current: NoticeKind | null = null;
  const listeners = new Set<NoticeListener>();
  const suppressed = new Map<NoticeKind, number>();
  /** 억제 중 발생해 아직 올리지 않은 알림 */
  const deferred = new Set<NoticeKind>();

  function set(next: NoticeKind | null): void {
    if (next === current) return;
    current = next;
    for (const l of [...listeners]) {
      try {
        l(current);
      } catch {
        // 한 구독자의 오류가 다른 구독자를 막지 않는다
      }
    }
  }

  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish: (kind) => set(kind),
    dismiss(kind) {
      if (kind === undefined || kind === current) set(null);
    },
    attach(source) {
      return source.subscribe((_state, event) => {
        const kind = noticeForEvent(event);
        if (!kind) return;
        // 알림은 현재 상태와 맞아야 한다: 상태가 바뀌었으니 반대 종류의 표시/대기 알림은 폐기한다.
        const opposite = OPPOSITE[kind];
        deferred.delete(opposite);
        if (current === opposite) set(null);
        if (suppressed.has(kind)) deferred.add(kind);
        else set(kind);
      });
    },
    async suppress(kind, work, opts) {
      suppressed.set(kind, (suppressed.get(kind) ?? 0) + 1);
      let handled = false;
      try {
        const result = await work();
        handled = opts?.handled?.(result) === true;
        return result;
      } finally {
        const n = (suppressed.get(kind) ?? 1) - 1;
        if (n <= 0) {
          suppressed.delete(kind);
          if (deferred.delete(kind) && !handled) set(kind);
        } else {
          suppressed.set(kind, n);
        }
      }
    },
  };
}
