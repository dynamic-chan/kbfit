# 출시 전 체크리스트 (Google Play, Android 먼저)

- 작성일: 2026-10-14. 브랜치 `feat/batch-rewarded` 기준. **2026-10-19 갱신(문서 정리)**: 결제(항목 1), 설정 화면/방침 링크(7, 17), 점검 명령(4절)을 현재 코드에 맞게 고쳤다. 나머지 항목의 "기존 빌드 산출물" 근거는 갱신하지 않았다.
- 이 문서를 쓰면서 앱 테스트(단위/E2E)와 빌드를 **실행하지 않았다.** "현재 상태" 열은 코드/문서/기존 빌드 산출물을 읽어 확인한 사실이다. 실행으로 확인한 것은 없다.
- 기존 빌드 산출물 참고: `D:\k\android\app\build\...`(릴리스 APK `app-release.apk`와 병합 매니페스트, 번들). 이 산출물은 결제 어댑터(`expo-iap`)와 설정 화면이 들어가기 **이전** 커밋(`faf9da8`)으로 만든 것으로 보이며(번들에 `batch-gate`, `kbfit_premium` 문자열이 있고 결제 스텁 표식이 남아 있었음), 현재 HEAD와 같지 않다. 따라서 그 산출물에서 읽은 권한/ID/번들 검색 결과는 최종 빌드로 다시 확인해야 한다.
- 담당: **사용자** = 계정, 결정, 콘솔 작업, 비밀값 보관. **코드** = 저장소 변경이 필요한 것(별도 작업으로 요청해야 한다. 이 문서 작업은 소스를 수정하지 않았다).
- 차단 = 이 항목이 해결되지 않으면 Play 출시(또는 해당 기능 출시)가 안 된다.

## 1. 출시 차단 항목

| # | 항목 | 현재 상태 (코드/문서 근거) | 담당 | 차단 |
|---|---|---|---|---|
| 1 | Google Play 결제 **실검증** | 어댑터는 구현되어 있다: `expo-iap` 6.0.2(`package.json`, `app.json` 플러그인 `expo-iap`/`android.store=play`), `src/lib/billing/play.ts`(가격 조회, 구매, 보유 조회, 복원, 구매 승인), `playPort.ts`, `playMapping.ts`와 단위 테스트(`src/lib/billing/play*.test.ts`). 단 **실제 Play 결제는 확인하지 않았다(미확인, 계정 필요)**: Play 상품 미등록, 라이선스 테스터 없음, 내부 테스트 트랙 미실시. 상품 ID `kbfit_premium`은 임시 기본값이며(`src/lib/billing/types.ts`) `EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID`로 바꿀 수 있다(`productId.ts`). Play 상품과 ID가 맞지 않으면 가격 조회가 실패해 구매할 수 없고, 무료 사용자는 일괄 처리를 광고 체험으로만 쓴다. | 사용자(Play 상품 등록, 테스터) + 코드(ID 일치, 결과 반영) | 예(프리미엄 판매 기준) |
| 2 | 테스트 광고 ID가 릴리스에 남지 않게 하기 | 광고 단위 ID 기본값은 개발/릴리스 모두 Google 테스트 ID다(`src/lib/ads/adsEnv.ts`: 환경 변수가 없거나 형식이 틀리면 테스트 ID). AdMob 앱 ID는 `app.json`(플러그인 옵션과 최상위 `react-native-google-mobile-ads` 키 두 곳)에 테스트 값이 고정되어 있다. 기존 릴리스 병합 매니페스트의 `com.google.android.gms.ads.APPLICATION_ID`가 `ca-app-pub-3940256099942544~3347511713`(테스트), 릴리스 번들에도 `ca-app-pub-3940256099942544` 문자열이 2회 있다(검색). 실제 ID를 주입하는 절차(앱 ID를 환경별로 바꾸는 방법)는 `app.json`이 정적 파일이라 별도 방법이 필요하며 **미확인**이다. | 사용자(AdMob 계정/ID 발급) + 코드(주입 방식, 릴리스 가드) | 예 |
| 3 | `SYSTEM_ALERT_WINDOW` 권한 제거 | 기존 **릴리스** 병합 매니페스트에 `android.permission.SYSTEM_ALERT_WINDOW`가 있다(`D:\k\...\processReleaseManifestForPackage\AndroidManifest.xml` 16행). 현재 생성된 `android/app/src/main/AndroidManifest.xml` 7행에도 있다. `app.json`의 `blockedPermissions`는 `CAMERA`, `RECORD_AUDIO`만 막는다. 이 앱 코드에는 필요한 기능이 없다. | 코드(`app.json` `blockedPermissions` 추가 후 재빌드) | 예(Play 심사/사용자 신뢰 문제로 제거 권장. 심사 거절 여부는 미확인) |
| 4 | 최종 패키지명 | `com.example.kbfit`(임시값): `app.json` `android.package`, 릴리스 매니페스트 `package`, `applicationId`. `com.example.*`는 Play에 업로드할 수 없는 것으로 알고 있으나 **미확인**(Play Console 업로드 시 확인). 어느 쪽이든 임시값이므로 바꿔야 하고, Play 업로드 후에는 변경할 수 없다. 변경 후에는 AdMob 앱 등록, 빌드(`expo prebuild --clean`)를 다시 해야 한다. | 사용자(결정) + 코드(`app.json` 수정, 재빌드) | 예 |
| 5 | 서명 키 | 기존 릴리스 빌드는 **debug keystore로 서명**된다(`D:\k\android\app\build.gradle` 100~115행: `signingConfig signingConfigs.debug`, 주석 "In production, you need to generate your own keystore"). `.gitignore`가 `*.jks`, `*.key` 등은 제외한다. 업로드 키는 사용자가 직접 만들어 안전하게 보관하고 저장소에 커밋하지 않는다(AI/서브에이전트에 값을 주지 않는다). Play App Signing 사용 여부와 키 등록 절차는 Play Console에서 확인한다(미확인). `eas.json`은 없다. **코드 쪽 연결은 준비됨**: `plugins/withReleaseSigning.js`가 prebuild 때 `android/app/build.gradle`을 수정한다. `app.json` `plugins`에 `"./plugins/withReleaseSigning"`이 등록돼야 적용되고(등록 여부는 `app.json`에서 직접 확인), 실제 prebuild+서명 빌드로 검증한 적은 없다(미확인). 사용자가 할 일은 5절. | 사용자(생성/보관/프로퍼티 설정) + 코드(연결 준비됨, 빌드 검증 필요) | 예 |
| 6 | AAB 빌드 | Play는 AAB 업로드가 일반적이다(미확인: 현재 정책 확인). 확인된 빌드 산출물은 APK(`app-release.apk`)뿐이다. `bundleRelease`를 실행한 기록은 확인하지 못했다. 짧은 경로 복사본(`D:\k`) 빌드 절차는 `CLAUDE.md`에 있다. | 코드/사용자 | 예(미확인) |
| 7 | 개인정보처리방침 URL | URL 없음(`docs/scope.md` 3절). 앱 안에는 설정 화면(`src/app/settings.tsx`)에 방침 링크 행이 구현되어 있고, 빌드 환경 값 `EXPO_PUBLIC_PRIVACY_POLICY_URL`이 유효한 https URL일 때만 보인다(`src/lib/settings/config.ts`, `settings.ts`). URL이 없으면 행이 숨겨진다. 초안: `docs/store/privacy-policy-draft.md`(법률 검토 안 됨, 빈칸 있음). | 사용자(호스팅/URL) + 코드(빌드에 URL 주입) | 예 |
| 8 | 데이터 보안 양식 | 후보 목록: `docs/store/data-safety-checklist.md`. 광고 SDK 항목은 미확인. | 사용자 | 예 |
| 9 | 대상 연령 / 콘텐츠 등급 | 대상 연령 미정(`docs/scope.md` 3절). 콘텐츠 등급 설문은 미작성. 아동 대상이면 광고 SDK 설정과 정책이 달라진다. | 사용자 | 예 |
| 10 | Play 개발자 계정, 결제(merchant) 프로필 | 없음(`docs/scope.md` 0-1, 3절). | 사용자 | 예 |
| 11 | AdMob 계정, 앱 등록, 광고 단위(배너, 리워드), UMP 동의 메시지 | 없음(`docs/scope.md` 3절). 코드는 UMP `gatherConsent`를 호출하지만 실제 양식 표시는 AdMob 메시지 설정에 달려 있다(미확인). | 사용자 | 예 |

## 2. 출시 전 확인/준비 (차단 여부는 항목별)

| # | 항목 | 현재 상태 (코드/문서 근거) | 담당 | 차단 |
|---|---|---|---|---|
| 12 | Play 상품 등록(일회성, 비소모성) | 상품 미등록. 기준 가격 $2.99는 `docs/scope.md` 확정 사항. 코드는 가격을 하드코딩하지 않고 Play 응답 문자열을 표시한다(`src/app/premium.tsx`). 상품 ID는 코드의 `kbfit_premium`과 일치시키거나 코드/환경 값을 바꾼다. | 사용자(콘솔) + 코드(ID 일치) | 프리미엄 판매 시 예 |
| 13 | 라이선스 테스터 | 없음(계정 필요). 구매/복원/취소/보류/환불의 실제 동작은 모두 **미확인(계정 필요)**(`docs/scope.md` 4절, `docs/data.md` 3-4). | 사용자 | 결제 검증 전 필요 |
| 14 | 내부 테스트 트랙 업로드 | 미실시. 내부 테스트 트랙 빌드에서 확인할 항목은 `docs/scope.md` 4절 목록. | 사용자 | 예 |
| 15 | 실제 광고 ID 주입 후 동작 확인 | 미실시(계정 필요). 실제 광고를 본인이 클릭하지 않는다(`docs/scope.md` 4절). 테스트 기기 등록 방법은 미확인. | 사용자 + 코드 | 예 |
| 16 | 가짜 결제가 릴리스에 섞이지 않음 | 설계상 6중 방어(`docs/data.md` 3-6: 선택 함수의 `__DEV__` 가드, 캐시 `source` 검사, `__DEV__` 안 조건부 `require` 등). 기존 릴리스 번들에서 `KBFIT_FAKE_BILLING` 검색 결과 0건이었으나 그 번들은 현재 HEAD보다 오래됐다(위 참고). **최종 릴리스 번들로 다시** 검색한다. | 코드(최종 번들 확인) | 예 |
| 17 | 동의 재설정(개인정보 선택) 화면 | 설정 화면에 구현되어 있다: UMP가 재설정이 필요하다고 알릴 때(`privacyOptionsRequired`)만 "개인정보 선택 (광고)" 행이 보이고 누르면 UMP 재설정 양식을 연다(`src/app/settings.tsx`, `src/lib/ads/native.ts`의 `showPrivacyOptionsForm`, 확정 D6). 단위 테스트는 표시 규칙(`src/lib/settings/settings.test.ts`)까지이며, **실제 UMP 양식이 열리는지, EEA 등에서 이 행이 필요한 상황에 나타나는지는 미확인**(AdMob 메시지 설정/계정 필요, 개발 빌드의 `EXPO_PUBLIC_ADS_DEBUG_GEOGRAPHY=EEA`로 흉내 낼 수 있으나 실행해 보지 않았다). | 코드(실행 확인) + 사용자 결정 | 미확인 |
| 18 | 스토어 문구 | 초안: `docs/store/listing-en.md`, `listing-ko.md`. 실결제를 검증하기 전에는 프리미엄 문단을 게시하지 않는다. `[contact email]`/`[문의 이메일]` 빈칸. | 사용자 | 예 |
| 19 | 아이콘 | `assets/icon.png`가 Expo 기본 템플릿 아이콘으로 보인다(이미지를 직접 열어 확인). 어댑티브 아이콘 3종도 템플릿 값일 가능성이 있다(미확인). Play 스토어용 512x512 아이콘은 없다. | 사용자(제작) + 코드(교체) | 예 |
| 19a | 스크린샷, 피처 그래픽(1024x500) | 없음(`docs/store/`, `store/`에 에셋 없음). 스크린샷은 `adb shell screencap`/`adb pull`로 가져온다(`CLAUDE.md`). 테스트 광고/가짜 결제 표시가 찍히지 않게 한다. | 사용자 | 예 |
| 20 | 버전 | `app.json` `version` 1.0.0, 병합 매니페스트 `versionCode` 1. 이후 업로드마다 `versionCode`를 올려야 한다(Play 규칙, 증가 방식은 미확인). | 코드 | 아니오 |
| 21 | 사진 권한 선언 | 사진은 시스템 선택기로 받는다. 병합 매니페스트에 `READ_MEDIA_VISUAL_USER_SELECTED`, `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE`(`maxSdkVersion=32`)가 있다. Play의 사진/동영상 권한 정책상 별도 선언이 필요한지 **미확인**. | 사용자(정책 확인) | 미확인 |
| 22 | 최종 AAB의 병합 매니페스트 권한 점검 | 기존 산출물 기준: `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `AD_ID`, `ACCESS_ADSERVICES_*`(3종), `FOREGROUND_SERVICE`, `VIBRATE`, `READ_MEDIA_VISUAL_USER_SELECTED`, 저장소 2종(API 32 이하), `SYSTEM_ALERT_WINDOW`. `CAMERA`/`RECORD_AUDIO`는 차단됨. 그 산출물은 결제 라이브러리 추가 전이므로 `expo-iap`가 `com.android.vending.BILLING` 권한을 더하는지(`docs/billing-research.md`는 라이브러리 매니페스트에 있다고 기록, 병합 결과는 미확인)를 포함해 최종 빌드로 다시 확인한다. | 코드 | 예 |
| 23 | 테스트 실행 | 이 작업에서는 단위 테스트(`npm test`)와 E2E(`npm run e2e`)를 실행하지 않았다. 결과는 **미확인**. 기능 변경 후 `npx tsc --noEmit`, `npx expo lint`도 다시 실행해야 한다(`CLAUDE.md` 완료 기준). E2E는 단일 압축과(개발 빌드에서) 저장/공유만 다룬다(`scripts/e2e.ps1`). | 코드 | 예 |
| 24 | 광고 라이브러리 우회 설정 | `react-native-google-mobile-ads` 17.2.0의 Gradle 설정 버그 우회로 `app.json` 최상위에 키를 중복으로 둔다(`CLAUDE.md`). 라이브러리를 올리면 우회가 아직 필요한지 확인한다. | 코드 | 아니오 |
| 25 | 자동 백업 | `app.json`에 백업 설정이 없고 생성된 매니페스트(`android/app/src/main/AndroidManifest.xml` 17행)와 기존 병합 매니페스트 모두 `allowBackup="true"`. 프리미엄 캐시는 `Paths.document/kbfit-kv/`의 파일이며(`src/lib/storage/fileStore.ts`) 이 파일이 백업/복원되는 동작은 실측하지 않아 미확인(`docs/data.md` 3-5, U4). 방침에 영향. | 사용자 결정 + 코드 | 아니오 |
| 26 | 출시 전 자동 점검 `npm run release:check` | `package.json`에 스크립트(`node scripts/release-check.mjs`)와 `scripts/release-check.mjs`, 규칙 `src/lib/release/checks.ts`가 있는 것은 확인했다. **다른 작업자가 구현 중이며 이 문서 작성 시 실행하지 않았다: 동작과 검사 항목은 미확인.** 키 파일/Play 콘솔 상태는 확인하지 못한다고 스크립트 머리 주석에 적혀 있다. 최종 빌드 전에 실행하고, blocker가 남으면 종료 코드 1이라고 한다(스크립트 주석 기준). | 코드 | 아니오(보조 점검) |

## 3. 사람이 직접 해야 할 일 (순서 제안)

1. 앱 이름/패키지명/개발자 이름 결정(항목 4). 이후 계정 생성: Play 개발자 계정 + 결제 프로필(10), AdMob 계정과 앱 등록(11).
2. 서명 업로드 키 생성과 보관(5). 키 파일과 비밀번호는 저장소에 넣지 않는다.
3. 대상 연령 결정(9). 방침 호스팅 URL 정하기(7).
4. Play에 일회성 상품 등록(12), 라이선스 테스터 등록(13).
5. 코드 작업 요청: 광고 ID 주입 방식(2), `SYSTEM_ALERT_WINDOW` 차단(3), 패키지명 반영(4), 서명 연결(5), 방침 URL을 빌드 환경 값으로 주입(7), 상품 ID 일치(1, 12).
6. 최종 빌드(AAB)로 점검: 병합 매니페스트(22), 테스트 광고 ID 잔존 검색(2), 가짜 결제 표식 검색(16), 단위/E2E(23), `npm run release:check`(26).
7. 내부 테스트 트랙에 업로드(14)하고 `docs/scope.md` 4절 목록으로 실결제(구매/취소/보류/복원/환불)와 실광고/UMP를 확인(1, 15, 17). 확인한 것만 체크한다.
8. 데이터 보안 양식(8), 콘텐츠 등급(9), 스토어 등록 정보(18), 에셋(19, 19a) 입력.

## 4. 릴리스 빌드 점검 명령 (읽기 전용 검색, 최종 빌드 후 실행)

이 문서 작성 중에는 아래를 최종 빌드가 아닌 기존 산출물에만 적용했다.

- 자동 점검(구현 중, 미확인): `npm run release:check` (항목 26). 아래 수동 검색을 대체하는지 여부는 확인하지 않았다.
- 테스트 광고 ID 잔존: 병합 매니페스트에서 `com.google.android.gms.ads.APPLICATION_ID` 값, 릴리스 번들에서 `ca-app-pub-3940256099942544` 검색. 실제 ID 주입 후에는 둘 다 없어야 한다.
- 가짜 결제 표식: 릴리스 번들에서 `KBFIT_FAKE_BILLING` 검색 결과가 0건이어야 한다.
- (옛 점검, 폐기) 이전에는 릴리스 번들에서 결제 스텁 표식(`KBFIT_PLAY_BILLING_NOT_IMPLEMENTED`) 0건을 확인하라고 적었다. 현재 `src/`에는 이 문자열이 없다(검색 확인). 기존 `D:\k` 번들에 남아 있다면 그 번들이 어댑터 구현 이전의 빌드라는 뜻이므로 새 번들을 만들어 확인한다. 이 문자열이 0건이라는 사실만으로 `expo-iap`가 번들에 들어갔거나 실제로 동작한다는 것은 증명되지 않는다(실동작은 항목 1: 미확인).
- 권한: 병합 매니페스트에서 `uses-permission` 목록을 읽고 `SYSTEM_ALERT_WINDOW`가 없는지 확인.

## 5. 업로드 키 만들기와 연결 (사용자가 직접 한다)

키 파일과 비밀번호는 저장소, 채팅, AI/서브에이전트에 넣지 않는다. 아래 명령은 사용자가 자기 터미널에서 직접 실행한다. 이 문서 작업에서는 키를 만들지 않았다.

1. 업로드 키 생성(JDK의 `keytool`). 저장소 밖의 폴더에 만든다(`.gitignore`가 `*.jks`, `*.key`를 제외하지만 폴더 자체를 저장소 밖에 두는 편이 안전하다):
   ```
   keytool -genkeypair -v -storetype PKCS12 -keystore D:\keys\kbfit-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
   명령이 키 저장소 비밀번호와 키 비밀번호를 묻는다. 유효 기간 등 Play가 요구하는 키 조건은 Play 공식 문서로 확인하지 못했다(미확인).
2. 키 파일과 비밀번호는 비밀번호 관리자 등 별도 장소에 백업한다. 잃어버렸을 때의 복구 절차(Play에 업로드 키 재설정 요청 등)는 공식 문서로 확인하지 못했다(미확인).
3. Gradle 프로퍼티 4개를 사용자 `gradle.properties`에 둔다. Gradle은 `GRADLE_USER_HOME` 환경 변수가 있으면 그 폴더(이 프로젝트의 로컬 빌드 설정은 `D:\gradle`, `CLAUDE.md`), 없으면 `~/.gradle`의 `gradle.properties`를 읽는다. 저장소의 `android/gradle.properties`에는 넣지 않는다.
   ```
   KBFIT_UPLOAD_STORE_FILE=D:/keys/kbfit-upload.jks
   KBFIT_UPLOAD_STORE_PASSWORD=<키 저장소 비밀번호>
   KBFIT_UPLOAD_KEY_ALIAS=upload
   KBFIT_UPLOAD_KEY_PASSWORD=<키 비밀번호>
   ```
   경로는 `/`로 쓴다(.properties 형식에서 `\`는 이스케이프 문자다). 절대 경로를 쓴다(상대 경로는 `android/app` 기준으로 해석된다). 환경 변수 `ORG_GRADLE_PROJECT_KBFIT_UPLOAD_*` 또는 `-P`로도 줄 수 있다.
4. 네 개 중 하나라도 없으면 release는 **debug 키로 서명**되고(로컬 테스트 빌드는 막히지 않는다), release 태스크를 실행할 때 Gradle 로그에 `KBFIT WARNING: release build is signed with the DEBUG key`와 누락된 프로퍼티 이름이 출력된다. 이렇게 만든 APK/AAB는 Play에 올릴 수 없다.
5. 설정 후 `expo prebuild --clean`으로 `android/`를 다시 만들고 빌드한다(짧은 경로 복사본 절차는 `CLAUDE.md`). `npm run release:check`의 `release-signing` 항목은 프로퍼티 **이름**이 설정돼 있는지만 본다(값은 출력하지 않고, `-P`는 볼 수 없다). 키 파일이 존재하는지와 비밀번호가 맞는지는 확인하지 못한다.
6. Play App Signing(Play가 앱 서명 키를 관리하고 사용자는 업로드 키로 서명) 사용 여부와 등록 절차: 공식 문서로 확인하지 못했다(미확인). Play Console의 안내를 따른다.
