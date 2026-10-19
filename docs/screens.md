# KBFit 수익화 첫 버전 — 화면 설계 (screens)

- 입력 문서: `docs/scope.md` (개정 1), `docs/data.md`, `CLAUDE.md`, 현재 코드 `src/app/index.tsx`, `src/lib/i18n.ts`
- 이 문서에는 코드가 없다. 화면/상태/문구만 정한다. 저장 위치·필드·검증은 `docs/data.md`(data-architect)가 정한 것을 따른다.
- 개정 2: 사용자가 D1, D3, D4, D5, D6을 확정했고(6절), data.md와 어긋난 4건(목표 KB 문구, 환불 해제 안내, 시트 열린 중 Play 확인, 보류 구매 완료 안내)을 반영했다. 바뀐 곳은 본문에 "개정 2"로 표시했다.
- 용어 (data.md와 같은 말을 쓴다):
  - **프리미엄 상태** = data.md `status`(`loading` / `free` / `premium`). 확인 근거 `basis`는 `cache` / `play` / `none` / `unverified`.
  - **체험권** = data.md `trialCredits`(0 또는 1, 세션 메모리, 앱 종료 시 소멸). 이 문서의 옛 표현 "엔타이틀먼트"는 "프리미엄 상태 또는 체험권"을 합쳐 부르는 말로만 쓴다.
  - **Play 확인** = 앱이 Google Play에 보유 여부를 묻는 것. 결과는 **보유**(owned) / **미보유**(notOwned, 성공 응답) / **보류**(pending) / **오류**(error)로 구분한다. "미보유"와 "오류"는 다르다(오류면 캐시 유지).

## 0. scope.md 가정에 의존하는 부분 (가정이 바뀌면 이 표의 화면을 다시 쓴다)

| 가정 | 의존하는 화면/상태 | 이 설계가 둔 전제 |
|---|---|---|
| **A7 (리워드 체험 세부)** | 일괄 처리 안내 시트(G), 일괄 처리 화면(B)의 체험 배지·요약 안내·나가기 확인 | (a) 광고 1편 = 일괄 처리 1회, 최대 20장, 전체 저장 포함. (b) 체험권은 B에서 "압축"을 누르는 순간 소모. 그 전에 B를 나가도 앱이 켜져 있는 동안은 유지(다시 누르면 광고 없이 B로 진입). 앱 종료 시 소멸. (c) 시청 횟수 제한 없음 = 안내 시트를 다시 열면 광고를 또 볼 수 있다. (d) 광고 로드 실패 시 체험권 없음, 안내만. (e) 체험으로 실행한 뒤 "다시 처리"를 누르면 체험권이 없으므로 G가 다시 뜬다. 체험권 소모 후 처리를 중간에 중단해도 체험권은 돌려주지 않는다(확정 D4). |
| **A1 / A2 (동의)** | 홈 배너 노출 조건, 설정 화면의 "개인정보 선택" 행, G의 광고 불가 안내 | UMP는 첫 실행 때 SDK가 필요 여부를 판단한다. 동의 결정 전에는 광고(배너·리워드) 요청을 하지 않는다. 거부해도 비맞춤 광고는 나온다(차단하지 않음). "개인정보 선택" 행은 UMP가 재설정이 필요하다고 알릴 때만 보인다(확정 D6). |
| **A3 (개인정보 문구)** | 홈 하단 `privacy` 문구 | 기존 "Everything happens on your device"는 광고 SDK 사실과 모순될 수 있어 "사진은 기기 안에서만 처리"로 한정한 문구로 교체(5절 표). |
| **A4 (구매 복원 = Play 계정)** | 프리미엄 시트(P), 설정(S)의 "구매 복원" | 로그인 화면 없음. 복원 버튼은 P와 S 두 곳에만 둔다. |
| **A6 (en + ko)** | 5절 문구 표 | en/ko만 제안한다. |
| **A8 (가격 = Play 응답)** | P의 가격 표시 | 가격은 문구 키가 아니라 Play 응답 문자열을 그대로 표시한다. 앱에 숫자 가격을 넣지 않는다. |
| 계정 필요(미확인) | P의 성공/취소/보류, 홈 배너 소멸(실구매), 복원, 환불 해제, 보류 완료 | 계정 전에는 화면 상태를 정의만 하고 실동작은 "미확인(계정 필요)". |

## 1. 화면 목록과 이동 순서

| 코드 | 화면 | 라우트(제안) | 형태 | 신규/변경 |
|---|---|---|---|---|
| H | 홈 (단일 압축) | `/` (`src/app/index.tsx`) | 기본 화면 | **변경**: 헤더, 일괄 처리 진입, 알림 줄, 배너 추가 |
| S | 설정 | `/settings` | push (뒤로가기) | 신규 |
| P | 프리미엄 안내/구매 | `/premium` | 모달(아래에서 올라옴) | 신규 |
| G | 일괄 처리 안내 (구매 vs 광고 체험) | `/batch-gate` | 모달(작은 시트) | 신규 |
| B | 일괄 처리 | `/batch` | push | 신규 (선택 → 처리 중 → 요약 한 화면의 단계) |
| C | 동의 양식 | (앱이 만들지 않음) | Google UMP가 띄우는 시스템 양식 | 문구/디자인은 SDK 것을 쓴다 |

이동 (괄호는 조건):

```
앱 시작 -> H  (동의 확인은 H 위에서 백그라운드로. 필요하면 C가 H 위에 뜸. H 자체는 막지 않음)

H -- 헤더 [광고 제거](무료만) --> P -- 닫기/뒤로 --> H
H -- 헤더 [설정 아이콘] --> S
H -- [일괄 압축] -- 프리미엄 또는 체험권 있음 --> B
                  -- 둘 다 없음 --------------> G
G -- [프리미엄 구매] --> P (G를 닫고 P로 교체. 구매 성공하면 P 닫히고 B로 이동)
G -- [광고 1편 보고 1회 체험] -- 보상 확정 --> G 닫히고 B로 이동 (체험권 부여)
G -- [나중에]/바깥 탭/뒤로 --> H
S -- [프리미엄 구매](무료만) --> P
S -- [구매 복원] --> S에서 결과 표시 (화면 이동 없음)
S -- [개인정보 선택](UMP가 필요하다고 할 때만) --> C(재설정 양식) --> S
B -- 뒤로 --> (저장 안 한 결과나 처리 중이면 확인 대화상자) --> H
B -- [완료] --> H

[개정 2] P 또는 G가 열려 있는 동안 Play 확인이 '보유'로 끝나면 -> 시트를 닫고 B로 이동 (2-3, 2-4의 규칙)
[개정 2] Play 확인 결과로 프리미엄 상태가 바뀌면(화면 이동 없음) -> H 또는 S의 알림 줄에 `premiumUnlocked`(승격) / `premiumRevoked`(해제)
```

원칙:
- 앱이 먼저 P, G를 띄우지 않는다. 사용자가 "광고 제거", "일괄 압축", "프리미엄 구매"를 눌렀을 때만 열린다. (아래 개정 2 규칙은 이미 열려 있는 시트를 **닫는** 방향만 있고, 새로 여는 일은 없다.)
- 리워드 광고는 G의 "광고 1편 보고 1회 체험"을 눌렀을 때만 뜬다. H의 단일 압축/저장/공유 어디에도 리워드/전면광고가 없다.
- 전면광고 없음. 배너는 **H에만** 있다 (S, P, G, B에는 배너 없음. 확정 D3).
- 안드로이드 하드웨어 뒤로가기: P/G는 닫힘, S/B는 이전 화면. B에서 처리 중이거나 저장 안 한 결과가 있으면 확인 대화상자.

## 2. 화면별 설계

### 2-1. H. 홈 (현재 화면에 추가되는 것)

현재 구성은 유지한다: 제목, 부제, 사진 선택, 미리보기/원본 정보, 목표 KB 칩 5개 + 직접 입력, 압축하기, 결과(미리보기, 용량, 저장, 공유), `privacy` 문구. 아래가 추가/변경.

추가/변경 목록:
1. **헤더 행**(제목 줄): 왼쪽 `KBFit` 제목. 오른쪽에 [광고 제거] 텍스트 버튼(무료일 때만)과 설정 아이콘 버튼(48dp 터치 영역, 접근성 라벨 `settings`).
2. **일괄 압축 진입 버튼**: 보조(윤곽선) 버튼 `batchEntry`. 무료이고 체험권이 없을 때 오른쪽에 `premiumTag` 배지. 위치는 스크롤 본문의 끝쪽(결과 영역 아래, `privacy` 문구 위). 빈 상태에서는 본문이 짧아 첫 화면에 같이 보인다.
3. **배너**: 스크롤 영역 밖, 화면 맨 아래 고정. 무료일 때만. 조건과 위치는 3절.
4. **주 버튼 정리**: 사진을 고른 뒤에는 "다른 사진 선택"을 보조(윤곽선) 스타일로 내리고, 주(채움) 버튼은 `compress` 하나만 남긴다. 현재는 두 버튼이 모두 채움 스타일이라 어느 것이 주 동작인지 불분명하다.
5. **미리보기 높이 축소**: 220dp -> 약 140dp. 360x640dp에서 사진 선택 후 목표 선택과 압축 버튼이 한 번 스크롤 이내에 닿게 한다 (실기기/에뮬레이터 확인 전까지 **미확인**).
6. **`privacy` 문구 교체**(A3).
7. **압축 성공 후 결과 영역이 보이도록 자동 스크롤**: 저장/공유 버튼을 찾으러 스크롤하지 않게 한다.
8. **[개정 2] 직접 입력 필드를 숫자 전용으로**: 숫자 키패드, 숫자 이외 문자는 입력/붙여넣기에서 제거, 최대 5자리(data.md 7-2). 소수점 입력 불가.
9. **[개정 2] 알림 줄(notice slot)**: 헤더 바로 아래에 정보 톤 카드 한 줄(필요하면 2~3줄 줄바꿈) + 오른쪽 닫기 버튼(`close`, 48dp). 한 번에 하나만 보이고, 새 알림이 오면 이전 것을 대체한다. 사용자가 닫을 때까지 남고 자동으로 사라지지 않는다. 앱 프로세스 안에서만 기억한다(저장 없음, data.md의 "영속 키 1개" 원칙 유지): 닫으면 같은 사건으로는 다시 뜨지 않는다. 사용하는 알림은 `premiumUnlocked`, `premiumRevoked` 두 가지뿐이다(상태 표 참고).
   - 레이아웃이 밀려 오탭하지 않도록, 사용자가 직접 입력 중(키보드 열림)이거나 압축 중이면 그 동작이 끝난 뒤에 삽입한다.

입력 -> 버튼 -> 성공 결과:

| 입력 | 버튼 | 성공 결과 |
|---|---|---|
| (없음) | `pick` 사진 선택 (빈 상태의 주 버튼) | 시스템 사진 선택기 -> 미리보기 + 원본 용량/해상도 표시, 목표 선택 영역 등장 |
| 프리셋 칩(20/50/100/200/500) 또는 직접 입력 KB(정수 1~99,999) | `compress` 압축하기 (주 버튼) | 결과 미리보기 + 용량. 목표 달성이면 `hit` 표시. 이미 작으면 `alreadySmall` 안내만(저장/공유 숨김). 못 맞추면 `cannotReach` 경고 + 가장 작은 결과 |
| 결과 | `save` 갤러리에 저장 | `saved` 메시지(초록). 광고/막는 단계 없음 |
| 결과 | `share` 공유 | 시스템 공유 시트 |
| (없음) | 헤더 [광고 제거] / 설정 아이콘 / `batchEntry` | 각각 P / S / (B 또는 G)로 이동 |

H 상태:

| 상태 | 표시 | 문구 키 |
|---|---|---|
| 빈 (사진 없음) | 제목, 부제, 주 버튼 `pick`, 그 아래 안내 한 줄, 일괄 압축 진입, `privacy` | `emptyHint`(신규) |
| 로딩: 사진 불러오는 중 | 사진 선택기에서 돌아온 직후 미리보기 자리는 회색 박스(현재 스타일)로 먼저 잡고 이미지가 나오면 채움. 별도 스피너 없음 | - |
| 로딩: 압축 중 | `compress` 버튼이 스피너로 바뀌고 비활성화, 선택기/칩/입력 비활성화. 접근성 라벨/보조 텍스트로 `working` 사용(현재 키는 정의만 있고 화면에 안 쓰임) | `working` |
| 오류 | **[개정 2]** 입력값 오류 `invalidTarget`(비어 있고 프리셋도 없음 / 0 / 99,999 초과. 문구는 "1~99,999 정수"). 처리/선택기 오류 `error`. 저장 실패 `saveFail`(권한 안내 포함). 공유 불가 시 침묵하지 말고 안내 | `invalidTarget`, `error`, `saveFail`, `shareUnavailable`(신규) |
| 성공 | `saved`, `hit` | `saved`, `hit` |
| **[개정 2] 프리미엄 승격 알림** (구매 직후 복귀, 또는 Play 확인으로 승격: 재설치 후 자동 복원, 보류 결제 완료, 시트 밖에서 확인 완료) | 배너와 [광고 제거] 버튼이 즉시 사라지고 그 자리 공백이 없다(스크롤 영역이 아래까지 확장). `batchEntry`의 `premiumTag` 배지도 사라진다. 알림 줄에 `premiumUnlocked` 한 번(정보 톤). 사용자가 H에 없을 때(S, B 등) 승격되면 H로 돌아왔을 때 표시. 실구매는 **미확인(계정 필요)** | `premiumUnlocked`(신규) |
| **[개정 2] 프리미엄 해제 알림** (환불 등으로 Play가 성공 응답 + 미보유 로 답해 캐시가 삭제됨. 다른 Google 계정으로 바뀐 경우도 같은 경로) | 알림 줄에 `premiumRevoked` 한 번(정보 톤, 오류 색 아님). 이유를 단정하지 않는 문구(환불인지 계정 변경인지 앱이 모른다). 알림과 함께 [광고 제거] 버튼, `premiumTag`가 돌아오고, 배너는 3절 조건(동의, 광고 로드)이 갖춰졌을 때만 나타난다. 단일 압축/저장/공유는 영향 없음. 처리 중이던 B는 방해하지 않고(아래 B 상태 참고), H로 돌아왔을 때 표시. 실동작은 **미확인(계정 필요)**. 앱을 켜지 않으면 해제도 알림도 없다(서버 없음, data.md 3-4 한계 1) | `premiumRevoked`(신규) |
| 엔타이틀먼트 확인 전(앱 시작 직후) | 배너를 그리지 않는다(프리미엄 사용자에게 배너가 깜빡이지 않게). 확인되면 무료일 때만 배너 | - |

### 2-2. S. 설정

위에서 아래: 앱바(뒤로가기, 제목 `settingsTitle`) -> (알림 줄: 있을 때만) -> 프리미엄 섹션 -> 광고와 개인정보 섹션 -> 정보 섹션.

| 섹션/행 | 입력 -> 버튼 -> 결과 |
|---|---|
| 알림 줄 (개정 2) | S가 열려 있는 동안 Play 확인으로 프리미엄 상태가 바뀌면 앱바 아래에 H와 같은 알림 줄(`premiumUnlocked` 또는 `premiumRevoked`, 닫기 `close`)을 한 번 표시하고, 아래 섹션은 즉시 새 상태로 바뀐다. H에도 같은 알림이 남아 있을 필요는 없고, 알림 하나는 한 번만 뜬다(S에서 닫으면 H에서 다시 뜨지 않는다) |
| 프리미엄 (무료) | 행 `settingsGetPremium` -> P 열기. 행 `restore` -> 로딩(`restoring`) -> 결과 메시지를 행 아래에 표시 |
| 프리미엄 (구매 후) | 정적 텍스트 `premiumActive`. 구매 행 숨김. `restore`는 남겨도 된다(재설치 대비) |
| 광고와 개인정보 | **[개정 2 확정 D6]** 행 `settingsPrivacyChoices`는 **UMP가 재설정이 필요하다고 알릴 때만** 보인다(알리지 않으면 행이 없고, 대체 안내 행도 만들지 않는다). 눌렀을 때 -> C 재설정 양식 -> 닫히면 S로 복귀. 열기 실패 시 `privacyChoicesFail`. 프리미엄이면 섹션 전체 숨김(광고가 없으므로). 이 섹션에 보일 행이 하나도 없으면 섹션 제목도 숨긴다 |
| 정보 | `privacy` 문구, 개인정보처리방침 링크 `settingsPolicy`, 버전 `settingsVersion` |

S 상태:
- 빈: 해당 없음(항상 고정 행).
- 로딩: 구매 복원 중 행 오른쪽 스피너 + `restoring`.
- 오류: `restoreFail`(연결/서비스 오류), `billingUnavailable`, `privacyChoicesFail`, `policyOpenFail`(방침 링크를 열지 못함).
- 성공: `restoreDone`(복원됨, 프리미엄으로 섹션 즉시 전환), `restoreNone`("복원할 구매 없음"은 오류가 아니라 정보 톤).
- 개인정보처리방침 링크는 **공개 URL이 정해질 때까지 행을 숨긴다**(scope 출시 차단 항목). URL이 없는 상태로 링크를 두지 않는다. 구현: 빌드 환경 값 `EXPO_PUBLIC_PRIVACY_POLICY_URL`이 유효한 https URL일 때만 행이 나온다(`src/lib/settings/config.ts`, `settings.ts`).
- 구매 상태 표시(구현 기준): 무료는 `settingsPlanFree`, 프리미엄은 `premiumActive`. 캐시 읽기 전이나 `basis=none`(Play 확인 전)에는 무료/프리미엄을 단정하는 문구를 보이지 않는다(`src/lib/settings/settings.ts`의 `planOf`).

### 2-3. P. 프리미엄 안내/구매 (모달)

첫 화면(360x640dp, 스크롤 없이 모두 보이게): 닫기 버튼(우상단, 48dp) -> 제목 `premiumTitle` -> 포함 내용 2줄(`premiumBenefitAds`, `premiumBenefitBatch`) -> **가격(Play 응답 문자열, 큰 글씨)** -> 조건 줄 `premiumOneTime` -> 주 버튼 `buy` -> 보조 `restore` -> 안심 문구 `premiumFreeNote`.
- 가격과 "일회성, 구독 아님, 자동 갱신 없음"이 **구매 버튼보다 위**에 있어야 한다(구매 버튼을 누르기 전에 보임).
- 주 버튼 `buy`는 시트 하단 고정, 키보드가 나올 입력이 없으므로 키보드 문제 없음.

입력 -> 버튼 -> 성공 결과:

| 입력 | 버튼 | 성공 결과 |
|---|---|---|
| (없음) | `buy` | Google Play 결제 창 -> 성공 시 시트 닫힘, 프리미엄 즉시 적용(H로 돌아가면 배너 없음). G에서 왔으면 B로 이동. **미확인(계정 필요)** |
| (없음) | `restore` | 이력 있으면 `restoreDone` 후 시트 닫힘/프리미엄 적용. 없으면 `restoreNone` |
| (없음) | 닫기 | 이전 화면으로. 앱은 무료로 정상 동작 |

P 상태:

| 상태 | 표시 | 문구 키 |
|---|---|---|
| 가격 로딩 | 가격 자리 `priceLoading`, `buy` 비활성화(회색). 조건 줄과 혜택은 이미 보임 | `priceLoading` |
| **가격 로드 실패** (오프라인, 상품 미등록) | 가격을 지어내지 않는다. 가격 자리에 `priceUnavailable`(오류 톤), `buy` 비활성화, [다시 시도] 버튼 `retry`. `restore`와 닫기는 동작. 앱은 무료로 정상. 계정 없이 확인 가능한 상태 | `priceUnavailable`, `retry` |
| 결제 중 | 주 버튼이 스피너 + `purchasing`, 모든 버튼 비활성화(닫기 포함. Play 창이 위에 뜨는 동안) | `purchasing` |
| **구매 취소** | 정보 톤 `purchaseCancelled`, 버튼은 다시 활성화. 오류 색 쓰지 않음 | `purchaseCancelled` |
| **구매 실패** | 오류 톤 `purchaseFail`(청구됐다면 복원 안내 포함). 서비스 자체가 없으면 `billingUnavailable`. `buy`는 가격이 있으면 다시 활성화 | `purchaseFail`, `billingUnavailable` |
| 결제 보류(pending) | 정보 톤 `purchasePending`. 프리미엄 아님으로 유지(캐시도 쓰지 않음). 시트는 닫을 수 있고 앱은 무료로 정상 동작. **[개정 2]** 나중에 완료되면 아래 "보류 완료" 규칙으로 알린다 | `purchasePending` |
| **[개정 2] 보류가 나중에 완료됨** | 시트가 이미 닫혔든 앱을 다시 켰든 같은 규칙: Play 확인이 '보유'로 바뀌면 프리미엄 승격으로 처리하고 H(또는 S)의 알림 줄에 `premiumUnlocked`를 한 번 띄운다(2-1 승격 알림). 별도 문구/별도 화면/팝업 없음. 제안값과 이유는 6절 N2 | `premiumUnlocked` |
| 이미 보유 | 구매 시도에서 "이미 보유"가 오면 복원 성공과 같게 처리 | `restoreDone` |
| 복원 중/성공/없음/실패 | 3절 S와 동일 문구 | `restoring`, `restoreDone`, `restoreNone`, `restoreFail` |
| **[개정 2] P가 열려 있는 동안 Play 확인이 '보유'로 끝남** (앱 시작 직후 확인이 늦게 끝난 재설치 사용자 등) | 사용자 동작 없이 시트를 닫고 **B로 이동**. B 맨 위에 `restoreDone` 한 줄(정보 톤, 한 번). 결제 창이 떠 있는 중(`purchasing`)이면 이동하지 않고 결제 결과 처리를 따른다. P를 연 출발점이 H 헤더나 S여도 같은 규칙(6절 N1: 사용자가 정한 대로) | `restoreDone` |
| 성공 | 시트 닫힘, H(또는 B)에서 `premiumUnlocked` | `premiumUnlocked` |

### 2-4. G. 일괄 처리 안내 (모달 시트, 무료 + 체험권 없음일 때만)

내용: 제목 `gateTitle`, 설명 `gateBody`, 선택지 2개, [나중에].
- 선택지 1 (채움, 위): `gateBuy` 프리미엄 구매 -> P.
- 선택지 2 (윤곽선, 아래): `gateTrial` 광고 1편 보고 1회 체험.
- 두 버튼은 높이 48dp 이상, 서로 16dp 이상 간격. [나중에]는 텍스트 버튼. 아무것도 안 골라도 닫을 수 있고, 닫으면 일괄 처리는 실행되지 않는다.
- 시트가 열릴 때 리워드 광고를 **미리 로드만** 하고 표시하지 않는다. 표시는 선택지 2를 눌렀을 때만.

입력 -> 버튼 -> 성공 결과:

| 버튼 | 성공 결과 |
|---|---|
| `gateBuy` | P 열림(G는 교체). 구매 성공 시 B |
| `gateTrial` | 로드 완료 상태에서 리워드 광고 재생 -> **보상 확정되면** 체험권 부여 -> G 닫히고 B로 이동 (B 상단에 `trialReady`) |
| `gateNotNow` / 바깥 탭 / 뒤로 | H로 복귀 |

G 상태:

| 상태 | 표시 | 문구 키 |
|---|---|---|
| 로딩(광고 준비 중) | 선택지 2 비활성화 + 스피너 + `adLoading`. 선택지 1은 항상 활성 | `adLoading` |
| 준비 완료 | 선택지 2 활성 | `gateTrial` |
| **광고 로드 실패**(오프라인 등) | 체험권 없음. 시트 안에 `adUnavailable`(정보/오류 톤) + 선택지 2에 `retry` 문구로 재시도 가능. 선택지 1(구매)은 그대로 보임 | `adUnavailable`, `retry` |
| 광고 재생 중 | 시트는 광고 뒤에 그대로, 버튼 비활성화 | - |
| **광고를 끝까지 보기 전에 닫음** | 체험권 없음. `adClosedEarly` 안내, 선택지 2 다시 활성 | `adClosedEarly` |
| **동의 때문에 광고 요청 불가**(동의 결정 전, 또는 동의 상태가 광고를 막음) | 광고 선택지 비활성화 + `adConsentNeeded`(**[개정 2]** 설정 안내 문장을 뺐다. 설정의 개인정보 선택 행은 UMP가 필요하다고 할 때만 있으므로 갈 곳이 없을 수 있다). 구매 선택지는 정상 | `adConsentNeeded` |
| **[개정 2] G가 열려 있는 동안 Play 확인이 '보유'로 끝남** | 사용자 동작 없이 시트를 닫고 **B로 이동**. B 맨 위에 `restoreDone` 한 줄(한 번). 체험권은 0으로 지운다(프리미엄이 우선). 리워드 광고 **재생 중**이면 이동하지 않고 광고가 닫힌 뒤에 이동한다(광고 화면 위에서 화면이 바뀌지 않게) | `restoreDone` |
| 성공 | 체험권 부여 후 B로 이동 | `trialReady` (B에서 표시) |
| 프리미엄 | G는 열리지 않는다(H에서 바로 B) | - |

동의 **거부**는 광고를 막지 않는다(비맞춤 광고, A2). 그러므로 "동의 거부" 자체는 오류 상태가 아니고, 거부 후에도 배너/리워드는 정상이다. 위 `adConsentNeeded`는 SDK가 아직 광고 요청을 허용하지 않는 경우만 해당한다.

### 2-5. B. 일괄 처리

앱바: 뒤로가기, 제목 `batchTitle`. 단계 4개를 한 라우트에서 전환한다. 이 화면은 하단 고정 액션 바를 쓴다(B에는 배너가 없으므로 인접 오탭 문제가 없다).

**단계 1. 선택 (빈 상태)**
- 상단: (체험권으로 들어왔으면) `trialReady` 한 줄. (**[개정 2]** 시트가 열려 있던 중 Play 확인으로 프리미엄이 되어 들어왔으면 `restoreDone` 한 줄.) 주 버튼 `batchPick` (채움). 아래 `batchEmptyHint`. 선택 전에는 목표 영역과 압축 버튼 없음.

**단계 2. 설정 (사진 선택됨)**
- 상단 요약 `batchCount`("n / 20장") + [사진 더 추가] `batchAdd`(20장 미만일 때) 보조 버튼. 20장이면 `batchAdd`를 숨긴다.
- 사진 목록: 행마다 썸네일(약 48dp), 원본 용량, 삭제 버튼(접근성 라벨 `batchRemove`).
- 목표 용량: H와 같은 칩 5개 + 직접 입력(`target`, `custom`) 하나만. 사진별 목표 없음. 직접 입력은 H와 같은 규칙(숫자 전용, 최대 5자리, 정수 1~99,999).
- 하단 고정 액션 바: 주 버튼 `batchRun` ("n장 압축하기"). 키보드 대응은 4절.
- **[확정 D5]** 선택기가 돌려준 개수가 남은 자리(20 - 현재 개수)보다 많으면 **앞에서부터 남은 자리만큼만** 목록에 넣고 `batchLimit` 안내를 한 번 보인다. 첫 선택에서 21장 이상이면 앞의 20장, 이미 18장일 때 5장을 더 고르면 앞의 2장만 추가된다. 전체 선택 취소를 요구하지 않는다. 안내는 목록 위 정보 톤 한 줄이며, 사용자가 다음 조작(삭제, 추가, 압축)을 하면 사라진다.
- 0장이 되면 단계 1로.

**단계 3. 처리 중**
- 맨 위: `batchProgress`("n/N장 압축 중…") + 진행 막대. 목록 행 상태: 대기(`batchWaiting`) / 압축 중(스피너 + `working`) / 완료(원본 -> 결과 용량 + `hit`) / 이미 작음(`batchRowSmall`) / 목표 미달(`batchRowMiss`) / 실패(`batchRowFail`).
- 한 번에 한 장씩 순차 처리(메모리). 한 장이 실패해도 다음 장 계속.
- 모든 입력과 버튼 비활성화. 하단 액션 바는 비활성 주 버튼에 `batchProgress`를 보여준다. **[확정 D4] 중단 버튼은 없다.** 하드웨어/앱바 뒤로가기를 누르면 나가기 확인 대화상자(아래)가 뜨고, "나가기"를 확인하면 처리를 중단하고 지금까지의 결과를 **폐기**한 뒤 H로 간다. "계속 있기"면 처리가 그대로 이어진다(대화상자가 떠 있는 동안에도 처리는 멈추지 않는다).
- 체험권은 이 단계가 시작될 때 소모된다(A7). **[확정 D4]** 처리 중 나가기를 확인해도 체험권은 돌려주지 않는다. 체험권으로 실행한 경우 이 사실을 대화상자 본문에서 미리 알린다(`batchLeaveBodyTrial`).

**단계 4. 요약**
- 맨 위 요약 줄 `batchSummary`: 저장 가능 n장 / 목표 미달 / 이미 작음 / 실패 개수. 목록은 단계 3과 같은 행 상태.
- 하단 고정 액션 바: 주 버튼 `batchSaveAll`("전체 저장 (n)"), 그 위 또는 옆에 보조 `batchAgain`("더 압축하기")과 `batchDone`. 단, **주 버튼 `batchSaveAll`과 다른 버튼은 12dp 이상 떨어뜨려 오탭을 막는다.**
- **[확정 D1]** `batchSaveAll`의 n과 저장 대상은 목표 이하로 맞춘 장(`hit`)만이다. 목표 미달(`batchRowMiss`)과 이미 작음(`batchRowSmall`), 실패 장은 포함하지 않는다. 미달 장은 행에 "저장 안 함"이 드러나도록 `batchRowMiss` 문구를 그대로 쓰고, 제출용 제한을 못 맞춘 파일이 조용히 저장되지 않게 한다(요약 줄 `batchSummary`에 개수가 따로 나온다).
- 무료 체험 사용자에게는 목록 맨 아래(액션 바 밖)에 정보 한 줄 `trialUsedHint`. 저장 버튼 옆이나 저장 전에 가리는 요소가 아니다.
- `batchAgain`: 프리미엄이면 단계 1로. 체험권 사용자는 체험권이 없으므로 G를 연다(A7).

입력 -> 버튼 -> 성공 결과:

| 입력 | 버튼 | 성공 결과 |
|---|---|---|
| 사진 최대 20장 | `batchPick` / `batchAdd` | 목록 + `batchCount` (초과분은 D5대로 잘라내고 `batchLimit`) |
| 목표 KB 하나 | `batchRun` | 장별 상태가 대기 -> 진행 -> 완료로 바뀌고 요약 단계로 |
| (요약) | `batchSaveAll` | 저장 가능한(`hit`) 결과 전부 갤러리 저장, `batchSaved`("n장 저장") |
| (요약) | `batchDone` | H로 이동 |

B 상태:

| 상태 | 표시 | 문구 키 |
|---|---|---|
| 빈 | 단계 1 | `batchEmptyHint` |
| 로딩 | 처리 중(단계 3), 저장 중 `batchSaving`("n/N장 저장 중…", 저장 버튼 비활성) | `batchProgress`, `batchSaving` |
| 오류: 입력 | **[개정 2]** 목표 KB가 비어 있고 프리셋도 없음 / 0 / 99,999 초과 | `invalidTarget` (문구 수정, 5-1) |
| **오류: 일부 실패** | 실패한 행은 `batchRowFail`, 나머지는 정상 진행. 요약에 성공/미달/실패 개수. 전부 실패하면 `batchNothingToSave`, 저장 버튼 비활성 | `batchRowFail`, `batchSummary`, `batchNothingToSave` |
| 오류: 저장 | 권한 거부 등 전부 실패 -> `saveFail`(기존). 일부만 저장됨 -> `batchSavedPartial`("n/N장 저장, m장 실패") + `batchRetrySave`("저장 못 한 것 다시 저장") | `saveFail`, `batchSavedPartial`, `batchRetrySave` |
| 성공 | `batchSaved`. 저장 버튼은 `batchSaved` 상태로 비활성 | `batchSaved` |
| 이미 작은 장 | 원본 그대로. 저장 대상 아님(원본이 갤러리에 중복 저장되지 않게). 행에 `batchRowSmall` | `batchRowSmall` |
| 목표 미달 장 | 가장 작은 결과를 만들고 행에 `batchRowMiss`. **전체 저장에서 제외** (확정 D1). 결과 파일은 세션이 끝날 때까지 보관된다(data.md 6-4) | `batchRowMiss` |
| **[개정 2] B가 열려 있는 동안 프리미엄 상태가 바뀜** | **승격**(체험권 사용 중 Play 확인으로 프리미엄 확인): 화면 이동 없음. 체험 관련 줄(`trialReady`, `trialUsedHint`)을 숨기고 `batchAgain`은 G 없이 단계 1로 간다. **해제**(`premiumRevoked`): 진행 중인 처리와 저장은 방해하지 않고, 이미 시작한 실행은 끝까지 허용한다. 알림은 B에서 띄우지 않고 H로 돌아왔을 때 보인다. 해제 이후 `batchAgain`은 G를 연다 | `premiumRevoked`(H에서) |

나가기 확인 대화상자(저장 안 한 결과가 있거나 처리 중): 제목 `batchLeaveTitle`, 본문 `batchLeaveBody`(체험권으로 실행한 경우 `batchLeaveBodyTrial`), 버튼 `batchLeaveStay` / `batchLeaveConfirm`. 바깥 탭은 "계속 있기"와 같다.

## 3. 배너 광고 위치 (H에만)

- 위치: H의 스크롤 영역(ScrollView) **밖**, 화면 맨 아래에 고정. 표준 배너 320x50dp(높이 고정 값 사용). 시스템 내비게이션 안전영역 위.
- 스크롤 본문의 가장 아래는 탭 가능한 요소가 아니라 `privacy` 문구(정보 텍스트)로 끝낸다. 그 아래 본문 하단 여백 24dp, 배너 위 구분선 1dp + 위 여백 8dp. 따라서 마지막 버튼(저장/공유/일괄 압축)과 배너 사이는 최소 약 48dp가 된다. 본문이 짧아도 이 간격이 줄지 않는다.
- 배너는 압축 하기, 저장, 공유 버튼 근처에 붙지 않는다. 일괄 압축 진입 버튼도 `privacy` 문구 위에 있어서 배너와 떨어진다.
- 표시 조건(모두 만족): 무료(`status=free`) + 확인 상태가 `loading`이 아니고 `basis=none`도 아님(`basis=unverified`는 그린다, data.md 3-2) + 동의 결정 완료(광고 요청 가능) + 광고 로드 성공. 하나라도 아니면 **영역 자체를 그리지 않는다**(높이 0). 빈 박스, 오류 문구, 재시도 버튼 없음.
- 레이아웃 이동: 배너가 늦게 로드되어도 상단 기준 본문 요소는 움직이지 않는다(아래에 붙는 영역이 생길 뿐). 로드 전에 자리를 미리 비워 두지 않는다. **[개정 2]** 해제(`premiumRevoked`)로 무료가 된 직후에도 같다: 배너는 로드될 때만 나타나고, 알림 줄이 위에서 삽입되는 것(2-1 알림 줄 규칙)과는 시점이 분리된다.
- 키보드가 열려 있는 동안 배너를 숨긴다(키보드 위에 떠서 입력/압축 버튼과 붙는 것을 막는다). 키보드가 닫히면 다시 보인다.
- 결과 저장 전 강제 노출 없음: 압축 -> 결과 -> 저장/공유 사이에 전면광고, 전체 화면 광고, 동영상 광고, 막는 화면이 없다. 배너는 항상 같은 자리에 있고 결과/저장 시점에 따라 새로 뜨지 않는다.
- 프리미엄: 구매 즉시 배너 영역과 [광고 제거] 버튼 제거. 앱 재시작 후에도 동일(저장 방식은 data.md 3절).
- 리워드 광고는 H에는 없고 G의 사용자 선택에서만 뜬다.

## 4. 모바일 세로 화면 (약 360~400dp 폭, 높이 약 640dp 이상)

### 4-1. H 첫 화면 최상단

위에서 아래(스크롤 없이 첫 화면에 보이는 것, 무료/빈 상태):
1. (상태 표시줄 안전영역)
2. 헤더 행: `KBFit`(28sp) | [광고 제거] [설정 아이콘]
3. (알림 줄: 승격/해제 알림이 있을 때만. 평소에는 없다. 있으면 아래 내용이 약 72dp 내려가고 `pick` 버튼은 여전히 첫 화면 안에 있다. 미확인)
4. 부제 `subtitle`
5. **주 버튼 `pick` 사진 선택** (세로 위치 대략 화면 상단 1/4 이내, 채움, 전체 폭, 높이 48dp 이상)
6. 안내 한 줄 `emptyHint`
7. 일괄 압축 진입 버튼
8. `privacy` 문구
9. (맨 아래) 배너

사진을 고른 뒤의 주 버튼은 `compress`다. 목표 선택 영역(칩 + 직접 입력)을 압축 버튼 바로 위에 붙여 둔다.

### 4-2. 키보드가 열려도 주 버튼에 닿는 방법

- H의 직접 입력 필드(숫자 키패드)에 포커스하면 입력 필드가 보이도록 스크롤하고, 그 바로 아래 `compress` 버튼도 함께 보여야 한다(입력 + 12dp + 버튼 약 106dp가 키보드 위 가시 영역 안에 들어오게 정렬). 키보드 높이 약 270dp 가정 시 가시 영역 약 320dp.
- 키보드 열림 중에도 `compress`를 한 번 탭하면 바로 동작한다(탭이 키보드를 닫는 데 먼저 쓰이지 않음. 현재 `keyboardShouldPersistTaps="handled"` 유지).
- 입력 필드의 키보드 완료 키(done/enter)로 키보드를 닫을 수 있다. 숫자 키패드에는 완료 키가 없을 수 있어 화면 빈 곳을 탭하면 닫히게 한다. (에뮬레이터는 BACK이 앱을 종료하므로 ENTER로 닫는다는 CLAUDE.md 메모를 확인 절차에 반영.)
- 키보드가 열려 있는 동안 배너는 숨김(3절). 알림 줄은 키보드가 열려 있는 동안 삽입하지 않는다(2-1). 따라서 키보드와 배너, 알림이 버튼을 가리거나 밀지 않는다.
- B(일괄 처리)는 하단 고정 액션 바가 키보드 위에 같이 올라와 주 버튼 `batchRun`이 항상 보인다. 목록만 스크롤된다.
- P는 입력 필드가 없다. G도 없다.
- 위 동작은 구현 후 에뮬레이터/실기기에서 확인한다. 현재는 **미확인**.

### 4-3. 공통

- 모든 탭 대상은 48dp 이상. 시스템 글꼴 크기 확대(최대 약 130%)에서도 버튼 문구가 잘리지 않고 줄바꿈된다.
- 오류 문구는 색에만 의존하지 않고 문장으로 쓴다(현재처럼). 톤: error(빨강) / info(회색) / success(초록).

## 5. 사용자 문구 (i18n 키 제안)

`src/lib/i18n.ts`의 기존 키(`title`, `subtitle`, `pick`, `change`, `original`, `target`, `custom`, `compress`, `working`, `result`, `save`, `share`, `saved`, `saveFail`, `alreadySmall`, `cannotReach`, `hit`, `error`)는 그대로 쓴다. `invalidTarget`은 문구를 바꾼다(5-1).

구현 메모: 아래 문구에 `{n}`, `{ok}`, `{done}`, `{total}` 같은 자리표시자가 있다. **[코드 기준 정정]** `t(key, params?)`는 이미 자리표시자 치환을 지원한다(`src/lib/i18n.ts`의 `formatMessage`, `t(key: StringKey, params?: MessageParams)`; 테스트 `src/lib/i18n.test.ts`). 가격은 키가 아니라 Play 응답 문자열을 화면에서 그대로 붙인다.

### 5-1. 기존 키 수정

| 키 | en (제안) | ko (제안) | 이유 |
|---|---|---|---|
| `privacy` | Photos are processed only on your device and never leave your phone. | 사진은 기기 안에서만 처리되고, 밖으로 나가지 않아요. | A3: 광고 SDK 사실과 모순 방지 |
| `invalidTarget` **(개정 2)** | Enter a whole number from 1 to 99,999 KB. | 1~99,999 KB 사이의 정수로 입력해 주세요. | data.md 7-2: 목표 KB는 정수 1~99,999. 현재 값은 en "Enter a size of 1 KB or more." / ko "1KB 이상의 용량을 입력해 주세요."로 상한과 정수 조건을 말하지 않는다. 어떤 위반(빈 값, 0, 99,999 초과)이든 이 한 문구를 쓴다 |

### 5-2. 신규 키: 홈, 공통

| 키 | en | ko |
|---|---|---|
| `emptyHint` | Pick a photo to see its size, then choose a target. | 사진을 고르면 용량이 보이고, 목표 용량을 정할 수 있어요. |
| `removeAds` | Remove ads | 광고 제거 |
| `settings` | Settings | 설정 |
| `batchEntry` | Batch compress (up to 20) | 일괄 압축 (최대 20장) |
| `premiumTag` | Premium | 프리미엄 |
| `premiumUnlocked` | Premium unlocked. Ads are removed. | 프리미엄이 적용됐어요. 광고가 사라졌어요. |
| `premiumRevoked` **(개정 2, 신규)** | Premium isn't active on this Google account anymore, so ads and the Batch limit are back. Single-photo compressing is still free. | 이 Google 계정에서 프리미엄이 확인되지 않아 해제됐어요. 광고와 일괄 압축 제한이 다시 적용돼요. 사진 한 장 압축은 계속 무료예요. |
| `shareUnavailable` | Sharing isn't available on this device. | 이 기기에서는 공유를 쓸 수 없어요. |
| `retry` | Try again | 다시 시도 |
| `close` | Close | 닫기 |

`premiumRevoked`는 환불, 다른 Google 계정으로 전환 등 원인을 단정하지 않는다(data.md 3-4). 정보 톤, 사과/경고 표현 없음. 이 알림에서 곧바로 P로 가는 버튼은 두지 않는다(앱이 먼저 구매를 권유하지 않는다는 원칙).

### 5-3. 신규 키: 프리미엄, 구매, 복원

| 키 | en | ko |
|---|---|---|
| `premiumTitle` | KBFit Premium | KBFit 프리미엄 |
| `premiumBenefitAds` | No ads | 광고 없음 |
| `premiumBenefitBatch` | Batch compress up to 20 photos at once | 최대 20장 일괄 압축 |
| `premiumOneTime` | One-time payment. Not a subscription. No auto-renewal. | 한 번만 결제해요. 구독이 아니고 자동 갱신되지 않아요. |
| `premiumFreeNote` | Compressing, saving and sharing a single photo always stays free. | 사진 한 장 압축, 저장, 공유는 계속 무료예요. |
| `premiumActive` | Premium is active. Thank you! | 프리미엄을 사용 중이에요. 감사합니다! |
| `buy` | Buy Premium | 프리미엄 구매 |
| `priceLoading` | Loading price… | 가격을 불러오는 중… |
| `priceUnavailable` | Can't get the price right now, so purchase is unavailable. Check your connection and try again. | 지금은 가격을 불러올 수 없어 구매할 수 없어요. 연결을 확인하고 다시 시도해 주세요. |
| `purchasing` | Waiting for Google Play… | Google Play 응답을 기다리는 중… |
| `purchaseCancelled` | Purchase cancelled. You were not charged. | 구매를 취소했어요. 결제되지 않았어요. |
| `purchaseFail` | The purchase didn't complete. If you were charged, tap Restore purchase. | 구매가 완료되지 않았어요. 결제됐다면 '구매 복원'을 눌러 주세요. |
| `purchasePending` | Your payment is pending. Premium turns on when it completes. | 결제가 보류 중이에요. 완료되면 프리미엄이 적용돼요. |
| `billingUnavailable` | Google Play purchases aren't available on this device. | 이 기기에서는 Google Play 결제를 쓸 수 없어요. |
| `restore` | Restore purchase | 구매 복원 |
| `restoring` | Restoring… | 복원하는 중… |
| `restoreDone` | Purchase restored. Premium is active. | 구매를 복원했어요. 프리미엄이 적용됐어요. |
| `restoreNone` | No purchase found to restore for this Google account. | 이 Google 계정에서 복원할 구매를 찾지 못했어요. |
| `restoreFail` | Couldn't restore. Check your connection and try again. | 복원하지 못했어요. 연결을 확인하고 다시 시도해 주세요. |

### 5-4. 신규 키: 설정, 동의

| 키 | en | ko |
|---|---|---|
| `settingsTitle` | Settings | 설정 |
| `settingsGetPremium` | Get Premium | 프리미엄 받기 |
| `settingsPrivacyChoices` | Privacy choices (ads) | 개인정보 선택 (광고) |
| `privacyChoicesFail` | Couldn't open privacy choices. Please try again. | 개인정보 선택을 열지 못했어요. 다시 시도해 주세요. |
| `settingsPolicy` | Privacy policy | 개인정보처리방침 |
| `settingsVersion` | Version | 버전 |
| `adConsentNeeded` **(개정 2 문구 수정)** | Ads can't start until the privacy choice is finished. You can buy Premium instead, or try again later. | 개인정보 선택이 끝나야 광고를 볼 수 있어요. 프리미엄을 구매하거나 나중에 다시 시도해 주세요. |
| `settingsSectionPremium` **(4단계 추가, 구현 기준)** | Premium | 프리미엄 |
| `settingsSectionAds` **(4단계 추가)** | Ads and privacy | 광고와 개인정보 |
| `settingsSectionAbout` **(4단계 추가)** | About | 정보 |
| `settingsPlanFree` **(4단계 추가)** | Free version | 무료 버전 |
| `policyOpenFail` **(4단계 추가)** | Couldn't open the link. Please try again later. | 링크를 열지 못했어요. 잠시 후 다시 시도해 주세요. |
| `back` **(코드에 있는 기존 키, 설정 앱바 뒤로가기의 접근성 라벨)** | Back | 뒤로 |

위 "4단계 추가" 5개 키와 `back`은 `src/lib/i18n.ts`(en 104-108행 부근, `back` 22행)에 실제로 있고 `src/app/settings.tsx`가 쓴다(`settingsSectionPremium` 113행, `settingsSectionAds` 142행, `settingsSectionAbout` 154행, `settingsPlanFree` 116행, `policyOpenFail` 95행, `back` 102행). 문구는 i18n.ts의 값을 그대로 옮겼다.

동의 양식 자체의 문구는 Google UMP가 제공하며 앱 i18n 키가 아니다. `adConsentNeeded`는 이전 제안에서 "설정 > 개인정보 선택을 열어 주세요"를 안내했으나, D6 확정(UMP가 필요하다고 할 때만 그 행을 보임)으로 사용자가 갈 곳이 없을 수 있어 뺐다.

### 5-5. 신규 키: 일괄 처리 안내(G)

| 키 | en | ko |
|---|---|---|
| `gateTitle` | Batch compress is a Premium feature | 일괄 압축은 프리미엄 기능이에요 |
| `gateBody` | Compress up to 20 photos at once to the same target size. | 최대 20장을 같은 목표 용량으로 한 번에 압축해요. |
| `gateBuy` | Buy Premium | 프리미엄 구매 |
| `gateTrial` | Watch 1 ad for a 1-time trial | 광고 1편 보고 1회 체험 |
| `gateNotNow` | Not now | 나중에 |
| `adLoading` | Loading ad… | 광고를 불러오는 중… |
| `adUnavailable` | Can't load an ad right now. You can buy Premium instead, or try again later. | 지금은 광고를 불러올 수 없어요. 프리미엄을 구매하거나 나중에 다시 시도해 주세요. |
| `adClosedEarly` | The ad was closed before it finished, so no trial was given. Watch the whole ad to unlock it. | 광고가 끝나기 전에 닫혀서 체험이 시작되지 않았어요. 끝까지 보면 체험할 수 있어요. |
| `trialReady` | 1 free batch run is ready. | 무료 일괄 압축 1회가 준비됐어요. |
| `trialUsedHint` | That was your 1-time trial. Premium removes the limit. | 1회 체험을 사용했어요. 프리미엄이면 횟수 제한 없이 쓸 수 있어요. |

### 5-6. 신규 키: 일괄 처리(B)

| 키 | en | ko |
|---|---|---|
| `batchTitle` | Batch compress | 일괄 압축 |
| `batchPick` | Choose photos (up to 20) | 사진 선택 (최대 20장) |
| `batchAdd` | Add more photos | 사진 더 추가 |
| `batchEmptyHint` | All photos are compressed to the same target size. | 모든 사진을 같은 목표 용량으로 줄여요. |
| `batchCount` | {n} / 20 photos | {n} / 20장 |
| `batchLimit` **(개정 2 문구 수정)** | You can process up to 20 photos at a time. Only the first {n} were added. | 한 번에 최대 20장까지 처리해요. 앞의 {n}장만 추가했어요. |
| `batchRemove` | Remove | 삭제 |
| `batchRun` | Compress {n} photos | {n}장 압축하기 |
| `batchProgress` | Compressing {done} of {total}… | {total}장 중 {done}장 압축 중… |
| `batchWaiting` | Waiting | 대기 중 |
| `batchRowSmall` | Already under target | 이미 목표 이하 |
| `batchRowMiss` | Couldn't reach target | 목표에 못 맞춤 |
| `batchRowFail` | Failed | 실패 |
| `batchSummary` | {ok} ready to save. {miss} missed the target, {small} already small, {fail} failed. | 저장할 수 있는 사진 {ok}장. 목표 미달 {miss}장, 이미 작음 {small}장, 실패 {fail}장. |
| `batchSaveAll` | Save all ({n}) | 전체 저장 ({n}) |
| `batchSaving` | Saving {done} of {total}… | {total}장 중 {done}장 저장 중… |
| `batchSaved` | Saved {n} photos to your gallery. | {n}장을 갤러리에 저장했어요. |
| `batchSavedPartial` | Saved {ok} of {total}. {fail} couldn't be saved. | {total}장 중 {ok}장을 저장했어요. {fail}장은 저장하지 못했어요. |
| `batchRetrySave` | Retry unsaved | 저장 못 한 것 다시 저장 |
| `batchNothingToSave` | No photo reached the target, so there is nothing to save. | 목표에 맞춘 사진이 없어서 저장할 것이 없어요. |
| `batchAgain` | Compress more | 더 압축하기 |
| `batchDone` | Done | 완료 |
| `batchLeaveTitle` | Leave without saving? | 저장하지 않고 나갈까요? |
| `batchLeaveBody` | Your compressed photos will be discarded. | 압축한 사진이 사라져요. |
| `batchLeaveBodyTrial` **(개정 2, 신규)** | Your compressed photos will be discarded, and your 1-time trial won't be given back. | 압축한 사진이 사라지고, 사용한 1회 체험은 돌려받을 수 없어요. |
| `batchLeaveStay` | Stay | 계속 있기 |
| `batchLeaveConfirm` | Leave | 나가기 |

`batchLeaveBodyTrial`은 D4(체험권 환불 없음)를 사용자가 나가기 전에 알리기 위한 것이다. 필요 없다고 판단되면 삭제하고 `batchLeaveBody`만 써도 다른 규칙은 바뀌지 않는다.

## 6. 결정 사항과 남은 선택지

### 6-1. 사용자가 확정한 것 (개정 2)

| # | 결정 | 반영한 곳 |
|---|---|---|
| D1 | 일괄 처리에서 목표에 못 맞춘 장은 "전체 저장"에서 **제외** | 2-5 단계 4, B 상태 표 |
| D3 | 배너는 **홈(H)에만** | 1절 원칙, 3절 |
| D4 | 일괄 처리 중 **중단 버튼 없음**. 뒤로가기 시 확인 후 결과 폐기, 체험권 환불 없음 | 2-5 단계 3, 나가기 대화상자, `batchLeaveBodyTrial` |
| D5 | 21장 이상이면 **남은 자리만큼(앞에서부터)만** 받고 안내 | 2-5 단계 2, `batchLimit` |
| D6 | 설정의 개인정보 선택 행은 **UMP가 필요하다고 할 때만** 표시 | 2-2, `adConsentNeeded` |

### 6-2. 이 개정에서 정한 규칙 (data.md 요청 4건에 대한 답)

| # | 규칙 | 값(제안) / 이유 |
|---|---|---|
| (1) | `invalidTarget` 문구를 정수 1~99,999에 맞게 수정 | en/ko 문구는 5-1. 입력이 숫자 전용/5자리 제한이므로 실제로 이 문구가 나오는 경우는 빈 값(프리셋 없음), 0, 붙여넣기로 들어온 99,999 초과뿐이다 |
| (2) | 환불 등으로 프리미엄이 해제되면 안내 키 `premiumRevoked`를 H(없으면 H 복귀 시), S(열려 있으면)의 알림 줄에 정보 톤으로 한 번 | 표시 위치는 H 헤더 아래 알림 줄(2-1 9번). 원인을 단정하지 않는 문구, 오류 색 없음, 구매 권유 버튼 없음 |
| (3) | P 또는 G가 열려 있는 동안 Play 확인이 '보유'로 끝나면 시트를 닫고 B로 이동 | 2-3, 2-4의 상태 행. 결제 창(`purchasing`)이나 리워드 광고 재생 중에는 그것이 끝난 뒤에 처리. B 상단에 `restoreDone` 한 줄 |
| N1 | (3)의 대상에 **P가 H 헤더나 S에서 열린 경우도 포함** | 사용자 지시("P,G ... 일괄 처리 화면으로")를 그대로 따랐다. 주의: S에서 P를 연 사용자가 갑자기 B로 가는 것이 어색할 수 있다. 대안은 P의 출발점이 G가 아니면 닫고 원래 화면에 남기는 것이다(복원 버튼 성공 때의 동작과 같다). 사용자 확인 요청 |
| (4) N2 | 보류 구매가 나중에 완료됐을 때: **별도 문구 없이 `premiumUnlocked` 알림 줄 한 번**(프리미엄 승격 알림과 같은 규칙) | 이유: (a) data.md가 보류 이력을 저장하지 않으므로(영속 키 1개) 앱은 "보류 후 완료"와 "재설치 후 자동 복원"을 구별할 수 없고 둘 다 같은 사건(무료에서 프리미엄으로 승격)이다. (b) `purchasePending`이 이미 "완료되면 프리미엄이 적용돼요"라고 말해 두어 같은 말을 한 번 더 확인해 주는 것으로 충분하다. (c) 팝업이나 시트로 가로채지 않는다(원칙: 앱이 먼저 화면을 띄우지 않는다). 한계: 앱이 꺼져 있는 동안 완료되면 다음 실행에서 Play 확인이 끝난 뒤에야 알린다. 보류가 풀리는 것을 더 빨리 알려면 마지막 확인 결과가 보류였던 세션에서는 포그라운드 복귀마다 확인(24시간 대기 없이)하는 것이 필요하다: data.md 3-3 변경 요청 |

### 6-3. 아직 정해지지 않은 선택지

| # | 선택지 | 이 문서의 기본값 | 대안 |
|---|---|---|---|
| D2 | G에서 두 선택지의 강조 | 구매는 채움(위), 광고 체험은 윤곽선(아래). 둘 다 항상 보임 | 체험을 같은 강조로 |
| D7 | 일괄 처리 진입 위치와 [광고 제거] 위치 | 일괄 압축은 스크롤 본문 끝쪽 보조 버튼, [광고 제거]는 헤더 우측 | 일괄 압축을 헤더/탭으로 승격 |
| N1 | (3)이 H 헤더/S에서 연 P에도 적용되는 것 | 적용(사용자 지시 그대로) | G에서 온 경우만 B로 이동, 그 외는 원래 화면 |

## 7. 이 문서에서 확인하지 못한 것

- 360x640dp에서 각 화면이 설계 수치대로 들어가는지, 키보드 열림 시 `compress`/`batchRun`이 보이는지: 화면은 구현되어 있으나 실행해서 확인한 기록이 없어 **미확인**.
- 알림 줄이 있을 때 `pick`/`compress`가 한 화면 안에 들어오는지: **미확인**.
- 리워드 보상 확정 시점, UMP 양식 실물, Play 결제 창과 취소/보류/환불 동작: **미확인(계정 필요)**.
- Play 확인이 "미보유"(성공)와 "오류"를 구분해 돌려주는지(해제 알림이 오탐으로 뜨지 않으려면 필요, data.md 3-3): **미확인**.
- 개인정보처리방침 URL: 없음(출시 차단). 설정 행은 `EXPO_PUBLIC_PRIVACY_POLICY_URL`이 유효한 https URL일 때만 나온다(값이 없으면 숨김).
- 엔타이틀먼트(프리미엄 캐시) 저장 방식은 data.md 3절에서 정해졌다(영속 키 1개, 구현은 `expo-file-system` 파일 저장소). 알림 "한 번만"은 앱 프로세스 안에서만 보장되며 저장하지 않는다.
- data.md와의 일치: 3-2의 "screens.md에 없는 추가 규칙" 문장은 이 문서에 반영됨(2-3, 2-4). 3-3의 보류 관련 "미정"은 6-2 N2로 정해짐. 11-3의 동의 재설정 문구는 D6(UMP가 필요하다고 할 때만 설정 행이 있음)에 맞게 data.md에서 고쳤다.
