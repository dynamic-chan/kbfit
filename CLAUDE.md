@AGENTS.md

# KBFit — 프로젝트 하네스

## 제품
- 콘셉트: **KB 지정 압축** 유틸 (예: "100KB 이하로", 서명 20KB). 리사이즈·HEIC 변환은 부가 기능.
- 플랫폼: Android 먼저(Play Store), 이후 iOS. 시장: 글로벌 영어 + 다국어(메타데이터/UI i18n).
- 수익: 배너 + 리워드 광고 + 일회성 프리미엄(광고 제거, 일괄 처리). **결과 저장 전 강제 전면광고 금지** (경쟁앱 1~2점 리뷰 1위 불만이 광고).
- 차별점: 목표 KB 정확 맞춤(이진탐색), 압축 전 예상 용량·미리보기, 100% 온디바이스(오프라인, 서버 없음), 원본보다 커지면 경고.

## 원칙
- 모든 이미지 처리는 기기 내에서. 사진을 서버로 전송하지 않는다 (개인정보처리방침 단순화).
- 핵심 기능(KB 지정 압축)은 무료로 유지. 유료는 광고 제거·일괄 처리 등 편의 기능.
- 결제 화면은 가격과 조건을 명확히 표시 (의도치 않은 구독 청구 불만 회피). 구독보다 일회성 결제.
- 압축 알고리즘(목표 KB 탐색)은 UI와 분리된 순수 함수로 두고 단위 테스트를 작성한다.

## 구조 규칙
- 라우트: `src/app/` (Expo Router). 비라우트 코드는 `src/components`, `src/hooks`, `src/lib`.
- 압축 로직: `src/lib/compress/`. 광고: `src/lib/ads/`. 결제: `src/lib/billing/`.
- 사용자에게 보이는 문자열은 i18n 키로 (하드코딩 금지).

## 완료 기준
- `npx tsc --noEmit`, `npx expo lint` 통과 (Stop hook이 tsc를 자동 검사한다).
- 새 의존성은 `npx expo install`로만 추가.
- 비밀값(.env, 키스토어, 서비스 계정 JSON)은 읽거나 커밋하지 않는다.

## 작업 흐름 (브랜치 → 테스트 → PR)
- master에 직접 커밋하지 않는다. 기능마다 `feat/*`, `fix/*` 브랜치에서 작업한다.
- 앱 동작이 바뀌면 에뮬레이터에서 직접 실행해 확인하고 결과를 PR에 남긴다. 확인하지 못한 것은 "미확인"으로 적는다.
- `/ship` 커맨드로 검증 → 리뷰 → 커밋 → push → PR 생성까지 한다. **머지는 사용자만 한다.**
- Android SDK 위치: `D:\Android\Sdk` (`ANDROID_HOME`). JDK 17 필요. AVD 이름: `kbfit_api36`.
- 에뮬레이터 E2E: 에뮬레이터 부팅 → `CI=1 npx expo start --android`(Expo Go 자동 설치) → `npm run e2e`. 결과/스크린샷은 `e2e-results/`(git 제외).
- 스크린샷은 `adb shell screencap` 후 `adb pull`로 가져온다 (PowerShell 리다이렉트는 바이너리를 깨뜨린다). 화면에 안 보이는 요소는 uiautomator에 잡히지 않으니 스크롤한다.
- Expo Go 한계: Android 미디어 라이브러리(갤러리 저장)는 Expo Go에서 제한된다. 저장·공유는 개발 빌드로 검증한다.
- 개발 빌드(로컬): `GRADLE_USER_HOME=D:\gradle`, `JAVA_HOME`=JDK17, `ANDROID_HOME` 설정 후 `npx expo run:android --no-bundler` → Metro(`CI=1 npx expo start --port 8081`) 실행 → `npm run e2e -- -Target devbuild`. 첫 빌드는 NDK 다운로드 포함 약 50분, 이후는 증분 빌드. **10분 넘는 빌드는 분리된 프로세스로 실행**한다 (백그라운드 명령은 10분에 강제 종료되고, 그러면 NDK 설치가 깨진다).
- 에뮬레이터 키보드는 플로팅이라 BACK 키가 앱을 종료시킨다. 키보드는 ENTER로 닫는다. 재시작 직후 첫 탭은 무시될 수 있어 재시도한다.
- 권한: `app.json`의 `blockedPermissions`로 CAMERA/RECORD_AUDIO를 막는다(라이브러리 기본값이 추가함). 새 라이브러리를 추가하면 병합된 매니페스트의 권한을 확인한다.

## 서브에이전트 (.claude/agents)
- `qa-reviewer`: 변경분 리뷰 (버그, 엣지케이스, 광고/결제 UX 원칙 위반).
- `aso-writer`: 스토어 제목·설명·키워드 작성 (다국어).

## MCP
- `context7`: 라이브러리 최신 문서 조회. Expo는 AGENTS.md 규칙대로 공식 문서 우선.
