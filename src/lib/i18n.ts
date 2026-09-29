const en = {
  title: 'KBFit',
  subtitle: 'Compress a photo to an exact file size',
  pick: 'Choose a photo',
  change: 'Choose another photo',
  original: 'Original',
  target: 'Target size',
  custom: 'Custom (KB)',
  compress: 'Compress',
  working: 'Compressing…',
  result: 'Result',
  save: 'Save to gallery',
  share: 'Share',
  saved: 'Saved to your gallery.',
  saveFail: 'Could not save. Check the photo permission.',
  permission: 'Photo permission is needed to choose a photo.',
  invalidTarget: 'Enter a size of 1 KB or more.',
  alreadySmall: 'This photo is already under the target size. No changes were made.',
  cannotReach: 'Could not get under the target without making the image extremely small. This is the smallest result.',
  hit: 'Target reached',
  privacy: 'Everything happens on your device. Photos never leave your phone.',
  error: 'Something went wrong. Please try again.',
};

const ko: typeof en = {
  title: 'KBFit',
  subtitle: '사진을 원하는 용량으로 정확히 줄여요',
  pick: '사진 선택',
  change: '다른 사진 선택',
  original: '원본',
  target: '목표 용량',
  custom: '직접 입력 (KB)',
  compress: '압축하기',
  working: '압축 중…',
  result: '결과',
  save: '갤러리에 저장',
  share: '공유',
  saved: '갤러리에 저장했어요.',
  saveFail: '저장하지 못했어요. 사진 권한을 확인해 주세요.',
  permission: '사진을 고르려면 사진 접근 권한이 필요해요.',
  invalidTarget: '1KB 이상의 용량을 입력해 주세요.',
  alreadySmall: '이미 목표 용량 이하예요. 원본을 그대로 사용해요.',
  cannotReach: '이미지를 극단적으로 줄이지 않고는 목표에 맞출 수 없어요. 가장 작게 만든 결과예요.',
  hit: '목표 달성',
  privacy: '모든 처리는 기기 안에서만 이뤄져요. 사진은 밖으로 나가지 않아요.',
  error: '문제가 생겼어요. 다시 시도해 주세요.',
};

export type StringKey = keyof typeof en;

const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? 'en';
const dict = locale.toLowerCase().startsWith('ko') ? ko : en;

export function t(key: StringKey): string {
  return dict[key];
}
