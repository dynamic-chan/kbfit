# Google Play 등록 정보 초안 (en)

- 작성일: 2026-10-14. **2026-10-19 갱신**: 결제 관련 차단 사항 1과 Premium 문단 주석을 현재 코드(expo-iap 6.0.2 어댑터 구현됨, 실결제 미확인)에 맞게 고쳤다. 근거: 현재 코드(`src/app/*`, `src/lib/i18n.ts`, `src/lib/compress/*`, `src/lib/batch/*`, `src/lib/ads/*`, `src/lib/billing/*`), `docs/scope.md`, `docs/data.md`, `docs/screens.md`.
- 이 문서는 초안이다. Play Console에 붙여 넣기 전에 사람이 확인한다.
- 글자 수: 제목과 짧은 설명은 직접 센 값이다(Play Console 입력란의 카운터로 다시 확인). 긴 설명은 4,000자 제한보다 훨씬 짧게 썼지만 정확한 글자 수는 세지 않았다(미확인).

## 게시 전 차단 사항 (이 초안을 그대로 올리면 안 되는 이유)

| # | 내용 | 근거 |
|---|---|---|
| 1 | Google Play 결제는 `expo-iap` 6.0.2 어댑터로 **구현되어 있으나, 실제 구매/복원/환불은 확인하지 못했다(미확인, 계정 필요)**. Play 상품이 등록되지 않았고 라이선스 테스터/내부 테스트 트랙 검증이 없다. 아래 설명의 "Premium" 문단은 실결제를 검증한 뒤에만 게시한다. | `src/lib/billing/play.ts`(어댑터), `package.json`(`expo-iap` 6.0.2), `docs/store/release-checklist.md` 항목 1, 12, 13 |
| 2 | 광고 단위 ID와 AdMob 앱 ID가 Google 테스트 값이다. 실제 ID 주입 전에는 "광고가 있는 무료 앱"이라는 설명이 실제 동작(테스트 광고)과 다르다. | `app.json`, `src/lib/ads/adsEnv.ts` |
| 3 | 개인정보처리방침 URL이 없다. | `docs/scope.md` 3절 |

## 제목 (30자 이하)

```
KBFit: Compress Image to KB
```

- 27자(수동 계산: `KBFit:` 6 + 공백 + `Compress` 8 + 공백 + `Image` 5 + 공백 + `to` 2 + 공백 + `KB` 2).

## 짧은 설명 (80자 이하)

```
Compress a photo to 100 KB, 50 KB or any size. Photos stay on your device.
```

- 74자(수동 계산).

## 긴 설명 (4,000자 이하)

```
Need a photo under 100 KB for an online form? KBFit compresses an image to the file size you choose, right on your phone.

Pick a photo, choose a target size, and tap Compress. Presets are 20, 50, 100, 200 and 500 KB, or type your own whole number from 1 to 99,999 KB. Need to compress an image to 100 KB for an application, 50 KB for an ID photo, or a signature under 20 KB? Choose the matching size and compress.

HOW IT WORKS
- You see the original file size and resolution before you compress.
- KBFit lowers the JPEG quality first, and reduces the resolution only if the quality alone is not enough.
- You see a preview of the result with its file size and resolution.
- 1 KB is counted as 1,000 bytes, so the result also fits forms that count 1 KB as 1,024 bytes.
- If the photo is already smaller than your target, KBFit tells you and leaves it unchanged. It does not make a file bigger.
- If the target cannot be reached without shrinking the image extremely, KBFit tells you and gives you the smallest result it could make.
- Save the result to your gallery or share it with another app. Both are free.

YOUR PHOTOS STAY ON YOUR DEVICE
Compression runs on your phone. The app does not upload your photos to any server of ours. Compressing a photo does not need an internet connection.

BATCH COMPRESS (UP TO 20 PHOTOS)
Choose up to 20 photos and compress them all to the same target size. "Save all" saves the photos that reached the target. Photos that were already smaller than the target, or that could not reach it, are not saved again. Batch compress is part of Premium. Free users can watch one ad to try one batch run.

FREE AND PREMIUM
- Free: compress, preview, save and share one photo at a time. No limit on how many photos you compress, and no watermark.
- The free version shows a small banner ad at the bottom of the home screen. The app does not show full-screen ads before you save or share a result.
- Premium is a one-time purchase, not a subscription, with no auto-renewal. It removes the banner ad and unlocks batch compress without ads. The price is shown by Google Play in your currency before you buy.

LANGUAGES
English and Korean.

Questions or feedback: [contact email]
```

- 위 문단 "Premium"과 "Free users can watch one ad to try one batch run"은 코드에 있는 기능이다(결제 어댑터 `src/lib/billing/play.ts`, 광고 체험 `src/app/batch-gate.tsx`). 다만 실제 Play 결제와 실제 리워드 광고는 위 차단 사항 1, 2 때문에 아직 확인하지 못했다. 실결제를 검증하기 전에는 Premium 문단을 빼거나 "coming soon" 문구를 쓰지 말고(코드에 없는 약속이 된다) 문단 자체를 뺀다.
- `[contact email]`은 비어 있는 값이다(사용자 입력).

## 문장별 근거

| 문장 | 근거 |
|---|---|
| 프리셋 20/50/100/200/500 KB, 직접 입력 1~99,999 정수 | `src/components/TargetPicker.tsx`(`PRESETS`), `src/lib/targetKb.ts` |
| 원본 용량/해상도 표시, 결과 미리보기와 용량/해상도 | `src/app/index.tsx` |
| 화질을 먼저 낮추고, 부족하면 해상도를 줄인다 | `src/lib/compress/search.ts` 머리 주석 |
| 1 KB = 1,000 bytes | `src/lib/compress/compress.ts` (`BYTES_PER_KB`) |
| 이미 작으면 그대로 두고 안내, 원본보다 커지지 않음 | `compress.ts`(`unchanged`), `i18n.ts`(`alreadySmall`) |
| 목표 도달 불가 시 안내 + 가장 작은 결과 | `i18n.ts`(`cannotReach`), `search.ts`(`MIN_QUALITY`, `MIN_SCALE`) |
| 갤러리 저장, 공유 | `src/app/index.tsx`(`save`, `share`) |
| 사진을 서버로 올리지 않음, 압축에 인터넷 불필요 | `src`에 `fetch`/XMLHttpRequest 없음(검색 확인). 압축 경로는 `expo-image-manipulator`/`expo-file-system`만 사용. 비행기 모드에서 직접 실행해 본 것은 아니다(미확인) |
| 최대 20장 일괄, "Save all"은 목표 도달분만, 이미 작은 장/미달 장은 저장 제외 | `src/lib/batch/types.ts`(`MAX_BATCH`), `docs/screens.md` D1, `src/lib/batch/session.ts`(`saveCandidates`) |
| 무료 사용자는 광고 1편 시청으로 일괄 처리 1회 체험 | `src/app/batch-gate.tsx`, `src/lib/batch/trial.ts` (실제 광고 동작은 미확인) |
| 홈 하단 배너, 저장/공유 전 전면광고 없음 | `src/components/AdBanner.tsx`(홈에서만 사용), `src`에 Interstitial/AppOpen 없음(검색 확인) |
| 프리미엄 = 일회성, 구독 아님, 광고 제거 + 일괄 처리 | `src/lib/i18n.ts`(`premiumOneTime`, `premiumBenefit*`) |
| 가격은 Play가 현지 통화로 표시 | `src/app/premium.tsx`(Play 응답 문자열만 표시. 실제 응답은 미확인) |
| 언어 en/ko | `src/lib/i18n.ts` |

## 일부러 쓰지 않은 것

- "광고 없음", "No ads"(무료 버전에는 배너가 있다. 프리미엄만 광고 제거이며 실결제는 미확인).
- 순위, 다운로드 수, 사용자 수, 속도 수치, "가장 정확한" 같은 비교 표현(근거 없음).
- 압축 전 예상 용량(`CLAUDE.md`의 차별점에 있으나 현재 홈 화면 코드에는 없다), HEIC 변환/별도 리사이즈 화면(코드에 전용 기능 없음), 서명 전용 기능(전용 기능은 없고 직접 입력으로 20 KB를 고르는 것뿐이다).
- 위치정보(EXIF) 제거(결과 JPEG에 EXIF가 남는지 미확인: `docs/data.md` 10절).
- iOS 관련 문구(Android 먼저).

## 그래픽 에셋 (미준비)

- 앱 아이콘: `assets/icon.png`는 Expo 기본 템플릿 아이콘으로 보인다(이미지를 직접 열어 확인). 교체 필요.
- 스크린샷, 피처 그래픽(1024x500): `store/`, `docs/store/` 어디에도 없다.
