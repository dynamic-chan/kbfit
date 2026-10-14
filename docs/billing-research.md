# Google Play 일회성 결제 라이브러리 조사 (expo-iap)

- 조사일: 2026-10-14. 대상: KBFit (Expo SDK 57 `expo ~57.0.25`, RN 0.86.3, 새 아키텍처 `newArchEnabled=true`, Android 우선).
- 목적: 비소모성(non-consumable) 프리미엄 상품 1개를 `BillingService`(`src/lib/billing/types.ts`)에 연결할 라이브러리 선정.
- 방법: `npm pack`으로 받은 소스를 직접 읽었다. Maven Central의 `openiap-google:4.0.1` / `openiap-core:4.0.1` 소스 jar와 AAR(매니페스트)도 풀어 읽었다. 공식 문서는 WebFetch로 확인했다.
- **실행한 것은 없다.** 프로젝트 파일(package.json, node_modules, src, android)은 읽기만 했고 수정하지 않았다. 기기/계정이 필요한 동작은 전부 "미확인"이다.
- 근거 표기(아래 6.0.2 절 밖의 본문): `E:` = expo-iap 6.0.1 패키지, `G:` = openiap-google 4.0.1 소스 jar(`dev/hyo/openiap/...`), `C:` = openiap-core 4.0.1 소스 jar, `RN:` = react-native-iap 17.0.2 패키지, `P:` = 이 프로젝트. URL은 그대로 적었다.

## 6.0.2 재검증 결과 (2026-10-14, 이 절이 아래 본문의 6.0.1 관련 서술보다 우선한다)

- 방법: `npm view expo-iap`로 레지스트리 확인, `npm pack expo-iap@6.0.2`를 프로젝트 밖 임시 폴더에 풀어 읽음. 네이티브 하부(`openiap-google 4.0.2`, `openiap-core 4.0.2`)는 `openiap-versions.json`(`google: 4.0.2`)이 가리키는 Maven Central 소스 jar와 AAR 매니페스트를 받아 읽음. **빌드/실행은 하지 않았다**(소스 읽기만). 근거 표기: `E:`=expo-iap 6.0.2 패키지, `G:`=openiap-google 4.0.2 소스 jar, `C:`=openiap-core 4.0.2 소스 jar.
- 레지스트리: `dist-tags.latest = 6.0.2`, 게시 시각 2026-10-14T01:32Z. H1(6.0.2 존재 여부)은 해소됨.

**(a) acknowledge 실패 은폐: 6.0.2에서 고쳐졌다.**

| 확인 | 근거 |
|---|---|
| 네이티브 `acknowledgePurchaseAndroid`가 더 이상 결과를 버리지 않는다. `openIap.finishPurchaseToken(token, isConsumable=false)`를 호출하고, 예외가 나면 `rejectWithErrorEnvelope`로 **reject**. (6.0.1은 결과를 버리고 항상 `{responseCode:0}`) | `E: android/src/main/java/expo/modules/iap/ExpoIapModule.kt:529-542` |
| `finishPurchaseToken`은 스토어가 거부하면 던진다. `OpenIapModule`은 `PurchaseTokenSettler`를 구현하므로(`G: OpenIapModule.kt:161`) `settlePurchaseToken`이 BillingResult가 OK가 아니면 `OpenIapError.fromBillingResponseCode(...)`를 throw | `C: helpers/CommonHelpers.kt:277-296`, `G: OpenIapModule.kt:2093-2098, 2100-2115` |
| 구현 상 `Boolean`만 돌려주는 경로가 있어도 `false`면 `OpenIapError.BillingError`로 던진다 | `C: helpers/CommonHelpers.kt:287-295` |
| `finishTransaction`(네이티브 경로)도 같은 `settlePurchaseToken`을 호출하고 reject | `E: ExpoIapModule.kt:517-527`, `G: OpenIapModule.kt:2076-2083` |
| TS `finishTransaction({purchase, isConsumable})`: 안드로이드 스토어 런타임에서는 `isConsumable`이 `true`일 때만 `consumePurchaseAndroid`, 아니면 `acknowledgePurchaseAndroid`를 `await`한다. 주석 "Native rejects when the store refuses the token, so a failure cannot pass as finished". `isConsumable` 생략은 `false`. 토큰이 없으면 `DeveloperError`로 throw | `E: src/index.ts:1200-1241` |
| `invokeNativeWithPurchaseError`는 native reject를 `PurchaseError`(정규화된 `code`)로 다시 던진다(삼키지 않음) | `E: src/utils/nativeError.ts:165-186` |

결론: **승인 거부는 JS에서 reject(throw)로 드러난다.** 단 `E: src/modules/android.ts`의 `acknowledgePurchaseAndroid` 래퍼는 응답이 예상 밖 형태면 `true`를 돌려주는 폴백이 남아 있으므로(`:134-154`), 이 래퍼는 쓰지 않고 `finishTransaction`만 쓴다. 보조 확인(어댑터가 쓸 필요는 없음): 승인 뒤 재조회로 `isAcknowledgedAndroid`를 보는 6.0.1 우회책은 더 필요 없다.

**(b) 핵심 사실이 6.0.2에서도 유지되는가: 모두 유지.**

| 사실 | 6.0.2 상태 | 근거 |
|---|---|---|
| `getAvailablePurchases`: 연결 안 됨/비정상 응답이면 throw, 정상이면 배열(빈 배열 포함) | 유지. 클라이언트가 없으면 `NotPrepared`, 인앱+구독 두 조회 중 하나라도 OK가 아니면 `operation.fail(...)`. JS 주석 `@throws When the platform query fails` | `G: OpenIapModule.kt:910-930`, `G: helpers/Helpers.kt:20-30 (restorePurchases), 32-69 (queryPurchases)`, `E: src/index.ts:694-751`, `E: ExpoIapModule.kt:306-320` |
| 보류는 `purchaseState: 'pending'`(오류 아님) | 유지. `PurchaseState = 'pending' \| 'purchased' \| 'unknown'`. 요청 매칭 규칙이 바뀜: `purchaseToken`이 있고 `tokensBeforeLaunch`에 없고 요청한 SKU면 "pending 또는 purchased" 모두 요청 완료로 매칭 | `E: src/types.ts:1405`, `G: utils/BillingConverters.kt:350-354`, `C: helpers/CommonHelpers.kt:185-195` |
| 취소는 `user-cancelled`로 reject | 유지. 네이티브가 USER_CANCELED에서 오류 이벤트를 발행하고 대기 promise를 reject(`rejectPurchasePromises`). JS는 `ErrorCode.UserCancelled = 'user-cancelled'`, `isUserCancelledError` 존재 | `G: OpenIapModule.kt:2615-2626`, `E: ExpoIapHelper.kt:357-396`, `E: src/types.ts:526`, `E: src/utils/errorMapping.ts:206-208` |
| 빈 배열 resolve(DEFERRED 등) | 유지: 결과가 비어도 reject 없이 resolve될 수 있다(`purchases == null`이면 `Result.success(emptyList())`). 어댑터는 의미 불명으로 오류 취급 | `G: OpenIapModule.kt:2599-2609` |
| 미등록 상품 | 유지: 못 찾으면 `displayPrice: ""` 자리표시 객체. `productStatusAndroid`는 `'ok'\|'not-found'\|'no-offers-available'\|'unknown'`. 인앱만 조회하면 상태가 `not-found`가 아니라 **`unknown`**으로 올 수 있다(`statuses.size == 2` 조건) | `G: utils/BillingConverters.kt:34-70`, `G: OpenIapModule.kt:815-835`, `E: src/types.ts:1121` |
| BILLING 권한 | 유지: `com.android.vending.BILLING` 한 줄(`E: android/src/main/AndroidManifest.xml`). `openiap-google 4.0.2` AAR 매니페스트는 `BILLING`, `INTERNET`, `meta-data dev.hyo.openiap.PROVIDER`. CAMERA/RECORD_AUDIO 없음 | 위 파일, `openiap-google-4.0.2.aar/AndroidManifest.xml` |
| 플러그인 옵션 `android.store` | 유지(`ExpoConfig` 확장 타입의 `android.store`, `withIAP.ts`가 `openiapStore`를 `gradle.properties`에 고정). `iapkitApiKey`는 쓰지 않는다. `modules.horizon`은 deprecated | `E: plugin/src/expoConfig.augmentation.d.ts`, `E: plugin/src/withIAP.ts:213-272, 350-362, 771` |
| 하부 버전/의존성 | `openiap-google`/`core` **4.0.2**(4.0.1에서 올라감). Billing Library 9.1.0 그대로. POM 전이 의존성 목록(compose 1.11.4, lifecycle 2.10.0, core 1.18.0, coroutines 1.11.0, kotlin-stdlib 2.2.0, gson 2.14.0 등)은 4.0.1과 같음 | `E: openiap-versions.json`, `openiap-google-4.0.2.pom` |

새로 발견한 점(6.0.1 조사에 없던 것):

- `finishTransaction`이 성공하면 `showFirstPurchaseNotice`가 호출된다. **디버그 빌드에서만** 설치당 한 번 콘솔 로그(별 달기 안내)를 찍는다. 네트워크 호출 없음. 네이티브가 "첫 구매 알림" 플래그를 저장한다(`E: src/utils/firstPurchaseNotice.ts:1-60`, `E: ExpoIapModule.kt:562-565`). 릴리스에서는 동작하지 않는다.
- 구매 흐름에서 `requestPurchase`의 resolve 값은 "구매 시작 전에 이미 보유하던 토큰은 제외한" 일치 항목이다(`tokensBeforeLaunch`). 이미 보유한 상품을 다시 사면 성공으로 오지 않고 `already-owned`(또는 보유 조회 복구 후 성공)로 온다. 어댑터의 7-5 `already-owned` 규칙(조회로 확인한 뒤 판단)은 그대로 유효하다.

**H1 해소, 7-5절 한 가지를 바꾼다(호출자 지시).** 7-5/data.md 3-3은 "승인 실패해도 `success`(프리미엄 부여)"였다. 6.0.2에서는 승인 실패가 드러나므로, 구현은 **승인에 성공한 뒤에만 `success`**를 돌려준다. 승인이 실패하면 짧은 지연 뒤 1회 재시도하고, 그래도 실패하면 `error`로 돌려준다(이미 결제는 됐으므로 다음 `queryOwned`가 미승인 구매를 찾아 승인을 재시도한다). 같은 토큰의 승인은 하나로 합치고(진행 중이면 그 결과를 기다림) 승인에 성공한 토큰은 다시 승인하지 않는다(이미 승인된 구매의 재승인이 Play 오류를 낼 수 있어서). 보유 조회/복원의 승인은 응답을 기다리지 않고 뒤에서 수행한다. 3일 안에 승인되지 않으면 Play가 자동 환불하므로 승인 성공을 확인하지 않고 프리미엄을 주지 않는 쪽이 안전하다. 단점: 승인 일시 실패 시 사용자는 구매 실패 문구를 보지만 결제는 되어 있다 -> 복원/재시작이 승인과 부여를 복구한다(복원 안내 문구 `purchaseFail`이 이를 다뤄야 함). 이 변경에 맞춰 7-5 표, 규칙 A, data.md 3-3의 쓰기 순서 문장을 고쳤다.

미확인으로 남는 것(변함없음): 오프라인 동작(H2), 보류 구매가 `queryPurchasesAsync`에 포함되는지, 실기기/Play 계정 동작 전부, 의존성 해석·병합 매니페스트·플러그인의 `node_modules` 수정(빌드 후 확인).

---

## 결론 (맨 위 요약)

**조건부 채택 가능 — `expo-iap`.** react-native-iap은 이 프로젝트에 맞지 않는다(6절).

조건부인 이유(구현 전에 해소해야 함):

1. **구매 확인(acknowledge) 실패가 6.0.1에서 성공처럼 보인다.** 네이티브가 결과(true/false)를 버리고 항상 `responseCode: 0`을 돌려준다(`E: android/.../ExpoIapModule.kt:532-535`, `E: src/modules/android.ts:134-154`). 릴리스 노트상 6.0.2(2026-10-13)가 "거부된 acknowledge/consume은 reject"로 고쳤다고 하나, **npm 레지스트리에는 6.0.1이 latest다**(`npm view expo-iap`, 조사 시점). 6.0.2가 npm에 올라왔는지 확인하거나, 6.0.1을 쓸 경우 우회책(4-2절: 확인 후 재조회로 `isAcknowledgedAndroid` 확인, 다음 시작 때 재시도)을 어댑터에 넣어야 한다.
2. **오프라인에서 `getAvailablePurchases`가 오류로 끝나는지, 캐시된 성공(빈 목록 포함)으로 끝나는지 문서에 없다.** 우리 환불 해제 정책의 안전성이 여기에 걸려 있다. 실기기 비행기 모드 검사가 필요하다(미확인).
3. **새 메이저(6.0.0, 2026-10-09)가 나온 지 5일이고 patch가 3일 간격으로 나온다.** 버전을 정확히 고정하고(`npx expo install`이 준 값 + lockfile), 6.0.2 이후 변경 이력을 읽고 도입한다.
4. 실기기 + Play Console 계정(내부 테스트 트랙, 라이선스 테스터)이 있어야 구매/보류/환불/복원을 검증할 수 있다. 지금은 불가.

확인된 좋은 점:

- **오류와 "성공 + 빈 목록"이 구분된다.** `getAvailablePurchases`는 연결 안 됨/비정상 응답이면 throw, 정상 응답이면 배열(빈 배열 포함)을 돌려준다(2절 표, 근거 `G: helpers/Helpers.kt:23-33, 59-70`). 우리 정책 전제가 성립한다. 단 훅 `useIAP().getAvailablePurchases`는 오류를 삼켜 `void`를 돌려주므로 **쓰면 안 되고** 모듈 함수를 직접 써야 한다.
- Play Billing Library **9.1.0** 포함(요구: 2026-08-31까지 8 이상). minSdk 23(우리 24), Kotlin 2.1.20(우리 RN 0.86 기본값과 같음). 네이티브 C++ 없음(Windows 260자 경로 문제 위험 낮음).
- 매니페스트에 `com.android.vending.BILLING`(+ `INTERNET`, 이미 있음)만 추가. 우리 `blockedPermissions`(CAMERA, RECORD_AUDIO)와 충돌 없음.
- 공식 문서가 "SDK 57 / RN 0.86 is the validated baseline"이라고 명시. Expo Go 불가(개발 빌드 필요).

### 구현 전에 사람이 확인할 항목

| # | 항목 | 이유 / 방법 |
|---|---|---|
| H1 | `npm view expo-iap versions`에 6.0.2 이상이 있는지, 없으면 6.0.1 + 4-2절 우회책으로 갈지 결정 | 6.0.1 acknowledge 실패 은폐 (위 1번). 릴리스 노트에는 6.0.2가 있으나 npm에는 없었다(불일치, 원인 미확인) |
| H2 | **오프라인 동작 실측**: 프리미엄 구매 계정 기기에서 비행기 모드로 앱 시작 -> `getAvailablePurchases`가 reject인지, 구매 목록(캐시)인지, 빈 배열인지 | 빈 배열이 오면 정책(오프라인에서 해제 금지)이 깨진다. 공식 문서에 기술 없음(Play integrate 문서에 캐시/오프라인 언급 없음, BillingClient 레퍼런스에도 없음) |
| H3 | Play Console: 앱 생성, 상품(일회성 1개) 등록, 내부 테스트 트랙 업로드, 라이선스 테스터 등록. 상품 ID가 `kbfit_premium`(`types.ts:42` 임시값)과 일치하는지 | 계정 필요. 실제 ID가 바뀌면 상수만 바꾼다 |
| H4 | **`applicationId`가 `com.example.kbfit`(`app.json`)**: Play에 올릴 실제 패키지명 확정 | `com.example.*`는 Play가 거부한다고 알려져 있으나 공식 문서로 확인하지 못했다(미확인). 개발 빌드가 Play 테스트 트랙 빌드와 같은 패키지/서명이어야 결제 테스트가 된다 |
| H5 | 라이브러리 추가 후 Gradle 의존성 해석과 병합 매니페스트 확인 | `openiap-google`이 androidx.compose 1.11.4, lifecycle 2.10.0, androidx.core 1.18.0, coroutines 1.11.0, kotlin-stdlib 2.2.0을 끌어온다(`maven/openiap-google-4.0.1.pom`). 우리 Kotlin은 2.1.20이다. expo-iap 자체는 `-Xskip-metadata-version-check`로 컴파일한다(`E: android/build.gradle:107`). `gradlew :app:tasks` 후 `app:dependencies`, 병합 매니페스트에 BILLING 권한이 들어갔는지, APK 크기 증가 확인 |
| H6 | 위 어댑터의 매핑을 실제 Play 응답으로 검증: 성공/취소/보류/이미 보유/환불 후 notOwned/네트워크 오류 | 계정 필요. 가짜 구현으로는 앱 쪽 로직만 검증된다(data.md 3-4) |
| H7 | `BillingService`에 "구매가 나중에 확정됨" 통지 경로를 추가할지(5절) | 인터페이스 변경이므로 사람 결정 |
| H8 | `app.json`에 `expo-iap` 플러그인을 넣고 `android.store: "play"`로 고정할지 | 3절. 플러그인은 `prebuild` 때 `node_modules/expo-iap/expo-module.config.json`을 직접 고쳐 쓸 수 있다(부작용) |

---

## 1. API (상품 조회, 구매, 결과 표현, 일회성 지정, 보유 조회, 오프라인)

모두 `import { ... } from 'expo-iap'`의 **모듈 함수**다(훅 `useIAP`은 쓰지 않는다. 이유는 아래 "보유 조회").

### 1-1. 연결

- `initConnection(config?) : Promise<boolean>` (`E: src/index.ts:546`). 네이티브는 이미 준비된 클라이언트면 즉시 `true`(`G: OpenIapModule.kt:581`), 실패하면 reject(`E: ExpoIapModule.kt:199-209`). 다른 모든 호출은 연결 전이면 `NotPrepared`로 throw한다(`G: OpenIapModule.kt:890`, `Helpers.kt:28,42`).
- `BillingClient` 생성 시 `enablePendingPurchases(...enableOneTimeProducts())`를 호출하고 `enableAutoServiceReconnection`을 리플렉션으로 켠다(`G: OpenIapModule.kt:2797-2803, 2972`). 공식 문서는 일회성 상품에서 보류 구매 지원이 필수라고 한다(https://developer.android.com/google/play/billing/integrate).
- `endConnection()`은 대기 중인 구매 promise를 모두 reject한다(`E: PromiseUtils.kt:36-41`). 구매 중에 부르지 않는다.

### 1-2. 상품 조회와 현지화 가격 문자열

- `fetchProducts({ skus: [id], type: 'in-app' }) : Promise<Product[]>` (`E: src/index.ts:628`). `type`을 생략해도 `'in-app'`(`index.ts:214-232`).
- 가격 문자열은 `Product.displayPrice`다(`E: src/types.ts:1041`). 네이티브에서 Play `ProductDetails`의 `formattedPrice`를 그대로 넣는다(`G: utils/BillingConverters.kt:240,273` 부근). 앱이 숫자 가격을 만들 필요 없고, `price`(숫자)는 쓰지 않는다. data.md 3-6 "Play가 준 문자열 그대로"와 일치.
- **문서와 소스가 어긋나는 곳**: JS 주석은 "알 수 없는 SKU는 결과에서 빠진다"라고 하지만(`E: index.ts:~618`), 4.0.1 네이티브는 못 찾은 SKU에 **빈 자리표시 객체**를 만든다(`displayPrice: ""`, `productStatusAndroid: 'not-found'`, `G: BillingConverters.kt:41-56`, `OpenIapModule.kt:835-844`). 그래서 **`displayPrice`가 빈 문자열이거나 `productStatusAndroid !== 'ok'`이면 미등록/사용 불가**로 취급해야 한다(소스 근거. 기기 확인은 미확인).
- 오류는 throw(`invokeNativeWithPurchaseError`, `E: index.ts:573-604`)이며 `error.code`는 `ErrorCode` 문자열(`E: types.ts:491-528`).

### 1-3. 구매 시작과 일회성 상품 타입

- `requestPurchase({ type: 'in-app', request: { google: { skus: [id] }, apple: { sku: id } } }) : Promise<Purchase[]>` (`E: src/index.ts:984-1120`). **`type: 'in-app'`이 일회성**이고(`'subs'`는 구독), 기본값이다. 소비/비소비 구분은 구매 때가 아니라 완료 때 `finishTransaction({isConsumable})`로 한다(2절).
- `requestPurchase`는 내부에서 `queryProductDetailsAsync`를 먼저 호출한다(`G: OpenIapModule.kt:2030-2056`). 따라서 `fetchProducts`를 먼저 부르지 않아도 되지만, 가격 화면을 위해 어차피 부른다.
- 요청 결과가 **return 값이 아니라 이벤트**라는 JS 주석(`E: index.ts:960-963`)은 iOS 중심 설명이다. Android 네이티브는 대기 중인 promise를 이벤트와 같은 시점에 resolve/reject한다(`E: ExpoIapModule.kt:384-465`, `ExpoIapHelper.kt:252-274, 380-386`). 그래도 **다른 경로(보류 후 승인 등)로 들어오는 구매**는 `purchaseUpdatedListener` 이벤트로만 오므로 리스너가 필요하다(5절).

### 1-4. 구매 결과 표현 (Android 실제 동작, 소스 근거)

| 상황 | 라이브러리가 하는 일 | 근거 |
|---|---|---|
| 성공 | promise가 `Purchase[]`로 resolve(`purchaseState: 'purchased'`, `isAcknowledgedAndroid: false`). 같은 구매가 `purchaseUpdatedListener`로도 전달됨 | `G: OpenIapModule.kt:2521-2625` |
| **보류(pending)** | 같은 경로로 resolve되며 `purchaseState: 'pending'`. **오류가 아니다.** `PurchaseState = 'pending' \| 'purchased' \| 'unknown'` | `G: BillingConverters.kt:350-354`, `E: types.ts:1405` |
| 사용자 취소 | 오류 이벤트(`user-cancelled`) 발행 -> 대기 promise를 **reject**. (네이티브 콜백은 빈 목록으로 resolve되지만 이미 reject된 뒤라 무시됨) | `G: OpenIapModule.kt:2643-2655`, `E: ExpoIapHelper.kt:380-386`, `PromiseUtils.kt:31-39` |
| 이미 보유 | `ITEM_ALREADY_OWNED` -> 라이브러리가 보유 목록을 조회해 맞는 구매를 찾으면 **성공으로 resolve**, 못 찾으면 `already-owned`로 reject | `G: OpenIapModule.kt:2656-2675, 2449-2519` |
| 네트워크/서비스 오류 | `network-error`/`service-unavailable`/`service-disconnected`/`service-error` 계열로 reject. 모호한 오류(`NETWORK_ERROR, SERVICE_*, ERROR`)는 먼저 보유 조회로 실제 구매 여부를 복구하려 한다 | `G: OpenIapModule.kt:2676-2698` |
| 그 밖 | 해당 오류 코드로 reject | `G: OpenIapModule.kt:2699-2712` |
| 빈 배열로 resolve(throw 없음) | 정상 흐름에서는 드물다(오류 이벤트 방출 실패 등). **의미가 불명이므로 오류로 취급** | `E: ExpoIapModule.kt:458-463` 부근 |

`ErrorCode` 목록은 `E: src/types.ts:491-528`. 취소 판별 보조 함수 `isUserCancelledError(error)`가 있다(`E: src/utils/errorMapping.ts:424`, `index.ts:1446-1453`에서 export).

### 1-5. 보유 구매 조회와 "성공+빈 목록" vs "오류" 구분 (우리 환불 해제 정책의 전제)

`getAvailablePurchases(options?) : Promise<Purchase[]>` (`E: src/index.ts:733-792`, 주석 `@throws When the platform query fails` 721행).

| 사례 | 결과 | 근거 |
|---|---|---|
| 정상 응답, 보유 없음 | **`[]` 로 resolve** | `G: Helpers.kt:60-66`(OK일 때만 목록 변환) |
| Billing 응답 코드가 OK가 아님(네트워크 오류, 서비스 불가, 연결 끊김, 기타) | **reject** (`operation.fail(result.toOpenIapError())`) | `G: Helpers.kt:67-69` |
| 연결 전/끊김 (`isReady == false`, 클라이언트 null) | **reject** (`NotPrepared`) | `G: OpenIapModule.kt:956-960`, `Helpers.kt:28,42` |
| 구독 조회만 실패하고 일회성 조회는 성공 | 전체 reject(두 번 조회하며 하나라도 실패하면 throw) | `G: Helpers.kt:23-33` |
| 네이티브가 예외 | `promise.reject(code, message)` -> JS throw | `E: ExpoIapModule.kt:314-317` |

즉 **오류와 빈 목록은 구분된다**(throw vs `[]`). 이 구분이 우리 `OwnedResult`의 `error` vs `notOwned` 정책의 전제이며, 소스상 성립한다.

주의:

- `useIAP().getAvailablePurchases()`는 `Promise<void>`를 돌려주고 실패는 `onError` 콜백으로만 간다(`E: src/useIAP.ts:99, 140-144`). **빈 결과와 오류를 호출 결과로 구분할 수 없으므로 사용 금지.** 모듈 함수를 직접 쓴다.
- `restorePurchases()`도 `Promise<void>`이고 내부에서 조회 후 결과를 버린다(`E: index.ts:1257-1264`, `utils/restorePurchases.ts`). **복원은 `restorePurchases()`가 아니라 `getAvailablePurchases()`로 구현한다.**
- 같은 모노레포의 godot-iap은 오류를 빈 배열로 삼키는 결함이 있었다(https://github.com/hyodotdev/openiap/issues/270, 2026-08-03 종료). expo-iap에는 해당하지 않는다(위 소스로 확인). 그래도 **업그레이드마다 이 구분을 단위 테스트/실기기로 재확인**해야 하는 종류의 위험이다.
- 반환 항목: `productId`, `purchaseState`, `isAcknowledgedAndroid`, `purchaseToken`, `store`(`E: types.ts:1218-1270`). 다른 상품이 섞일 수 있으니 `productId`(와 `ids`)로 걸러야 한다.
- **오프라인 동작은 미확인.** 공식 integrate 문서와 BillingClient 레퍼런스 어디에도 `queryPurchasesAsync`의 캐시/오프라인 동작 기술이 없었다. 공식 오류 문서(https://developer.android.com/google/play/billing/errors)는 네트워크 문제를 `NETWORK_ERROR`/`SERVICE_UNAVAILABLE`로 설명하지만 "오프라인에서 조회하면 항상 이 코드가 온다"고는 하지 않는다. 실측 전에는 "오프라인에서 reject된다"를 가정하지 않는다(H2).
- `initConnection`이 오프라인에서 성공하는지도 미확인.

---

## 2. 승인(acknowledge) / finishTransaction

| 항목 | 내용 | 근거 |
|---|---|---|
| 비소모성 완료 방법 | `finishTransaction({ purchase, isConsumable: false })` -> Android에서 `acknowledgePurchase` 호출. `isConsumable` 생략 시 `false`(`?? false`)이므로 기본값이 안전 | `E: src/index.ts:1213-1250`, `G: OpenIapModule.kt:2104-2134` |
| **비소모성에 consume 금지** | `isConsumable: true`면 `consumeAsync`가 호출되어 구매가 소멸하고 다시 살 수 있게 된다. 우리 상품에 **절대 true를 쓰지 않는다**(`consumePurchaseAndroid`도 호출 금지). 공식: 소비형만 consume, 비소비형은 acknowledge만 | `G: OpenIapModule.kt:2112-2118`, https://developer.android.com/google/play/billing/integrate |
| 기한 | **3일.** 공식: "must be done within three days so that the purchase isn't automatically refunded and entitlement revoked". 보류였다면 3일 창은 PENDING -> PURCHASED로 바뀔 때 시작. 라이브러리 주석도 같은 내용 | 위 URL, `E: index.ts:1208-1209`, `C: store/OpenIapStore.kt:503` |
| 승인 전 확인 | 공식: 승인 전 이미 승인됐는지 `isAcknowledged`로 확인. JS에서는 `purchase.isAcknowledgedAndroid` | 위 URL, `E: types.ts:1226` |
| 보류 구매 | `purchaseState === 'purchased'`일 때만 승인/권한 부여. 공식: "grant entitlement only when the state is PURCHASED" | 위 URL |
| 라이브러리는 자동 승인하지 않는다 | 소스에서 승인 호출은 `finishTransaction`/`acknowledgePurchaseAndroid` 두 곳뿐 | `G: OpenIapModule.kt:2104-2150`(grep) |
| **6.0.1의 결함** | `acknowledgePurchaseAndroid`가 실패(`false`)해도 네이티브가 `{responseCode: 0}`을 돌려주고 JS는 `true`로 읽는다. `finishTransaction`은 반환값을 보지도 않는다. 즉 **승인 실패가 오류로 드러나지 않는다.** 릴리스 노트: 6.0.2(2026-10-13)에서 "A refused acknowledge or consume now rejects with the store's error code in Expo" (https://openiap.dev/docs/updates/releases) | `E: ExpoIapModule.kt:528-536`, `G: OpenIapModule.kt:2138-2150`, `E: src/modules/android.ts:134-154`, `index.ts:1230-1243` |
| 필요 인자 | `purchase.purchaseToken`이 없으면 DeveloperError로 throw | `E: index.ts:1233-1240` |

data.md 3-3의 쓰기 순서("캐시 저장 -> 승인 호출 -> UI 반영, 승인 실패해도 프리미엄 부여, 다음 확인 때 재시도")는 이 라이브러리와 맞는다. 단 6.0.1에서는 "승인 실패를 안다"는 전제가 깨지므로 4-2절 규칙이 필요하다.

---

## 3. 보류(pending)와 앱 재시작 후 복구

- 보류 구매는 오류가 아니라 `purchaseState: 'pending'`인 `Purchase`로 온다(1-4절). 어댑터는 `PurchaseResult='pending'`으로 번역하고 **캐시를 쓰지 않으며 승인하지 않는다**(screens.md `purchasePending`, data.md 3-3과 일치).
- **복구 방법 = 시작/포그라운드 때 `getAvailablePurchases()`.** 공식: "call queryPurchasesAsync() in onResume to handle purchases that have transitioned to the PURCHASED state while your app was not running", 연결 직후에도 호출 권장(https://developer.android.com/google/play/billing/integrate). 우리 `EntitlementController`의 `start()`와 `verifyIfStale()`(마지막 응답이 보류였으면 포그라운드마다 재확인)이 이미 이 구조다(`P: entitlement.ts:216-225`).
- 라이브러리는 시작 시 미완료 구매를 **자동으로 다시 전달하지 않는다**(`initConnection`은 연결만 한다, `E: ExpoIapModule.kt:161-229`). 앱이 직접 조회해야 한다. 이 조회에서 미승인 구매(`purchased && isAcknowledgedAndroid !== true`)를 발견하면 승인한다(4-2절 규칙 A).
- 앱이 켜져 있는 동안 보류가 승인되면 `purchaseUpdatedListener`로 온다(`G: OpenIapModule.kt:2392-2397, deliverPurchasesIfActive`). 이 이벤트를 받는 곳이 없으면 다음 포그라운드 때까지 반영이 늦다(5절).
- 보류 구매가 `queryPurchasesAsync` 결과에 포함되는지는 공식 integrate 문서에서 명시를 확인하지 못했다(라이브러리 주석은 "pending transactions"를 포함한다고 쓴다, `E: index.ts:712-715`). 미확인(H6). 포함되지 않는다면 보류 상태는 앱 재시작 후 `notOwned`로 보이며, 이는 어차피 "프리미엄 아님"이므로 안전 방향이다.
- 3일 미승인 -> Play가 자동 환불 -> 이후 조회에서 보유가 사라진다. 이때 우리는 `notOwned`(재조회 후)로 해제한다(의도한 동작).

---

## 4. Billing Library 버전, 빌드 요구, 플러그인, 권한

### 4-1. 버전과 정책

| 항목 | 값 | 근거 |
|---|---|---|
| 포함된 Play Billing Library | **9.1.0** | `maven/openiap-google-4.0.1.pom`(`com.android.billingclient:billing:9.1.0`), expo-iap README("Play Billing 9.1.0"), `E: openiap-versions.json`(`google: 4.0.1`) |
| Play 요구 버전 | 신규 앱/업데이트는 **2026-08-31까지 8 이상**(연장 신청 시 2026-11-01). 표: 버전 7 -> 2026-08-31, 8 -> 2027-08-31, 9 -> 2028-08-31(해당 버전을 지나서 써야 하는 기한). 9.1.0은 현재 기준 충족 | https://developer.android.com/google/play/billing/deprecation-faq (페이지 날짜 2026-09-09) |
| 한계 | 위 표의 해석은 페이지가 직접 문장으로 말한 부분(8 이상)만 확정이고, 9의 기한 행은 표에서 읽은 것이다. Play Console 정책 상태 화면에서 최종 확인(사람) |
| minSdk | 라이브러리 23(`G: AAR AndroidManifest uses-sdk 23`, `E: build.gradle:69`), 우리 RN 0.86 기본 24 | `P: node_modules/react-native/gradle/libs.versions.toml` |
| compileSdk | 36 이상 요구(`E: build.gradle:68`, 문서), 우리 36 | https://openiap.dev/docs/setup/expo |
| Kotlin | Expo SDK 57은 **Kotlin 2.1.20**, 기본 툴체인이면 충분하고 명시한다면 이 값. 우리 RN 0.86 `libs.versions.toml`이 2.1.20, AGP 8.12.0 | https://openiap.dev/docs/setup/expo, `P: node_modules/react-native/gradle/libs.versions.toml` |
| JDK / AGP | expo-iap은 JVM 17 타깃. AGP 9에서도 동작하도록 Kotlin 플러그인 적용을 조건부로 한다 | `E: build.gradle:5-8, 104-108` |
| 추가 의존성(전이) | androidx.compose.runtime/ui 1.11.4, lifecycle 2.10.0, androidx.core 1.18.0, coroutines 1.11.0, gson, play integrity 1.6.0, play core-common 2.0.4, kotlin-stdlib 2.2.0 | `maven/openiap-google-4.0.1.pom` (실제 해석 결과와 APK 크기는 미확인, H5) |

### 4-2. Expo config plugin

- 플러그인 파일: `E: app.plugin.js` -> `plugin/build/withIAP.js`(소스 `E: plugin/src/withIAP.ts`). `app.json`의 `plugins`에 `"expo-iap"` 또는 `["expo-iap", { ... }]`.
- 옵션(`E: plugin/src/expoConfig.augmentation.d.ts`): `iapkitApiKey`(IAPKit 호스티드 검증, 우리는 서버/SaaS를 쓰지 않으므로 **쓰지 않는다**), `modules.onside`/`modules.horizon`/`modules.amazon`(해당 없음), `android.store`('play' 등), `android.provider`(커뮤니티 스토어), `android.horizon.appId`, `android.amazon.appstoreKey`, `ios.alternativeBilling`, `enableLocalDev`/`localPath`(개발용).
- Android에서 플러그인이 하는 일: `build.gradle` 문자열 정규화와 옛 의존성 줄 제거(`withIAP.ts:341-348`), `gradle.properties`에 `openiapStore` 고정(옵션이 있을 때만, `withIAP.ts:350-362`), Horizon 메타데이터(옵션 있을 때만). **라이브러리 의존성은 모듈이 직접 가진다**(`E: build.gradle:130-132`).
- **권장: `["expo-iap", { "android": { "store": "play" } }]`.** 이유: 옵션이 없으면 디버그 빌드에서 `adb devices`로 연결된 기기를 보고 스토어 변형을 고른다(`E: android/openiap-store.gradle`, `openIapDeviceStore`). 에뮬레이터는 'play'로 판정되겠지만 연결 상태에 따라 달라지는 빌드는 피하는 편이 안전하다. 고정은 `gradle.properties`에 `openiapStore=play`를 남긴다(생성 파일).
- 부작용(주의): 플러그인이 `syncAutolinking`으로 **`node_modules/expo-iap/expo-module.config.json`을 직접 다시 쓸 수 있다**(`withIAP.ts:420-559`). 기본(Onside 미사용) 상태에서는 현재 값과 같아 쓰기가 없을 가능성이 높으나 미확인. `npm ci`가 되돌리므로 치명적이지는 않다.
- 플러그인 없이도 Android 오토링킹으로 동작할 수 있는지는 확인하지 못했다(미확인). 문서는 플러그인 사용을 전제한다.
- `expo-build-properties`는 현재 의존성에 없다. Kotlin을 기본 툴체인에 맡기면 추가할 필요가 없다(문서: "default toolchain is sufficient").

### 4-3. 매니페스트 권한

- 라이브러리 `AndroidManifest.xml`: `<uses-permission android:name="com.android.vending.BILLING"/>` (`E: android/src/main/AndroidManifest.xml`). `openiap-google` AAR 매니페스트: `BILLING` + `INTERNET` + `application/meta-data dev.hyo.openiap.PROVIDER`(`maven/gaar/AndroidManifest.xml`).
- 현재 우리 병합 매니페스트(`P: android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml`)에는 `INTERNET`이 이미 있고 `BILLING`은 없다. 추가 후 `BILLING` 한 줄이 늘어난다.
- `blockedPermissions`는 CAMERA, RECORD_AUDIO만 대상이라 **충돌 없음**(`P: app.json`). 결제 라이브러리가 CAMERA/RECORD_AUDIO를 추가하는지는 소스 매니페스트에는 없었다. 병합 결과는 빌드 후 확인(CLAUDE.md 규칙, H5).

---

## 5. 새 아키텍처 / RN 0.86 / Expo 57 호환, Expo Go

| 근거 | 내용 |
|---|---|
| peerDependencies | `expo: *`, `react: *`, `react-native: *`. Amazon 두 패키지는 `peerDependenciesMeta.optional: true`라 설치 필요 없음 (`E: package.json:88-102`) |
| 개발 기준 | `expo ^57.0.12`, `expo-modules-core ^57.0.10`, `react-native 0.86.2`, `eslint-config-expo ^57.0.1` (`E: package.json devDependencies`) |
| 공식 문서 | "SDK 53+", "SDK 57 / React Native 0.86 is the validated baseline" (https://openiap.dev/docs/setup/expo). 새 아키텍처는 해당 페이지에 따로 언급이 없다 |
| 구조 | Expo Modules API(`expo-module-config.json`의 `modules`). Nitro 의존 없음. 새 아키텍처 전용 코드 주석도 있다: "a Proxy throws 'native state unsupported on Proxy' on New Architecture / Hermes" -> 원시 모듈을 쓰도록 분리 (`E: src/ExpoIapModule.ts:244-246`) |
| Expo Go | **불가.** "In-app purchases require native modules that are not available in Expo Go" -> 개발 빌드 필요(같은 URL). 또 "Testing also requires a physical device." |
| import 안전성 | 네이티브 모듈은 첫 사용 때 지연 로드한다(`E: src/ExpoIapModule.ts:253-270`, `index.ts:106-112` 주석). Expo Go에서 import는 안전하고 **첫 호출에서 throw**할 것으로 보인다(소스상. 실행 확인은 안 함). 어댑터는 모든 호출을 try/catch로 감싸 `unavailable`/`error`로 번역한다 |
| 변경 이력 | https://openiap.dev/docs/updates/releases : 6.0.0(2026-10-09) / 6.0.1(10-12) / 6.0.2(10-13). 6.0.0 breaking: `openRedeemOfferCode` reject 방식, 에러 코드 전달 방식. npm 버전 목록은 `...5.8.3, 6.0.0-rc.0, 6.0.0, 6.0.1` (6.0.2 없음) |
| 우리 프로젝트 요소 | 새 아키텍처 on(`P: android/gradle.properties`), RN 0.86.3, Kotlin 2.1.20, AGP 8.12, minSdk 24. 네이티브 C++/CMake가 없어 **Windows 260자 경로 문제를 키우지 않는다**(`E: android/`에 CMake 없음) |

---

## 6. 알려진 이슈와 후보 비교

### 6-1. 이슈 트래커 (GitHub `hyodotdev/openiap`, 모노레포)

확인 방법: GitHub 검색 API(비인증)와 WebFetch. 검색 범위가 제한적이어서 **전수 조사가 아니다**.

| 이슈 | 상태 | 관련성 |
|---|---|---|
| #503 "Investigate TestFlight CHE storefront returning USD product metadata" | open | iOS. 우리는 Android 우선이라 무관 |
| #166 "Android purchases not being reported by success handler or listeners" | closed(2026-07-27) | react-native-iap 15.x 보고. 구매 이벤트 누락 계열. 리스너와 조회를 둘 다 쓰는 설계(5절 규칙)가 방어책 |
| #270 godot-iap이 조회 실패를 빈 배열로 삼킴 | closed(2026-08-03) | 다른 래퍼. expo-iap은 아님(1-5절). 이런 종류의 회귀 위험 확인용 |
| #289 Google Play purchases ... auto-voided at 301s as unacknowledged | closed(2026-08-07) | openiap-kit(서버 검증 서비스) 건. 우리는 쓰지 않음. 승인 미완료 시 환불된다는 동작 재확인 |
| 릴리스 노트의 6.0.2/4.0.2 수정 | - | 보류 구매 매칭 개선, 승인 거부가 reject로 드러남, 구매 흐름 중 보유 조회 실패 시 오류 보고. 6.0.1에는 없음 |

expo-iap Android에 열린 이슈는 검색에서 발견하지 못했다(없다는 증거는 아님).

### 6-2. 후보 비교

| 항목 | expo-iap 6.0.1 | react-native-iap 17.0.2 |
|---|---|---|
| 구조 | Expo Modules (Kotlin) | Nitro Modules (`react-native-nitro-modules >=0.36.5` 필수 peer, `RN: package.json:136-137`) |
| Expo 지원 | 공식. config plugin 있음 | README 표: **Expo Go ❌, Expo Dev Client ❌**, "Use `expo-iap` for Expo projects"(`RN: README.md:68-69, 104-106`). 문서: "Expo support ended in v15.0.0"(https://openiap.dev/docs/setup/react-native) |
| 네이티브 C++ | 없음 | 있음(`RN: android/CMakeLists.txt`, `fix-prefab.gradle`, Nitrogen 생성물) -> Windows 260자 경로 빌드 실패 위험 증가(CLAUDE.md 이슈) |
| 하부 라이브러리 | `openiap-google 4.0.1`(Billing 9.1.0) | `openiap-google 4.0.2`(`RN: openiap-versions.json`) - **같은 코어를 공유한다** |
| 추가 의존성 | 없음(전이만) | `react-native-nitro-modules`(`npx expo install`로 SDK 호환 버전이 해석되는지 미확인) |
| 일회성 API/동작 | 동일 계열(OpenIAP) | 동일 계열 |

**추천: expo-iap.** 근거: (1) 이 프로젝트는 Expo(CNG, expo-router)이고 react-native-iap은 Expo 사용을 명시적으로 제외한다. (2) Nitro/C++이 없어 260자 경로 이슈를 키우지 않는다. (3) 같은 OpenIAP 코어라 결제 동작 차이가 크지 않다. (4) `npx expo install` 규칙과 Expo config plugin 흐름에 맞다.

단점 요약: 새 메이저 직후, patch 주기가 짧음, 6.0.1에 승인 오류 은폐 결함, 문서/소스 불일치(1-2절 빈 자리표시 객체). 어댑터는 이 라이브러리의 응답을 **신뢰하지 않고 방어적으로** 해석한다.

---

## 7. `BillingService` 매핑

### 7-1. 어댑터 구조 제안 (코드가 아니라 규칙)

- 라이브러리 호출부와 **순수 매핑 함수**를 분리한다. 예: `src/lib/billing/playMapping.ts`(순수: `Purchase[]`/오류 -> `OwnedResult`, `PurchaseResult` 등)와 `play.ts`(expo-iap 호출을 주입받는 얇은 어댑터). CLAUDE.md "순수 함수 + 단위 테스트" 원칙, 그리고 `node --test`로 네이티브 없이 매핑을 검증하기 위해서다.
- 연결: 첫 호출 때 `initConnection()`을 한 번만(실패하면 캐시된 promise를 버려 다음 호출에서 재시도). `endConnection`은 호출하지 않는다(앱 수명 동안 유지, 자동 재연결이 켜져 있음).
- **모든 expo-iap 호출은 try/catch로 감싸고, throw된 값은 어떤 형태든 "오류"로 분류한다.** `error.code`는 `ErrorCode` 문자열이지만 envelope 형태/누락 가능성이 있어(`E: errorMapping.ts:274-337`), 알 수 없는 코드는 항상 오류(안전한 쪽)로 둔다.
- 허용 목록 방식: 성공/보유/취소로 판정하는 조건은 좁게(아래 표), 그 외는 모두 오류/불명으로 보낸다. `notOwned`는 가장 좁게 만든다.

### 7-2. `queryOwned(productId)` -> `OwnedResult`

| 라이브러리 응답 | 우리 `OwnedResult.result` | 비고 |
|---|---|---|
| `initConnection`이 throw/`false` | `error` | 연결 실패는 미보유가 아니다 |
| `getAvailablePurchases`가 **throw** (어떤 코드든) | `error` | 캐시 유지, 해제 금지 (entitlement.ts:180-185) |
| 반환값이 배열이 아님 / 항목 구조 이상 | `error` | |
| 배열에 `productId`(또는 `ids`)가 일치하고 `purchaseState === 'purchased'`인 항목이 하나 이상 | `owned` | 추가로 `isAcknowledgedAndroid !== true`이면 승인 시도(규칙 A). 승인 결과는 `owned` 판정에 영향 주지 않는다 |
| 일치 항목이 `pending`뿐 | `pending` | 프리미엄 아님, 캐시 쓰지 않음. 컨트롤러가 다음 포그라운드에 재확인 |
| 일치 항목이 있으나 상태가 `unknown`뿐 | `error` | 불명 상태를 미보유로 보지 않는다 |
| **배열이 정상이고 일치 항목이 없음** | `notOwned` | 유일한 `notOwned` 경로. `[]`이어도 위 모든 검사를 통과해야만 도달 |

규칙 A(승인, `owned`에서만): `finishTransaction({ purchase, isConsumable: false })`. 응답(`owned`/`restored`)을 기다리지 않고 뒤에서 수행하며 실패는 삼킨다. 6.0.2는 승인 거부를 reject로 드러내므로(상단 6.0.2 재검증 결과) 승인 뒤 재조회로 확인하는 6.0.1 우회책은 쓰지 않는다. throw/시간 초과는 잡아서 다음 `queryOwned`/시작 때 다시 시도한다(매 조회가 재시도 기회이므로 별도 저장 불필요, data.md 3-1과 일치). 같은 토큰의 승인이 겹치면 하나로 합치고, 승인에 성공한 토큰은 다시 승인하지 않는다. **`isConsumable: true`/`consumePurchaseAndroid`는 코드에 존재하지 않게 한다**(단위 테스트로 보장).

### 7-3. `restore(productId)` -> `RestoreResult`

| 라이브러리 응답 | 결과 |
|---|---|
| `getAvailablePurchases` throw / 연결 실패 / 구조 이상 | `error` |
| `purchased` 항목 있음 | `restored` (규칙 A 승인 포함) |
| 일치 항목 없음(정상 빈 결과) | `none` |
| `pending`만 있음 | `none` (프리미엄을 주지 않는다. 문구가 "복원할 구매 없음"이라 사용자에게는 어색하다 -> screens.md에 보류 중 복원 시 문구가 필요하면 별도 요청) |
| `unknown`만 있음 | `error` |

`restorePurchases()`(라이브러리 함수)는 호출하지 않는다(1-5절).

### 7-4. `getProduct(productId)` -> `ProductResult`

| 라이브러리 응답 | 결과 |
|---|---|
| `fetchProducts` 성공, 일치 항목 `displayPrice` 비어 있지 않음 + `productStatusAndroid` 없음 또는 `'ok'` | `{state:'ok', localizedPrice: displayPrice}` (문자열 그대로) |
| 성공이지만 일치 항목 없음 / `displayPrice === ''` / `productStatusAndroid === 'not-found' \| 'no-offers-available' \| 'unknown'` | `{state:'unavailable', localizedPrice:null}` (상품 미등록. screens.md `priceUnavailable`) |
| throw, 코드가 `billing-unavailable` / `iap-not-available` / `feature-not-supported` / `init-connection` / `sku-not-found` / `item-unavailable`, 또는 네이티브 모듈 없음(Expo Go) | `unavailable` |
| throw, 그 외 (`network-error`, `service-*`, `not-prepared`, `unknown`, 코드 없음 등) | `error` (재시도 버튼) |

### 7-5. `purchase(productId)` -> `PurchaseResult`

| 라이브러리 응답 | 결과 | 비고 |
|---|---|---|
| resolve, 일치 항목 `purchaseState === 'purchased'` | `success` (승인 성공 후에만) | 미승인이면 `finishTransaction`을 기다린다. 실패/시간 초과면 짧은 지연 뒤 1회 재시도하고, 그래도 실패하면 `error`(구매는 끝난 상태라 토큰이 미승인으로 남고 다음 `queryOwned`가 재시도, data.md 3-3). 같은 토큰의 승인이 이미 진행 중이면 그 결과를 함께 기다린다. 컨트롤러가 `success`에 캐시를 쓴다 |
| resolve, 일치 항목 `purchaseState === 'pending'` | `pending` | |
| resolve, 빈 배열 또는 일치 항목 없음/`unknown` | `error` | 의미 불명 -> 부여하지 않는다 |
| reject, `user-cancelled` (`isUserCancelledError`) | `cancelled` | 결제 안 됨 |
| reject, `already-owned` | `queryOwned`로 **확인한 뒤**: 확인되면 `alreadyOwned`, `pending`이면 `pending`, `notOwned`/`error`이면 `error` | `alreadyOwned`는 컨트롤러가 곧바로 프리미엄 부여(entitlement.ts:238)하므로 라이브러리 오류 코드만 믿지 않고 한 번 확인한다. (라이브러리가 이미 복구를 시도해 성공으로 resolve하는 경우도 있다, 1-4절) |
| reject, `pending` / `deferred-payment` | `pending` | Android에서는 보통 안 오지만 방어 |
| reject, `billing-unavailable` / `iap-not-available` / `feature-not-supported` / `init-connection` / 네이티브 모듈 없음 | `unavailable` (screens.md `billingUnavailable`) | |
| reject, `sku-not-found` / `item-unavailable` | `unavailable` | 상품 미등록 |
| reject, 그 외 전부 (`network-error`, `service-*`, `developer-error`, `activity-unavailable`, `interrupted`, `unknown`, 코드 없음 ...) | `error` (`purchaseFail`, 청구됐다면 복원 안내) | 모호한 네트워크/서비스 오류 때 Play에서 실제로 결제됐을 수 있다. 라이브러리가 보유 조회로 복구를 시도하지만(1-4절) 실패할 수 있으므로 **복원 버튼 경로가 필수** |
| 구매 도중 같은 호출 재진입 | 컨트롤러가 이미 같은 promise를 공유(entitlement.ts:227-247) | 어댑터는 별도 처리 불필요 |

### 7-6. 안전 규칙 요약 (오류와 미보유를 혼동하지 않기 위해)

1. **`notOwned`는 "연결 성공 + 응답이 정상 배열 + 항목 구조가 모두 해석됨 + 일치 상품이 없음"일 때만.** 나머지는 전부 `error`/`pending`.
2. `getAvailablePurchases`의 throw는 **종류를 가리지 않고** `error`. 에러 코드로 "이건 미보유일 것"이라고 추측하는 분기를 두지 않는다.
3. 훅 `useIAP`과 `restorePurchases()`를 쓰지 않는다(오류와 빈 결과가 합쳐질 수 있음).
4. 알 수 없는 `purchaseState`, 알 수 없는 오류 코드, 예상 밖 반환 형태는 `error`.
5. 컨트롤러의 기존 안전장치(해제 전 3초 뒤 재조회, 재조회가 error면 캐시 유지, 구매/복원 세대 번호)는 그대로 유지한다. 어댑터는 추가로 **빈 배열을 믿기 전에 연결이 살아 있음을 요구**할 뿐이다.
6. **미해결 위험(H2)**: Play가 오프라인에서 캐시된 "성공 + 빈 목록"을 돌려준다면 위 규칙으로는 막을 수 없다. 실측 후, 빈 목록이 나오는 조건이 확인되면 (a) 해제에 연속 2회 조회 + 사이 간격을 늘리거나 (b) 다른 실행 세션에서 두 번 `notOwned`일 때만 해제하는 방식(저장 필드 추가 필요, data.md 개정)을 검토한다. 현재 데이터 설계(캐시 1건)는 바꾸지 않았다.
7. 미승인 구매 승인은 `owned` 판정과 독립이다(승인 실패가 프리미엄 판정을 바꾸지 않는다).

### 7-7. 구매 확정 통지(인터페이스 확장 후보, H7)

`BillingService`는 호출-응답 구조라 "앱이 켜져 있는 동안 보류 구매가 승인됨", "Play 앱에서 직접 구매" 같은 이벤트를 받을 곳이 없다. 방안: 어댑터 내부에서 `purchaseUpdatedListener`를 등록해 (1) `purchased && 미승인`이면 승인, (2) 외부에서 주입한 콜백(예: 컨트롤러의 `verify()`)을 호출한다. 콜백 주입은 `createPlayBilling(...)` 인자 추가로 가능하며 `BillingService` 인터페이스 자체는 바꾸지 않아도 된다. 이벤트를 안 받아도 다음 포그라운드 때 조회로 반영되므로 필수는 아니다(UX 지연만 생긴다).

---

## 8. 이 조사에서 확인하지 못한 것 (미확인 목록)

- 오프라인에서 `initConnection`/`getAvailablePurchases`/`fetchProducts`의 실제 결과(H2). 공식 문서에 기술 없음.
- `queryPurchasesAsync`가 보류(PENDING) 구매를 결과에 포함하는지(공식 문서 명시 미확인. 라이브러리 주석만 포함한다고 함).
- 6.0.2 이상이 npm에 있는지 / 6.0.2의 acknowledge 수정이 실제로 동작하는지(릴리스 노트만 확인, 코드는 읽지 못함).
- 의존성 해석 결과(Compose 등 전이 의존성), APK 크기, 병합 매니페스트의 최종 권한(빌드 안 함).
- Expo Go에서 첫 호출이 정확히 어떤 오류를 내는지(소스상 예상일 뿐, 실행 안 함).
- 플러그인 없이 오토링킹만으로 동작하는지, 플러그인이 `node_modules`를 실제로 수정하는지.
- `com.example.kbfit` 패키지명이 Play에서 거부되는지(H4).
- Play Console 쪽: 일회성 상품 등록 방식(신규 "one-time products" 모델의 구매 옵션 설정), 테스트 트랙/라이선스 테스터 요건, 환불 시 `queryPurchasesAsync`가 즉시 반영하는 시점.
- 이슈 트래커 전수 검색(비인증 API 및 WebFetch의 한계). react-native-iap의 Android 이슈는 비교 목적이라 읽지 않았다.
- 공식 Billing 정책에서 Billing Library 9의 요구 기한(표 해석, 4-1절).

## 9. 출처

- expo-iap 6.0.1 패키지(`npm pack`), react-native-iap 17.0.2 패키지, Maven Central `io/github/hyochan/openiap/openiap-google/4.0.1`(pom, aar, sources.jar), `openiap-core/4.0.1`(sources.jar, pom). 조사 후 임시 폴더는 프로젝트 밖(scratchpad)에 있다.
- https://developer.android.com/google/play/billing/integrate (승인 3일, consume vs acknowledge, 보류, onResume 조회)
- https://developer.android.com/google/play/billing/errors (BillingResponseCode 처리)
- https://developer.android.com/google/play/billing/deprecation-faq (버전 요구 기한)
- https://developer.android.com/reference/com/android/billingclient/api/BillingClient (queryPurchasesAsync 문서에 캐시/오프라인 기술 없음 확인)
- https://openiap.dev/docs/setup/expo (Expo Go 불가, SDK 57 기준, Kotlin 2.1.20, 플러그인 옵션)
- https://openiap.dev/docs/setup/react-native (react-native-iap 요구사항, Expo 지원 종료)
- https://openiap.dev/docs/updates/releases (6.0.x / 4.0.x 변경 이력)
- https://github.com/hyodotdev/openiap/issues (#166, #270, #289, #503)
- 프로젝트: `src/lib/billing/types.ts`, `entitlement.ts`, `play.ts`, `docs/data.md`(3-1~3-6, 12-3), `docs/screens.md`(결제 상태 문구), `app.json`, `package.json`, `android/` 생성물.
