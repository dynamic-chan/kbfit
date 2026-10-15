// 설정 화면이 쓰는 빌드 환경 값. 값은 저장소에 없다(커밋되지 않는 .env.local 이나 EAS 환경 변수로 주입).
// `process.env.EXPO_PUBLIC_X` 는 정적 점 표기로 써야 Metro가 치환한다(구조 분해/대괄호 표기 금지).
import { parsePolicyUrl } from './settings.ts';

/** 개인정보처리방침 URL. 값이 없거나 http(s) 형식이 아니면 null: 설정의 방침 링크 행을 숨긴다. */
export const PRIVACY_POLICY_URL: string | null = parsePolicyUrl(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL);
