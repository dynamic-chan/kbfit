# KBFit 개인정보처리방침 (초안)

> **이 문서는 법률 자문이 아니다.** 코드와 `docs/data.md`에서 확인된 사실로 만든 초안이며, 공개 전에 사람이 검토해야 한다. 대괄호 `[...]`는 비어 있는 값(사용자 입력)이다. `미확인`은 이 문서를 쓴 시점에 확인하지 못한 것이다. 이 문서를 그대로 공개하지 않는다.
>
> 작성일: 2026-10-14. **2026-10-19 갱신**: 결제 구현 상태(3, 4, 6절), 동의 재설정 화면(5절), 방침 링크(검토 항목 10)를 현재 코드에 맞게 고쳤다. 근거: `src/lib/billing/*`, `src/lib/storage/*`, `src/lib/ads/*`, `src/lib/batch/*`, `src/lib/settings/*`, `src/app/*`, `app.json`, `docs/data.md`, `docs/scope.md`, 릴리스 빌드 산출물의 병합 매니페스트(`D:\k\android\app\build\intermediates\packaged_manifests\release\...`. 이 산출물은 결제 어댑터가 들어가기 이전의 빌드로 보이며 현재 HEAD와 같지 않다. 7절의 권한 표는 최종 빌드로 다시 확인해야 한다).

## 공개용 본문 (초안)

시행일: [시행일 YYYY-MM-DD]
개발자: [개발자 이름]
문의: [연락처 이메일]
이 방침의 공개 URL: [URL]

### 1. 요약

- KBFit은 사진을 기기 안에서 압축합니다. 개발자는 사진을 서버로 전송하거나 수집하지 않습니다. (앱 코드에는 개발자 서버로 요청을 보내는 코드가 없습니다. `src` 검색에서 `fetch`/XMLHttpRequest가 나오지 않았습니다.)
- 무료 버전에는 광고가 있습니다. 광고는 Google AdMob이 제공하며, 광고 SDK는 자체적으로 네트워크를 사용하고 데이터를 수집할 수 있습니다. 수집 항목은 [미확인: AdMob/Google 공식 문서 확인 후 기재]입니다.
- 앱은 계정 가입이나 로그인을 요구하지 않습니다.

### 2. 사진과 파일

| 항목 | 내용 | 근거 |
|---|---|---|
| 사진 처리 | 사용자가 시스템 사진 선택기에서 고른 사진을 기기 안에서 압축합니다. | `src/app/index.tsx`, `src/lib/compress/compress.ts` |
| 서버 전송 | 개발자 서버가 없고, 앱 코드에 사진을 보내는 요청이 없습니다. | `src` 검색(`fetch` 없음) |
| 임시 파일 | 압축 중간/결과 파일은 앱 캐시 폴더에 생깁니다. 일괄 압축 결과는 `kbfit-batch/` 하위에 모이고 일괄 처리를 끝낼 때와 앱을 시작할 때 지웁니다. 사진 한 장 압축의 결과 파일은 앱이 직접 지우지 않으며 OS의 캐시 정리나 앱 삭제/데이터 삭제 때 사라집니다. | `src/lib/batch/files.ts`, `src/app/_layout.tsx`, `src/app/index.tsx`(정리 코드 없음), `docs/data.md` 6-4 |
| 갤러리 저장 | 사용자가 "갤러리에 저장"/"전체 저장"을 눌렀을 때만 결과를 기기 갤러리에 저장합니다. | `src/app/index.tsx`, `src/app/batch.tsx` |
| 공유 | 사용자가 "공유"를 눌렀을 때 시스템 공유 시트를 엽니다. 어느 앱으로 보낼지는 사용자가 고릅니다. | `src/app/index.tsx` |
| 사진 속 메타데이터(위치 등) | 앱은 EXIF/위치를 읽거나 저장하지 않습니다. 단 압축 결과 JPEG에 EXIF가 남는지는 **미확인**입니다. 확인 전에는 "위치 정보가 제거된다"고 쓰지 않습니다. | `docs/data.md` 10절 |

### 3. 앱이 기기에 저장하는 것

| 데이터 | 내용 | 위치 | 삭제 |
|---|---|---|---|
| 프리미엄 보유 표시 | 한 건: `v`(버전), `premium`(true), `lastVerifiedAt`(마지막 확인 시각), `source`(`play`). 프리미엄을 산 뒤에만 생깁니다. | 앱 전용 폴더 `kbfit-kv/` 안의 파일(`kbfit.entitlement.v1.json`) | Play가 미보유로 응답하면 앱이 지움. 앱 삭제 시 삭제(기기별 동작은 미확인) |

- 저장 방식은 코드 기준으로 씁니다: `expo-file-system`으로 `Paths.document/kbfit-kv`에 파일로 저장합니다(`src/lib/storage/fileStore.ts`). `docs/data.md`는 처음에 "AsyncStorage"라고 적었으나 2026-10-19에 코드 기준으로 고쳤습니다.
- 개발 빌드 전용 가짜 결제 상태 키(`kbfit.dev.fakeBilling.v1`)는 릴리스에서 쓰이지 않도록 설계되어 있습니다(`src/lib/billing/select.ts`). 이 방침에는 쓰지 않습니다.
- 리워드 체험권은 앱 메모리에만 있고 디스크에 쓰지 않습니다(`src/lib/batch/trial.ts`).
- 앱 백업: `app.json`에 백업 제외 설정이 없고 병합 매니페스트에 `allowBackup="true"`가 있습니다. 프리미엄 표시 파일이 Android 자동 백업에 포함되는지는 **미확인**입니다.

### 4. 앱이 저장하거나 수집하지 않는 것

코드와 설계 문서 기준(`docs/data.md` 10절):

- 사진 원본 보관, 파일 경로의 영구 저장, 파일 이름, 촬영 시각/기기 정보
- 마지막으로 쓴 목표 용량, 압축 기록/통계
- 구매 토큰, 주문 ID, 영수증을 디스크에 저장하지 않습니다(결제 어댑터는 승인한 구매 토큰을 메모리에서만 기억합니다: `src/lib/billing/play.ts`). 단 아래 6절의 결제 라이브러리 자체가 처리하는 정보는 별도이며 **미확인**입니다.
- Google 계정 이름/이메일, 기기 고유 ID (앱 코드는 읽지 않음)
- 분석/행동 추적 SDK, 크래시 수집 SDK는 `package.json`에 없습니다.

단 3절과 5~6절의 SDK(광고, 결제)가 자체적으로 수집하는 정보는 위 목록에 포함되지 않습니다.

### 5. 광고

- 광고 SDK: `react-native-google-mobile-ads` 17.2.0 (Google AdMob). 근거: `package.json`.
- 무료 사용자에게 홈 화면 배너 광고와, 사용자가 직접 누른 경우에만 보상형 광고(일괄 압축 1회 체험)가 표시됩니다. 전면광고는 코드에 없습니다.
- 프리미엄 사용자에게는 광고 SDK를 초기화하지 않도록 설계되어 있습니다(`src/lib/ads/policy.ts`, `src/lib/ads/runtime.ts`).
- 동의: 앱 시작 시 무료 사용자에 대해 Google UMP 동의 정보를 갱신하고, SDK가 광고 요청을 허용한 뒤에만 광고 SDK를 초기화합니다(`src/lib/ads/consent.ts`, `native.ts`). 동의 양식이 실제로 어느 지역에서 어떤 문구로 표시되는지는 AdMob 계정의 메시지 설정에 달려 있어 **미확인**입니다.
- 동의 재설정: 설정 화면에 "개인정보 선택 (광고)" 행이 구현되어 있어 누르면 UMP 재설정 양식을 엽니다(`src/app/settings.tsx`, `src/lib/ads/native.ts`의 `showPrivacyOptionsForm`). 단 이 행은 **UMP가 재설정이 필요하다고 알릴 때만** 보입니다(확정 D6, `src/lib/settings/settings.ts`). 따라서 방침에는 "설정에서 언제든 바꿀 수 있다"고 일률적으로 쓰지 말고, 해당 지역/상황에서 설정에 행이 나타난다고 조건부로 씁니다. 실제로 행과 양식이 뜨는지는 **미확인**(AdMob 메시지 설정/계정 필요, 실행해 보지 않음)입니다.
- 광고 SDK가 수집/사용할 수 있는 정보:

| 항목 | 상태 |
|---|---|
| 광고 ID(Android Advertising ID) 사용 | 기존 릴리스 병합 매니페스트에 `com.google.android.gms.permission.AD_ID`가 있음(확인, 최종 빌드로 재확인 필요). 수집 여부와 목적은 **미확인(공식 문서 확인 필요)** |
| 대략적/정확한 위치 | **미확인(공식 문서 확인 필요)**. 앱 매니페스트에 위치 권한은 없음 |
| IP 주소, 기기 정보, 앱 활동, 진단 정보 | **미확인(공식 문서 확인 필요)** |
| 제3자와 공유 | **미확인(공식 문서 확인 필요)** |
| 사용자가 동의를 거부했을 때의 수집 범위 | **미확인(공식 문서 확인 필요)** |
| 광고 SDK 쪽 보관 기간/삭제 방법 | **미확인(공식 문서 확인 필요)** |

- 사용자가 OS 설정에서 광고 ID를 재설정/삭제하거나 맞춤 광고를 끄는 방법의 안내 문구: [OS 안내 문구 확인 후 기재 — 미확인].
- Google의 개인정보 관련 링크: [Google 정책 URL 확인 후 기재 — 미확인].

### 6. 결제

- 프리미엄은 일회성 구매이고 구독이 아닙니다. 구매는 Google Play 결제로 처리하며, 앱은 결제 수단 정보를 받지 않습니다.
- 결제 어댑터는 `expo-iap` 6.0.2로 구현되어 있습니다(`src/lib/billing/play.ts`, `package.json`). **실제 구매/복원/환불 동작은 확인하지 못했습니다(미확인, 계정 필요).** 사용하는 결제 라이브러리와 그 라이브러리가 수집하는 정보(미확인)를 공식 문서로 확인해 이 절을 채워야 합니다. 앱이 구매 토큰/주문 ID를 디스크에 저장하지 않는 것은 코드로 확인했습니다(`docs/data.md` 3-1, 4절 참고).
- 구매 복원은 기기의 Google Play 계정 기준입니다. 앱 자체의 로그인/서버는 없습니다.

### 7. 권한

기존 릴리스 병합 매니페스트(`D:\k\...\processReleaseManifestForPackage\AndroidManifest.xml`)에 있는 권한과 이 앱에서의 용도입니다. 아래 표는 **그 산출물 기준**이며(결제 라이브러리 추가 이전 빌드로 보임) 최종 AAB의 매니페스트는 미확인입니다. `expo-iap`가 더하는 권한(예: `com.android.vending.BILLING`)은 표에 없고 병합 결과는 미확인입니다.

| 권한 | 용도(코드/라이브러리 근거) |
|---|---|
| `INTERNET` | 광고 SDK 통신. 앱 코드 자체에는 네트워크 요청 없음 |
| `ACCESS_NETWORK_STATE`, `WAKE_LOCK` | 광고 라이브러리 매니페스트(`react-native-google-mobile-ads`)에 선언 |
| `com.google.android.gms.permission.AD_ID`, `ACCESS_ADSERVICES_AD_ID`, `ACCESS_ADSERVICES_ATTRIBUTION`, `ACCESS_ADSERVICES_TOPICS`, `FOREGROUND_SERVICE` | 광고 SDK가 병합한 것으로 보임(어느 라이브러리가 넣었는지는 미확인) |
| `READ_MEDIA_VISUAL_USER_SELECTED`, `READ_EXTERNAL_STORAGE`(API 32 이하), `WRITE_EXTERNAL_STORAGE`(API 32 이하) | 사진 선택/갤러리 저장 관련(`expo-image-picker`, `expo-media-library`). 어느 라이브러리가 넣었는지는 미확인 |
| `VIBRATE` | 미확인(어느 라이브러리가 넣었는지) |
| `SYSTEM_ALERT_WINDOW` | **의도하지 않은 권한으로 보임. 릴리스 전 제거 필요.** 현재 생성된 매니페스트에도 있음(`android/app/src/main/AndroidManifest.xml` 7행). `docs/store/release-checklist.md` 참고 |
| `CAMERA`, `RECORD_AUDIO` | 차단됨(`app.json`의 `blockedPermissions`) |

### 8. 어린이

대상 연령: [사용자 결정 필요 — `docs/scope.md` 출시 차단 항목]. 결정 전에는 이 절을 쓰지 않는다.

### 9. 보관과 삭제

- 개발자 서버에 사용자 데이터가 없습니다. 앱을 삭제하면 앱 데이터가 삭제됩니다.
- 갤러리에 저장한 사진은 사용자가 직접 지워야 합니다(앱은 갤러리 사진을 지우지 않음).
- 광고 SDK가 보관하는 데이터의 삭제 방법: [미확인].
- 데이터 삭제 요청 방법/URL이 Play에서 필수인지: [미확인 — Play Console 안내 확인].

### 10. 방침 변경

변경 시 [변경 공지 방법]에 따라 알리고 시행일을 갱신합니다.

### 11. 문의

[개발자 이름] / [연락처 이메일]

---

## 사람이 검토해야 할 항목

| # | 항목 | 담당 |
|---|---|---|
| 1 | 법률 검토(관할, GDPR/CCPA 등 적용 여부와 문구). 이 초안은 법률 검토를 거치지 않았다. | 사용자(필요하면 전문가) |
| 2 | 채워야 할 빈칸: `[개발자 이름]`, `[연락처 이메일]`, `[URL]`, `[시행일]`, `[변경 공지 방법]`, 광고 ID 안내 문구, Google 정책 링크 | 사용자 |
| 3 | 광고 SDK 수집 항목(5절 표)을 AdMob/Google 공식 문서와 Play 데이터 보안 안내로 확인해 채우기 | 사용자 |
| 4 | 대상 연령(8절) 결정 | 사용자 |
| 5 | 동의 재설정 문구: 앱의 "개인정보 선택 (광고)" 행은 UMP가 재설정이 필요하다고 알릴 때만 보인다(D6). "설정에서 동의를 바꿀 수 있다"를 일률적으로 쓰지 말고 5절의 조건부 문구와 맞춘다. 실제 양식 동작은 미확인. | 사용자 결정 |
| 6 | 6절을 `expo-iap`/Play 결제의 공식 문서로 확인해 채우기(수집 항목). 실제 구매/환불 동작은 계정으로 확인(미확인) | 사용자 |
| 7 | 결과 JPEG의 EXIF/위치 정보 유지 여부를 실제 파일로 확인하고 2절 문구 결정 | 코드(확인) |
| 8 | 프리미엄 표시 파일이 자동 백업에 포함되는지 확인 | 코드(확인) |
| 9 | 최종 AAB의 병합 매니페스트로 7절 권한 표 갱신(`SYSTEM_ALERT_WINDOW` 제거 확인, `expo-iap` 권한 포함) | 코드 |
| 10 | 방침을 공개 URL에 호스팅하고 Play Console과 앱(빌드 환경 값 `EXPO_PUBLIC_PRIVACY_POLICY_URL`, `src/lib/settings/config.ts`)에 같은 URL을 쓰기. 앱 설정 화면의 링크 행은 구현되어 있고 유효한 https URL일 때만 보인다. | 사용자 / 코드 |
| 11 | 앱 이름, 개발자 이름, 패키지명이 Play 등록 정보와 일치하는지 | 사용자 |
