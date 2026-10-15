// 동의(UMP) 흐름 (docs/data.md 4-1, 4-2). 순수 로직: 네이티브 SDK는 ConsentPort 로 주입한다.
// 앱은 동의 상태를 복사해 저장하지 않는다. 매 실행마다 SDK에 물어 메모리에만 둔다(라이브러리 문서도 "상태를 영속하지 말라"고 안내).

export type ConsentInfo = {
  /** SDK(UMP)가 광고 요청을 허용하는가. 이 값이 true가 되기 전에는 광고 SDK 초기화/요청을 하지 않는다. */
  canRequestAds: boolean;
  /** 개인정보 선택 재설정이 필요하다고 SDK가 알렸는가(설정 화면의 행 노출 조건, 이번 단계에는 화면 없음) */
  privacyOptionsRequired: boolean;
};

export interface ConsentPort {
  /** 정보 갱신 -> 필요하면 양식 표시(양식이 닫히면 resolve). 실패하면 reject. */
  gather(): Promise<void>;
  /** SDK가 현재(이전 세션 포함) 알고 있는 동의 정보 */
  getInfo(): Promise<ConsentInfo>;
}

export type ConsentState = {
  /** idle: 시작 전. gathering: 정보 갱신/양식 진행 중. done: 끝남(오류로 끝나도 done, canRequestAds 는 SDK 값). */
  phase: 'idle' | 'gathering' | 'done';
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
};

export const INITIAL_CONSENT: ConsentState = {
  phase: 'idle',
  canRequestAds: false,
  privacyOptionsRequired: false,
};

export type ConsentListener = (state: ConsentState) => void;

export interface ConsentController {
  getState(): ConsentState;
  subscribe(listener: ConsentListener): () => void;
  /** 세션 동안 한 번만 실행한다(다시 불러도 같은 결과를 공유). throw 하지 않는다. */
  gather(): Promise<ConsentState>;
  /**
   * 개인정보 선택 양식을 닫은 뒤처럼 SDK 판정이 바뀌었을 수 있을 때, 전체 gather 를 다시 돌리지 않고 getInfo 만 다시 읽는다.
   * gather 가 끝난 뒤(done)에만 반영한다(idle/gathering 이면 건드리지 않는다). 동시에 불러도 한 번만 읽는다. throw 하지 않는다.
   * 조회 실패는 광고 요청 불가로 본다(동의 확인 없이 요청하지 않음). 개인정보 선택 필요 여부는 마지막 값을 유지한다.
   */
  refresh(): Promise<ConsentState>;
}

export function createConsentController(port: ConsentPort): ConsentController {
  let state: ConsentState = INITIAL_CONSENT;
  const listeners = new Set<ConsentListener>();
  let inFlight: Promise<ConsentState> | null = null;

  function setState(next: ConsentState): void {
    if (
      next.phase === state.phase &&
      next.canRequestAds === state.canRequestAds &&
      next.privacyOptionsRequired === state.privacyOptionsRequired
    ) {
      return;
    }
    state = next;
    for (const l of [...listeners]) {
      try {
        l(state);
      } catch {
        // 한 구독자의 오류가 다른 구독자를 막지 않는다
      }
    }
  }

  async function run(): Promise<ConsentState> {
    setState({ ...state, phase: 'gathering' });
    try {
      await port.gather();
    } catch {
      // 갱신/양식 오류(오프라인 등): 라이브러리 문서대로 중단하지 않고, SDK가 이전 세션 동의로 판단한 값을 쓴다.
    }
    let canRequestAds = false;
    let privacyOptionsRequired = false;
    try {
      const info = await port.getInfo();
      // 외부 값이므로 정확히 true 일 때만 true 로 본다
      canRequestAds = info.canRequestAds === true;
      privacyOptionsRequired = info.privacyOptionsRequired === true;
    } catch {
      // 조회 실패 = 광고 요청 불가로 본다(동의 확인 없이 광고를 요청하지 않는다)
    }
    setState({ phase: 'done', canRequestAds, privacyOptionsRequired });
    return state;
  }

  let refreshing: Promise<ConsentState> | null = null;

  async function runRefresh(): Promise<ConsentState> {
    if (state.phase !== 'done') return state;
    let canRequestAds = false;
    let privacyOptionsRequired = state.privacyOptionsRequired;
    try {
      const info = await port.getInfo();
      canRequestAds = info.canRequestAds === true;
      privacyOptionsRequired = info.privacyOptionsRequired === true;
    } catch {
      // 조회 실패 = 광고 요청 불가
    }
    setState({ phase: 'done', canRequestAds, privacyOptionsRequired });
    return state;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    gather() {
      // run()을 바로 부르면 안의 setState -> 구독자 -> gather() 재진입 때 inFlight 가 아직 비어 중복 실행된다. 한 틱 미룬다.
      if (!inFlight) inFlight = Promise.resolve().then(run);
      return inFlight;
    },
    refresh() {
      if (!refreshing) {
        refreshing = runRefresh().finally(() => {
          refreshing = null;
        });
      }
      return refreshing;
    },
  };
}
