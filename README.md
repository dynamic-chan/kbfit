# KBFit

사진을 목표 파일 용량(KB)에 맞춰 줄여 주는 Android 우선 앱입니다(Expo / React Native). 모든 이미지 처리는 기기 안에서 하며 사진을 서버로 보내지 않습니다.

- 이 문서는 코드(`src/`, `app.json`, `package.json`, `scripts/`)와 `docs/*.md`를 읽고 쓴 것입니다. 실행해서 확인하지 않은 것은 "미확인"으로 적었습니다.
- 이 문서를 쓰는 동안 테스트, 빌드, 에뮬레이터 실행은 하지 않았습니다. 아래에 "통과했다"는 문장은 없습니다.

## 1. 목적

"100KB 이하로", "서명 20KB"처럼 목표 KB를 정해 압축합니다. 화질을 먼저 낮추고, 화질만으로 모자랄 때만 해상도를 줄입니다(`src/lib/compress/search.ts` 머리 주석). 1 KB는 1,000바이트로 계산합니다(`src/lib/compress/compress.ts`의 `BYTES_PER_KB`).

플랫폼은 Android 먼저입니다. iOS 빌드는 시도하지 않았고 동작은 미확인입니다(결제 플러그인도 Android `play`만 설정되어 있습니다: `app.json`).

## 2. 현재 기능 (코드에 있는 것만)

| 기능 | 내용 | 근거 |
|---|---|---|
| KB 지정 압축 | 사진 1장 선택 후 프리셋 20/50/100/200/500 KB 또는 직접 입력(정수 1~99,999 KB)으로 압축. 원본 용량·해상도, 결과 미리보기·용량·해상도를 보여 줍니다. 이미 목표 이하이면 원본 그대로 두고 안내, 못 맞추면 가장 작은 결과와 경고를 보여 줍니다. | `src/app/index.tsx`, `src/lib/targetKb.ts`, `src/components/TargetPicker.tsx` |
| 저장 / 공유 | 결과를 갤러리에 저장하거나 시스템 공유 시트로 공유. 둘 다 광고나 막는 단계 없이 무료. | `src/app/index.tsx` (`save`, `share`) |
| 일괄 처리 | 최대 20장을 같은 목표 KB로 순차 압축. "전체 저장"은 목표를 맞춘 장만 저장하고, 이미 작은 장·목표 미달 장·실패 장은 저장에서 제외합니다. 처리 중 중단 버튼은 없고, 나갈 때는 확인 대화상자가 뜹니다. | `src/app/batch.tsx`, `src/lib/batch/`, `docs/screens.md` 6-1 |
| 일괄 처리 접근 | 프리미엄이면 바로 진입. 아니면 안내 시트(`batch-gate`)에서 프리미엄 구매 또는 "광고 1편 보고 1회 체험" 중 선택. 체험권은 보상 확정 이벤트에서만 부여되고 메모리에만 있습니다. | `src/app/batch-gate.tsx`, `src/lib/batch/trial.ts`, `src/lib/batch/trialStore.ts` |
| 배너 광고 | 홈 화면 맨 아래에만, 무료이고 광고 요청이 허용되고 로드에 성공했을 때만. 키보드가 열려 있으면 숨김. 전면광고 코드는 없습니다. | `src/components/AdBanner.tsx`, `src/lib/ads/policy.ts` |
| 동의 (UMP) | 무료 사용자에 대해 앱 시작 시 Google UMP 동의 정보를 갱신하고, SDK가 허용한 뒤에만 광고 SDK를 초기화합니다. 프리미엄이면 초기화하지 않습니다. | `src/lib/ads/consent.ts`, `src/lib/ads/runtime.ts`, `src/lib/ads/native.ts` |
| 프리미엄 화면 | 일회성 결제(구독 아님) 안내, Play가 돌려준 가격 문자열 표시, 구매, 구매 복원. 상품 ID 기본값은 `kbfit_premium`. | `src/app/premium.tsx`, `src/lib/billing/types.ts`, `src/lib/billing/productId.ts` |
| Play 결제 어댑터 | `expo-iap` 6.0.2 기반 `BillingService` 구현. 가격 조회, 구매, 보유 조회, 복원, 구매 승인(acknowledge). | `src/lib/billing/play.ts`, `src/lib/billing/playPort.ts`, `src/lib/billing/playMapping.ts` |
| 설정 | 프리미엄 상태 표시, 프리미엄 받기, 구매 복원, 개인정보 선택(UMP가 필요하다고 알릴 때만 표시), 개인정보처리방침 링크(`EXPO_PUBLIC_PRIVACY_POLICY_URL`이 유효한 https URL일 때만 표시), 앱 버전. | `src/app/settings.tsx`, `src/lib/settings/settings.ts`, `src/lib/settings/config.ts` |
| 알림 줄 | 프리미엄이 적용/해제되면 홈·설정에 정보 카드를 한 번 표시(프로세스 안에서만 기억). | `src/lib/notice/`, `src/components/NoticeCard.tsx` |
| 언어 | en, ko. 기기 로케일이 `ko`로 시작하면 한국어, 아니면 영어. 선택을 저장하지 않습니다. | `src/lib/i18n.ts` |

코드에 없는 것(쓰지 않음): 압축 전 예상 용량 표시, HEIC 변환 전용 기능, 별도 리사이즈 화면, 서명 전용 기능, 분석/크래시 SDK, 로그인/계정, 서버.

## 3. 로컬 실행

사전 요구: Node.js와 npm. 단위 테스트는 `.ts` 파일을 Node가 직접 실행하므로(`import ... from './x.ts'`) 타입 제거를 지원하는 Node가 필요합니다. 필요한 최소 버전은 미확인입니다. Android 작업은 JDK 17, Android SDK(`ANDROID_HOME`), 에뮬레이터가 필요합니다(`CLAUDE.md`: SDK `D:\Android\Sdk`, AVD `kbfit_api36`).

```
npm install        # package-lock.json 있음. 릴리스 복사본 빌드에서는 npm ci
npm start          # expo start
```

### Expo Go로 되는 것 / 안 되는 것

| 항목 | Expo Go | 근거 |
|---|---|---|
| 단일 압축 화면, 목표 KB 선택, 설정 화면 표시 | 되는 것으로 보임. 압축 E2E는 Expo Go로 실행하도록 만들어져 있음(`scripts/e2e.ps1` `-Target expogo`). 이 문서 작성 중 실행은 안 함 | `CLAUDE.md`, `scripts/e2e.ps1` |
| 광고(배너, 리워드, UMP 동의) | **안 됨.** `react-native-google-mobile-ads` 네이티브 모듈이 Expo Go에 없어, 앱이 광고 기능 전체를 끈 것처럼 동작합니다(배너 없음, 광고 체험 불가). 앱의 다른 기능은 영향 없게 만들어져 있음 | `src/lib/ads/sdk.ts` 머리 주석 |
| 실제 Google Play 결제 | **안 됨.** `expo-iap`는 네이티브 모듈이라 Expo Go에서 쓸 수 없고, 로드에 실패하면 "사용 불가"로 처리합니다 | `src/lib/billing/playPort.ts` 머리 주석 |
| 갤러리 저장 | **제한됨.** Android 미디어 라이브러리는 Expo Go에서 제한되어 저장·공유는 개발 빌드로 검증합니다 | `CLAUDE.md` |
| 가짜 결제로 프리미엄 흐름 시험 | 개발 모드(`__DEV__`)이고 `EXPO_PUBLIC_BILLING_IMPL=fake`일 때만 가짜 결제를 씁니다. 시나리오 지정은 `EXPO_PUBLIC_FAKE_BILLING`(예: `'{"scenario":"success","owned":true}'`). Expo Go에서 실제로 돌려 본 적은 없음(미확인) | `src/lib/billing/entitlementStore.ts`, `src/lib/billing/select.ts`, `src/lib/billing/fake.ts` |

### 개발 빌드 (광고, 결제 모듈, 갤러리 저장 확인용)

`CLAUDE.md`에 적힌 절차입니다.

1. 환경: `GRADLE_USER_HOME=D:\gradle`, `JAVA_HOME`=JDK 17, `ANDROID_HOME` 설정.
2. `npx expo run:android --no-bundler` (네이티브 빌드. 첫 빌드는 NDK 다운로드 포함 약 50분이라고 `CLAUDE.md`에 기록되어 있습니다. 10분을 넘는 빌드는 분리된 프로세스로 실행: 백그라운드 명령은 10분에 강제 종료되어 NDK 설치가 깨집니다.)
3. Metro 실행: `CI=1 npx expo start --port 8081`.
4. 개발 빌드에서도 실제 Play 결제와 실제 광고는 계정이 없으면 확인할 수 없습니다(8절).

`android/`, `ios/`는 `app.json`에서 생성되는 폴더이고 git에 포함되지 않습니다(`.gitignore`). 손으로 고치지 않습니다.

### 릴리스 빌드 (APK/AAB)

- Windows에서 프로젝트 경로가 길면 릴리스 C++ 빌드가 `Filename longer than 260 characters`로 실패합니다(`CLAUDE.md`). 그래서 릴리스는 짧은 경로의 복사본에서 빌드합니다: `git worktree add --detach D:\k HEAD` -> `npm ci` -> `expo prebuild --clean` -> `gradlew app:assembleRelease`.
- 각 단계의 성공(특히 복사본 생성)을 확인하고 실패하면 즉시 중단해야 합니다. 확인 없이 진행하면 원본 `node_modules`를 지울 수 있습니다(`CLAUDE.md`).
- 빌드 전에 `gradlew :app:tasks`로 Gradle 설정 검사를 먼저 돌리고, 빌드 후 남은 java(Gradle/Kotlin 데몬)는 종료합니다. 남아 있으면 `node_modules`를 잠가 `npm ci`가 EBUSY로 실패합니다(`CLAUDE.md`).
- 이전에 만든 릴리스 빌드는 **debug keystore로 서명**되어 있었다고 `docs/store/release-checklist.md`에 기록되어 있습니다(해당 산출물이 현재 HEAD인지는 미확인). Play 업로드용 서명은 준비되지 않았습니다.
- **서명 키, 키스토어 비밀번호, 서비스 계정 JSON, 실제 AdMob ID 등 비밀값은 사용자가 보관합니다.** 저장소에 커밋하지 않고(`.gitignore`가 `*.jks`, `*.key`, `.env*.local` 등을 제외), 작업자나 에이전트에게 값을 넘기지 않습니다.
- AAB 빌드(`bundleRelease`) 실행 기록은 확인하지 못했습니다(미확인).

### 빌드 환경 값 (`EXPO_PUBLIC_*`)

모두 빌드 시점에 번들에 들어가는 값이며 비밀값이 아닌 것만 둡니다. 실제 값은 저장소에 두지 않습니다(커밋되지 않는 `.env*.local` 또는 EAS 환경 변수).

| 변수 | 용도 | 기본 동작 | 근거 |
|---|---|---|---|
| `EXPO_PUBLIC_ADMOB_BANNER_UNIT_ID` | 배너 광고 단위 ID | 없거나 형식이 틀리면 Google 테스트 ID | `src/lib/ads/adsEnv.ts` |
| `EXPO_PUBLIC_ADMOB_REWARDED_UNIT_ID` | 리워드 광고 단위 ID | 같음 | `src/lib/ads/adsEnv.ts` |
| `EXPO_PUBLIC_ADS_DEBUG_GEOGRAPHY` | `EEA`면 개발 모드에서 UMP 양식을 EEA로 흉내 | 릴리스(`__DEV__` false)에서는 무시 | `src/lib/ads/adsEnv.ts` |
| `EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID` | 프리미엄 상품 ID | 없거나 형식이 틀리면 `kbfit_premium` | `src/lib/billing/productId.ts` |
| `EXPO_PUBLIC_BILLING_IMPL`, `EXPO_PUBLIC_FAKE_BILLING` | 가짜 결제(개발 전용) | `fake`가 아니거나 릴리스면 항상 Play 구현 | `src/lib/billing/select.ts` |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | 설정 화면의 방침 링크 | 유효한 https URL이 아니면 링크 행을 숨김 | `src/lib/settings/config.ts` |

AdMob **앱 ID**는 환경 변수가 아니라 `app.json`에 Google 테스트 값으로 고정되어 있습니다(플러그인 옵션과 최상위 `react-native-google-mobile-ads` 키 두 곳). 실제 앱 ID를 넣는 방법은 아직 정해지지 않았습니다(미확인). 최상위 키는 `react-native-google-mobile-ads` 17.2.0의 Gradle 설정 버그 우회용이며, 라이브러리를 올리면 우회가 아직 필요한지 확인해야 합니다(`CLAUDE.md`).

## 4. 사용 방법

1. 홈에서 "사진 선택"으로 시스템 사진 선택기를 엽니다(저장소 읽기 권한을 요청하지 않는 방식).
2. 목표 용량 칩(20/50/100/200/500 KB)을 고르거나 직접 입력(숫자만, 최대 5자리)한 뒤 "압축하기".
3. 결과 미리보기와 용량을 확인하고 "갤러리에 저장" 또는 "공유".
4. 여러 장은 "일괄 압축 (최대 20장)". 프리미엄이 아니면 안내 시트가 뜨고, 구매하거나 광고 1편을 보고 1회 체험합니다. 21장 이상 고르면 앞에서부터 남은 자리만큼만 추가됩니다.
5. 우측 위 톱니 아이콘은 설정, "광고 제거"(무료일 때만 표시)는 프리미엄 화면입니다.

## 5. 파일 구조

```
src/
  app/                  Expo Router 화면 (비라우트 코드는 두지 않음)
    _layout.tsx         앱 시작 시 엔타이틀먼트, 광고, 알림 시작 + 일괄 임시 폴더 정리
    index.tsx           홈: 단일 압축, 저장, 공유, 배너
    batch.tsx           일괄 처리 (선택 -> 설정 -> 처리 중 -> 요약)
    batch-gate.tsx      일괄 처리 안내 시트 (구매 vs 광고 1편 체험)
    premium.tsx         프리미엄 구매/복원 모달
    settings.tsx        설정
  components/           AdBanner, NoticeCard, TargetPicker
  hooks/                화면이 쓰는 구독 훅 (엔타이틀먼트, 동의, 알림, 체험권, 리워드 광고 등)
  lib/
    compress/           목표 KB 이진탐색(search.ts, 순수 함수 + 테스트) / 이미지 처리 연결(compress.ts)
    batch/              일괄 세션, 러너, 저장, 임시 파일 정리, 체험권
    billing/            BillingService 인터페이스, Play 어댑터(play*.ts), 가짜 결제(fake.ts, 개발 전용), 엔타이틀먼트 컨트롤러와 캐시
    ads/                UMP 동의, 광고 SDK 지연 로더, 배너/리워드 정책, 런타임
    settings/           설정 화면 표시 규칙(순수 함수), 빌드 환경 값
    notice/             프리미엄 적용/해제 알림 스토어
    storage/            키-값 저장 인터페이스, expo-file-system 구현(fileStore.ts), 원자적 쓰기(atomicKv.ts)
    release/            출시 전 점검 규칙(checks.ts) - 다른 작업자가 추가 중
    i18n.ts, targetKb.ts
scripts/
  e2e.ps1               에뮬레이터 E2E
  make-test-image.ps1   E2E용 테스트 JPEG 생성
  release-check.mjs     `npm run release:check` 실행기 (다른 작업자가 추가 중, 이 문서 작성 시 동작은 미확인)
docs/                   scope.md, screens.md, data.md, billing-research.md, store/ (스토어 문구, 방침 초안, 체크리스트)
.claude/                에이전트 정의와 /ship 명령
```

`*.test.ts`는 대상 코드 옆에 둡니다. 네이티브 모듈을 쓰는 파일(`fileStore.ts`, `files.ts`, `native.ts`, `entitlementStore.ts` 등)은 node 단위 테스트 대상이 아니고, 로직은 주입 가능한 순수 모듈로 분리해 테스트합니다(각 파일 머리 주석).

## 6. 테스트

### 단위 테스트

```
npm test            # node --test "src/**/*.test.ts"
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
```

- 테스트 파일 수와 `test(`/`it(` 선언 수는 작성 시점에 소스를 정적으로 센 값입니다: **29개 파일, 380개 선언**(`src/**/*.test.ts`. 다른 작업자가 추가 중인 `src/lib/release/checks.test.ts`의 12개 포함). 파일이 더 추가되면 달라집니다. 반복문 안에서 여러 케이스를 만드는 선언은 1개로 셌으므로 실제 실행되는 케이스 수와 다를 수 있습니다.
- **`npm test`, `npm run typecheck`, `npm run lint`는 이 문서를 쓰면서 실행하지 않았습니다. 통과 여부는 미확인입니다.** `CLAUDE.md` 완료 기준은 `npx tsc --noEmit`과 `npx expo lint` 통과입니다.
- 순수 함수로 분리해 테스트하는 영역: 압축 탐색(`src/lib/compress/search.test.ts`), 목표 KB 검증(`targetKb.test.ts`), 결제 매핑/컨트롤러/캐시(`src/lib/billing/*.test.ts`), 광고 정책/동의/리워드(`src/lib/ads/*.test.ts`), 일괄 세션/러너/저장/정리(`src/lib/batch/*.test.ts`), 설정 규칙, 알림, 저장소, i18n.

### 에뮬레이터 E2E (`scripts/e2e.ps1`)

```
npm run e2e                         # Expo Go 대상 (기본)
npm run e2e -- -Target devbuild     # 개발 빌드 대상
```

전제:
- Android 에뮬레이터가 부팅되어 있고 `adb`를 쓸 수 있어야 합니다(`ANDROID_HOME\platform-tools\adb.exe`, 없으면 `D:\Android\Sdk\platform-tools\adb.exe`). 에뮬레이터 이름 `kbfit_api36`.
- Expo Go 대상: Expo Go 설치 + `CI=1 npx expo start --android`(Expo Go 자동 설치) 실행 중(포트 8081). 스크립트의 `-ExpoUrl` 기본값은 `exp://10.10.0.128:8081`로 고정된 개발 PC 주소이므로 환경이 다르면 `-ExpoUrl`로 바꿔야 합니다.
- 개발 빌드 대상: 개발 빌드가 설치되어 있고 Metro가 포트 8081에서 실행 중(스크립트가 `adb reverse tcp:8081 tcp:8081`을 실행). 패키지명 `com.example.kbfit`.
- 에뮬레이터 UI 언어가 영어여야 합니다. 스크립트가 영어 문구(`Choose a photo`, `Compress`, `Save to gallery` 등)로 요소를 찾습니다.
- 스크립트가 `make-test-image.ps1`로 3000x4000 JPEG를 만들어 `/sdcard/Pictures/big.jpg`로 올립니다.

검사 내용(스크립트 기준): 100KB, 20KB, 500KB 목표 달성(결과가 목표 이하이고 목표의 50% 이상), 5000KB 직접 입력 시 "이미 작음" 안내. `-Target devbuild`일 때만 갤러리 저장(새 이미지 행 생성, 용량 100,000바이트 이하)과 공유 시트 열림/복귀를 추가로 검사합니다. 결과는 `e2e-results/`(git 제외)에 `results.json`, `perf.txt`, 스크린샷으로 남고, 실패가 하나라도 있으면 종료 코드 1입니다.

**E2E가 다루지 않는 것:** 일괄 처리, 프리미엄/구매/복원 화면, 설정 화면, 광고 표시, UMP 양식. 이 문서 작성 중 E2E를 실행하지 않았으므로 현재 코드에서의 결과는 미확인입니다.

참고(`CLAUDE.md`): 에뮬레이터 키보드는 플로팅이라 BACK 키가 앱을 종료시키므로 ENTER로 닫습니다. 재시작 직후 첫 탭은 무시될 수 있습니다. 빌드 직후 PC가 바쁠 때 돌리면 ANR 대화상자가 뜰 수 있고, 스크립트는 "Wait"를 누릅니다. 스크린샷은 `adb shell screencap` 후 `adb pull`로 가져옵니다.

## 7. 데이터 저장 위치

저장하는 것(코드 기준):

| 데이터 | 위치 | 수명 | 근거 |
|---|---|---|---|
| 프리미엄 캐시 한 건: `{ v, premium: true, lastVerifiedAt, source }` | `expo-file-system`의 `Paths.document/kbfit-kv/kbfit.entitlement.v1.json` (쓰는 동안 `.json.tmp`). 구매 후에만 존재. 앱 시작 때 읽고, Play가 "성공 + 미보유"로 답하면 삭제 | 영속 (앱 삭제 시 함께 삭제되는 것이 일반적이나 기기별 동작은 미확인) | `src/lib/storage/fileStore.ts`, `src/lib/storage/atomicKv.ts`, `src/lib/billing/entitlementCache.ts` |
| 개발용 가짜 결제 상태 | 같은 폴더의 `kbfit.dev.fakeBilling.v1.json`. 개발 모드 + 가짜 요청 때만 생김 | 개발 전용 | `src/lib/billing/fake.ts`, `src/lib/billing/entitlementStore.ts` |
| 일괄 압축 결과·선택기 사본(임시) | 앱 캐시 `Paths.cache/kbfit-batch/<세션>/`. 일괄 세션을 끝낼 때와 앱 콜드 스타트 때 지움 | 임시 | `src/lib/batch/files.ts`, `src/app/_layout.tsx` |
| 사진 한 장 압축의 결과 파일 | 이미지 처리 라이브러리가 만드는 앱 캐시 파일. 앱이 직접 지우지 않음(OS의 캐시 정리나 앱 삭제 때 사라짐) | 임시 | `src/app/index.tsx`에 정리 코드 없음, `docs/data.md` 6-4 |
| 갤러리에 저장한 사진 | 사용자가 "저장"을 눌렀을 때만 기기 갤러리(`expo-media-library`). 앱은 갤러리 사진을 지우지 않음 | 사용자가 삭제 | `src/app/index.tsx`, `src/app/batch.tsx` |

메모리에만 있는 것(디스크에 쓰지 않음): 프리미엄 런타임 상태, 리워드 체험권, 일괄 세션과 항목(URI 문자열), 광고/동의 런타임 상태, 알림 상태, 가격 정보.

저장하지 않는 것: 사진 원본 보관, EXIF/위치(앱이 읽지도 저장하지도 않음. 다만 결과 JPEG에 EXIF가 남는지는 **미확인**이므로 "위치 정보가 제거된다"고 말할 수 없음), 영속 파일 경로, 구매 토큰/주문 ID/영수증, Google 계정 정보, 기기 ID, 광고 ID(앱 코드는 읽지 않음), 동의 선택 사본(UMP SDK가 자체 보관하며 저장 위치는 미확인), 마지막 목표 KB, 처리 이력/통계, 언어 선택.

네트워크: 앱 코드에 사진을 보내는 요청은 없습니다(`src`에 `fetch`/XMLHttpRequest 없음, 검색 확인). 광고 SDK(광고 요청, 동의)와 Google Play 결제는 SDK/OS가 자체 네트워크를 씁니다. 따라서 정확한 표현은 "앱이 아무 네트워크도 쓰지 않는다"가 아니라 "사진은 기기 밖으로 나가지 않는다"입니다. 압축 자체는 네트워크가 필요 없지만 비행기 모드에서 직접 실행해 본 적은 없습니다(미확인).

자동 백업: 생성된 `android/app/src/main/AndroidManifest.xml`에 `android:allowBackup="true"`가 있고 `app.json`에는 백업 설정이 없습니다. 프리미엄 캐시 파일이 Auto Backup으로 복원되는지는 실측하지 않았습니다(미확인, `docs/data.md` 3-5).

## 8. 알려진 한계 (미확인 포함)

미확인(확인하려면 계정이나 기기가 필요):

- **실제 Play 결제**: `expo-iap` 6.0.2 어댑터와 단위 테스트(`src/lib/billing/play*.test.ts`)는 있으나, 실제 구매, 취소, 보류, 환불, 복원, 구매 승인은 Play 개발자 계정, 상품 등록, 라이선스 테스터, 내부 테스트 트랙이 있어야 확인할 수 있고 아직 확인하지 않았습니다.
- **실제 AdMob**: 앱 ID와 단위 ID가 Google 테스트 값입니다(`app.json`, `src/lib/ads/adsEnv.ts`). 실제 광고 표시, 리워드 보상 확정, 실제 UMP 동의 양식(AdMob 메시지 설정 필요)은 미확인입니다. 개발 빌드에서 테스트 광고 동작을 실행해 본 결과는 이 문서에 없습니다.
- **실기기**: 에뮬레이터(API 36) 외 기기에서 실행한 기록이 없습니다. 대용량/초대형 사진의 메모리·디스크 한계, 키보드가 열렸을 때 레이아웃은 미확인입니다(`docs/screens.md` 4-2, 7).
- **오프라인에서 보유 조회**: 오프라인일 때 Play가 보유 정보를 돌려주는지 미확인입니다. 설계는 Play에 닿지 않으면(오류) 캐시를 계속 믿고, "성공 + 미보유"일 때만 해제하는 것입니다(`docs/data.md` 3-3). 실제 응답 구분은 계정이 있어야 확인됩니다.
- **환불 해제**: 앱을 열어 Play에 닿을 때만 해제됩니다. 서버가 없어 즉시/푸시식 해제는 불가능합니다(`docs/data.md` 3-4).
- **EXIF/위치 정보**: 결과 JPEG에 남는지 미확인.
- **권한**: 생성된 매니페스트에 `SYSTEM_ALERT_WINDOW`가 있습니다(`android/app/src/main/AndroidManifest.xml` 7행). 이 앱 코드에는 필요한 기능이 없고 `app.json`의 `blockedPermissions`는 `CAMERA`, `RECORD_AUDIO`만 막습니다. 최종 AAB의 병합 매니페스트는 확인하지 않았습니다.
- **iOS**: 미확인.
- **E2E 범위**: 6절 E2E 항목에 적은 대로 단일 압축과(개발 빌드에서) 저장/공유만 자동화되어 있고, 이 문서 작성 시 실행하지 않았습니다.
- 에뮬레이터 E2E 스크립트는 영어 UI와 고정된 개발 PC 주소(`-ExpoUrl` 기본값)를 가정합니다.
- 목표 KB 값이 매우 작으면(해상도 하한 `MIN_SCALE=0.05`, 화질 하한 `MIN_QUALITY=0.3`) 맞추지 못하고 가장 작은 결과를 돌려줍니다(`docs/data.md` 7-2).

현재 상태에서 출시할 수 없는 이유(자세한 표는 `docs/store/release-checklist.md`): 임시 패키지명 `com.example.kbfit`, 테스트 광고 ID, debug 서명, 개인정보처리방침 URL 없음, 아이콘이 Expo 기본 템플릿으로 보임, 스토어 에셋 없음, 계정 없음.

## 9. 출시 전 해야 할 일

`docs/store/release-checklist.md`를 보세요. 이 문서가 출시 차단 항목, 담당(사용자/코드), 사람이 직접 해야 할 순서, 릴리스 빌드 점검 명령을 가지고 있습니다. 관련 문서: `docs/store/listing-en.md`, `docs/store/listing-ko.md`(스토어 문구 초안), `docs/store/privacy-policy-draft.md`(방침 초안, 법률 검토 안 됨), `docs/store/data-safety-checklist.md`(데이터 보안 양식 후보).

`npm run release:check`는 다른 작업자가 만드는 중입니다. `package.json`에 스크립트와 `scripts/release-check.mjs`가 있는 것은 확인했으나 이 문서 작성 시 실행하지 않았고 동작과 검사 항목은 미확인입니다.

## 10. 다음 작업 (우선순위)

1. **계정과 출시 차단 설정을 채우기(사용자 + 코드).** 사용자: Play 개발자 계정과 결제 프로필, AdMob 계정과 앱/광고 단위, 업로드 서명 키 생성·보관, 최종 패키지명 결정, 대상 연령 결정. 코드: 실제 AdMob 앱 ID 주입 방식, 패키지명 반영, 서명 연결, `SYSTEM_ALERT_WINDOW` 차단, AAB 빌드. 이것이 없으면 아래 2, 3을 할 수 없습니다.
2. **내부 테스트 트랙에서 결제와 광고를 실제로 검증하기.** Play 상품(일회성, 비소모성) 등록, 라이선스 테스터로 구매/취소/보류/복원/환불, 실제 광고 ID로 배너·리워드·UMP 동의, 실기기 확인. 확인한 것만 체크하고 확인 못 한 것은 "미확인"으로 남깁니다. `npm run release:check`와 릴리스 번들 검색(`docs/store/release-checklist.md` 4절)도 이때 최종 빌드로 다시 실행합니다.
3. **공개 문서와 에셋 마무리.** 개인정보처리방침을 공개 URL에 호스팅하고 `EXPO_PUBLIC_PRIVACY_POLICY_URL`로 앱에 연결, 데이터 보안 양식과 방침의 광고 SDK 항목을 공식 문서로 확인해 채우기, 아이콘·스크린샷·피처 그래픽 제작, 스토어 문구의 `[contact email]` 빈칸 채우기. 여유가 있으면 일괄 처리/프리미엄/설정 흐름의 E2E도 추가합니다(현재 자동화 범위 밖).
