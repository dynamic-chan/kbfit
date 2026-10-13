// 광고 라이브러리(react-native-google-mobile-ads) 지연 로더.
// 이 라이브러리는 네이티브 모듈이 없으면 import 시점에 던진다(TurboModuleRegistry.getEnforcing).
// Expo Go에는 이 네이티브 모듈이 없으므로, 정적 import 대신 첫 사용 때 한 번만 require 하고 실패하면 null 로 둔다.
// null 이면 광고 기능 전체가 꺼진 것처럼 동작한다(동의 불가 -> 광고 요청 없음 -> 배너 영역 없음). 앱의 나머지 기능은 영향 없음.
export type AdsSdk = typeof import('react-native-google-mobile-ads');

let cached: AdsSdk | null | undefined;

export function getAdsSdk(): AdsSdk | null {
  if (cached === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      cached = require('react-native-google-mobile-ads') as AdsSdk;
    } catch {
      cached = null;
    }
  }
  return cached;
}
