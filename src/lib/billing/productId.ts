// Play 상품 ID 검증과 빌드 설정 덮어쓰기 (순수 함수). 기본값은 types.ts 의 PREMIUM_PRODUCT_ID.
// EXPO_PUBLIC_PLAY_PREMIUM_PRODUCT_ID 로 덮어쓸 수 있다. 값은 외부 입력이므로 형식이 맞을 때만 쓰고, 아니면 기본값으로 돌아간다.
// 형식(보수적으로 잡은 값): 소문자/숫자로 시작, 소문자·숫자·밑줄·마침표만, 최대 40자.
// 이 규칙은 Play Console 공식 문서에서 직접 확인하지 못했다(미확인). 실제 상품이 이 형식과 다르면 여기만 고친다.
import { PREMIUM_PRODUCT_ID } from './types.ts';

export const PLAY_PRODUCT_ID_PATTERN = /^[a-z0-9][a-z0-9._]{0,39}$/;

export function isValidPlayProductId(value: unknown): value is string {
  return typeof value === 'string' && PLAY_PRODUCT_ID_PATTERN.test(value);
}

/**
 * 빌드 설정 값(공백 제거 후)이 올바른 상품 ID면 그 값, 없거나 잘못됐으면 기본값을 돌려준다.
 * 잘못된 값 때문에 앱이 죽거나 다른 문자열이 Play 호출로 넘어가지 않게 하기 위해 던지지 않는다.
 */
export function resolvePremiumProductId(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return PREMIUM_PRODUCT_ID;
  const trimmed = raw.trim();
  return isValidPlayProductId(trimmed) ? trimmed : PREMIUM_PRODUCT_ID;
}
