# Play 데이터 보안(Data safety) 양식 선언 후보 체크리스트

- 작성일: 2026-10-14. **2026-10-19 갱신**: 결제 구현 상태(A12, B5), 앱 라우트 수(A4), 동의 재설정 화면(C5)을 현재 코드에 맞게 고쳤다. 이 문서는 양식에 무엇을 적을지 정하는 **후보 목록**이다. Play Console의 실제 양식 문구와 정의는 확인하지 않았다(미확인). 최종 제출은 사용자가 한다.
- 구분:
  - **A. 코드로 확인된 사실**: 이 저장소의 코드/설정/빌드 산출물에서 확인한 것.
  - **B. 확인 필요(미확인)**: 광고 SDK, 결제 SDK, Play 정책 문서를 봐야 하는 것. 추측하지 않았다.
  - **C. 사용자가 결정할 것**.
- 근거 문서: `docs/data.md` 10~11절, `docs/scope.md`, 릴리스 빌드 산출물의 병합 매니페스트(`D:\k\android\app\build\intermediates\packaged_manifests\release\processReleaseManifestForPackage\AndroidManifest.xml`; 결제 어댑터 추가 이전의 빌드로 보이며 현재 HEAD와 같지 않다. A9/A10의 권한 목록은 최종 빌드로 다시 확인해야 한다).

## A. 코드로 확인된 사실

| # | 사실 | 근거 |
|---|---|---|
| A1 | 앱 코드에 개발자 서버가 없고, 사진/파일을 보내는 네트워크 요청이 없다(`fetch`/XMLHttpRequest 없음). | `src` 검색 |
| A2 | 사진은 시스템 사진 선택기로 받아 기기 안에서 압축한다. 갤러리 저장과 공유는 사용자가 버튼을 눌렀을 때만 한다. | `src/app/index.tsx`, `src/app/batch.tsx` |
| A3 | 앱이 영구 저장하는 것은 프리미엄 보유 표시 1건(`v`, `premium`, `lastVerifiedAt`, `source`)뿐이다. 앱 전용 폴더에 파일로 저장한다. | `src/lib/billing/entitlementCache.ts`, `src/lib/storage/fileStore.ts` |
| A4 | 계정/로그인이 없다. 이름, 이메일, 전화번호, 주소를 받는 화면/코드가 없다. | `src/app/` 전체(`_layout`, `index`, `batch`, `batch-gate`, `premium`, `settings` 6개 파일) |
| A5 | 분석/행동 추적/크래시 수집 SDK가 `package.json`에 없다. | `package.json` |
| A6 | 광고 SDK는 `react-native-google-mobile-ads` ^17.2.0이다. 무료 사용자에게 배너와(사용자가 누른 경우) 보상형 광고를 표시한다. 전면광고 코드는 없다. | `package.json`, `src/components/AdBanner.tsx`, `src/app/batch-gate.tsx` |
| A7 | 프리미엄 상태이면 광고 SDK를 초기화하지 않도록 설계되어 있다. | `src/lib/ads/policy.ts`, `src/lib/ads/runtime.ts` |
| A8 | 앱이 광고 ID를 읽거나 저장하지 않는다. 동의 상태도 복사해 저장하지 않는다(UMP SDK가 보관). | `src/lib/ads/consent.ts`, `docs/data.md` 4-1 |
| A9 | (기존 산출물 기준, 최종 빌드로 재확인 필요) 릴리스 병합 매니페스트에 `com.google.android.gms.permission.AD_ID`, `ACCESS_ADSERVICES_AD_ID`, `ACCESS_ADSERVICES_ATTRIBUTION`, `ACCESS_ADSERVICES_TOPICS`가 있다. 위치 권한(`ACCESS_*_LOCATION`)은 없다. | 위 매니페스트 |
| A10 | (기존 산출물 기준, 최종 빌드로 재확인 필요) 릴리스 병합 매니페스트에 `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `FOREGROUND_SERVICE`, `VIBRATE`, `READ_MEDIA_VISUAL_USER_SELECTED`, `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE`(둘 다 `maxSdkVersion=32`), `SYSTEM_ALERT_WINDOW`가 있다. `CAMERA`, `RECORD_AUDIO`는 차단되어 있다. 결제 라이브러리(`expo-iap`)가 더하는 권한은 이 목록에 없다(미확인). | 위 매니페스트, `app.json` |
| A11 | 이 앱은 광고를 포함한다(Play의 "광고 포함" 선언 대상). | A6 |
| A12 | Google Play 결제는 `expo-iap` 6.0.2 어댑터로 구현되어 있다. 앱은 구매 토큰/주문 ID를 디스크에 저장하지 않는다(프리미엄 캐시 필드는 A3의 4개뿐이고, 승인한 토큰 집합은 어댑터의 메모리에만 있다). **다만 `expo-iap`/Play 결제 자체가 수집·처리하는 정보와 실제 결제 동작은 확인하지 못했다(B5, 계정 필요).** | `src/lib/billing/play.ts`(`acknowledgedTokens`), `src/lib/billing/entitlementCache.ts`, `package.json` |
| A13 | 이 앱은 사용자가 전송 중 암호화 여부를 제어하는 자체 서버 통신이 없다. SDK 통신의 암호화는 B로 분류. | A1 |

## B. 확인 필요(미확인): 광고/결제 SDK 문서와 Play 안내를 봐야 하는 것

모두 **미확인(공식 문서 확인 필요)**. 값을 채우기 전에 확인할 출처: AdMob/Google Mobile Ads SDK의 데이터 공개 문서, Google Play 데이터 보안 양식 안내, `expo-iap`(및 하부 Play Billing 라이브러리)의 공개 문서.

| # | Play 데이터 유형(양식 항목 이름은 실제 콘솔로 확인) | 선언 후보와 이유 | 상태 |
|---|---|---|---|
| B1 | 기기 또는 기타 ID (광고 ID) | A9의 AD_ID 권한이 있어 광고 SDK가 광고 ID를 사용할 가능성이 크다. 수집 여부, 목적(광고/마케팅 등), 공유 여부를 SDK 문서로 확인한다. | 미확인 |
| B2 | 위치(대략적/정확한) | 앱 권한에는 없다. 광고 SDK가 IP 등으로 대략적 위치를 유추하는지 문서로 확인한다. | 미확인 |
| B3 | 앱 활동(앱 상호작용, 설치한 앱 등) | 광고 SDK의 수집 여부 확인. | 미확인 |
| B4 | 앱 정보 및 성능(비정상 종료 로그, 진단) | 앱은 크래시 SDK를 쓰지 않는다(A5). 광고 SDK의 진단 수집 여부 확인. | 미확인 |
| B5 | 재무 정보(구매 내역) | 결제 라이브러리는 `expo-iap` 6.0.2로 정해졌다. 앱은 토큰/영수증을 디스크에 저장하지 않는다(A12). `expo-iap`/Play 결제 자체의 처리가 양식의 "수집"에 해당하는지는 Play 안내와 라이브러리 문서로 확인. | 미확인 |
| B6 | 사진 및 동영상 | 사진은 기기 안에서만 처리되고 외부로 전송되지 않는다(A1, A2). Play가 "기기 안에서만 처리하고 전송하지 않는 데이터"를 수집으로 보는지 Play 정의로 확인. 사진 권한(`READ_MEDIA_VISUAL_USER_SELECTED`)에 대해 Play의 사진/동영상 권한 정책에서 추가 선언이 필요한지 확인. | 미확인 |
| B7 | 수집 데이터의 "공유" 여부(광고 SDK가 제3자에게 보내는지) | SDK 문서로 확인. | 미확인 |
| B8 | 전송 중 암호화 | 광고 SDK 통신의 암호화 여부는 SDK 문서로 확인. | 미확인 |
| B9 | 데이터 삭제 요청 수단 | 앱 쪽 서버 데이터가 없다는 사실(A1, A3)은 확인됨. Play가 요구하는 삭제 요청 방법/URL의 필요 여부는 Play 안내로 확인. | 미확인 |
| B10 | 광고 ID 선언(Play Console "광고 ID" 사용 선언) | A9에 따라 선언 필요 가능성이 크다. 사용 목적 선택지는 콘솔로 확인. | 미확인 |
| B11 | 동의 거부 시 수집 범위의 변화(비맞춤 광고) | `docs/scope.md` A2는 가정이다. SDK 동작은 문서로 확인. 또한 실제 UMP 양식이 어느 지역에서 표시되는지는 AdMob 계정의 메시지 설정이 있어야 확인할 수 있다. | 미확인 |
| B12 | 최종 AAB의 병합 매니페스트 권한(위 A9/A10과 같은지) | 위 산출물은 이전 APK 빌드의 것이다. 제출할 AAB로 다시 확인한다. | 미확인 |

## C. 사용자가 결정할 것

| # | 결정 | 영향 |
|---|---|---|
| C1 | 대상 연령(아동 대상 여부, 연령 범위) | Play 가족/아동 정책, 광고 SDK 설정(아동 대상 처리), 데이터 보안 양식, 방침 8절. `docs/scope.md`의 출시 차단 항목. |
| C2 | 사진을 "수집하지 않음"으로 선언할지(B6 확인 결과에 따라) | 양식 응답 |
| C3 | 광고 ID 사용 목적 선택 | 양식과 방침 5절 |
| C4 | 데이터 삭제 요청 수단(이메일 등) 제공 여부 | `[연락처 이메일]`, `[URL]` |
| C5 | 동의 재설정 안내 문구. 앱에는 설정 화면의 "개인정보 선택 (광고)" 행이 구현되어 있으나 UMP가 재설정이 필요하다고 알릴 때만 보인다(확정 D6, `src/app/settings.tsx`, `src/lib/settings/settings.ts`). 방침에 "설정에서 언제든 바꿀 수 있다"고 일률적으로 쓸지, UMP 요건에 맞춰 조건부로 쓸지 결정한다. 실제 양식 동작은 미확인(계정 필요). | 방침 문구, UMP/GDPR 요건 확인(미확인) |
| C6 | 개인정보처리방침 URL과 호스팅 위치 | 양식 필수 입력. 앱 설정 화면의 링크는 `EXPO_PUBLIC_PRIVACY_POLICY_URL`로 주입(`src/lib/settings/config.ts`) |

## 양식 제출 전 일관성 확인

- [ ] 방침(`docs/store/privacy-policy-draft.md`), 이 양식, 앱 화면의 문구가 서로 모순되지 않는다. 앱 화면의 `privacy` 문구는 "사진은 기기 안에서만 처리되고 밖으로 나가지 않는다"이며(`src/lib/i18n.ts`) 광고 SDK의 네트워크 사용과 모순되지 않는 표현이다.
- [ ] `expo-iap`의 공식 데이터 공개/Play 안내를 확인해 B5를 채운다.
- [ ] 라이브러리를 추가/교체하면 병합 매니페스트와 B 항목을 다시 확인한다.
