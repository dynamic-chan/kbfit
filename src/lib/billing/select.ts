// 결제 구현 선택 (docs/data.md 3-6 다중 방어 중 1, 3층). 순수 함수: 환경 값은 인자로 받는다.
// - 기본값은 항상 Play 구현. 가짜는 "명시적으로 'fake'를 요청"했고 "개발 빌드(isDev)"일 때만 만든다.
// - isDev가 false면 던지지 않고, 오류 로그도 남기지 않고 조용히 Play 구현으로 대체한다.
// 가짜 모듈을 정적으로 import 하지 않고 팩토리(`createFake`)로 받는다: 릴리스 번들에서 가짜 모듈을
// 빼려면 호출 쪽이 `__DEV__` 가드 안에서만 require 해야 한다(번들러가 제거하는지는 미확인).
import type { BillingService } from './types.ts';

export type SelectBillingOptions = {
  /** 빌드 설정에서 온 구현 요청 값(예: EXPO_PUBLIC_ 변수). 없거나 'fake'가 아니면 Play. */
  requested: string | undefined;
  /** 개발 빌드 여부(`__DEV__`). 릴리스는 false. */
  isDev: boolean;
  createPlay: () => BillingService;
  /** isDev && requested==='fake' 일 때만 호출된다. */
  createFake?: () => BillingService;
};

export function selectBilling(opts: SelectBillingOptions): BillingService {
  if (opts.isDev && opts.requested === 'fake' && opts.createFake) {
    return opts.createFake();
  }
  return opts.createPlay();
}
