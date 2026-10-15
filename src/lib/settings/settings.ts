// 설정 화면(S)의 표시 규칙 (docs/screens.md 2-2, 확정 D6). 순수 함수: React/네이티브에 의존하지 않는다.
import type { EntitlementState } from '../billing/entitlement.ts';

/** 사설/루프백/링크로컬/예약 IPv4(또는 IPv4 로 해석될 수 있는 숫자 호스트)인가. 방침 링크로 쓸 수 없는 호스트. */
function isBlockedNumericHost(host: string): boolean {
  if (!/^[\d.]+$/.test(host)) return false; // 이름 호스트는 별도 검사
  const parts = host.split('.');
  // 점 4개 형식이 아닌 숫자 호스트(127.1, 2130706433 등)는 IP 로 해석될 수 있어 거부한다. 앞자리 0(8진수 해석)도 거부.
  if (parts.length !== 4 || parts.some((p) => !/^(0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255)) return true;
  const [a, b] = parts.map(Number);
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT)
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224 // 멀티캐스트/예약
  );
}

/**
 * 개인정보처리방침 링크로 쓸 수 있는 URL인가. 빌드 환경 값(EXPO_PUBLIC_PRIVACY_POLICY_URL)은 외부 문자열이므로 검증한다.
 * - https 만 허용한다(http, javascript:, intent:, file: 등 거부). 앞뒤 공백은 제거하고, 안에 공백/제어 문자(C0, DEL, C1)가 있으면 거부한다.
 * - 호스트는 영문/숫자/점/하이픈(+선택 포트)만 허용한다. 계정 정보(user@host)는 거부한다.
 * - localhost(와 *.localhost), 사설/루프백/링크로컬 IP, 포트 0 은 거부한다.
 * - 스킴과 호스트는 소문자로 정규화해 돌려준다(경로/쿼리/해시는 그대로).
 * - 값이 없거나 형식이 틀리면 null: 행을 숨긴다(URL 없이 링크를 두지 않는다).
 */
export function parsePolicyUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  if (url === '' || url.length > 2048) return null;
  const m = /^https:\/\/([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)(?::(\d{1,5}))?([/?#]\S*)?$/i.exec(url);
  if (!m) return null;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(url)) return null;
  const host = m[1].toLowerCase();
  if (m[2] !== undefined) {
    const port = Number(m[2]);
    if (port < 1 || port > 65535) return null;
  }
  if (host === 'localhost' || host.endsWith('.localhost')) return null;
  if (isBlockedNumericHost(host)) return null;
  return `https://${host}${m[2] !== undefined ? `:${m[2]}` : ''}${m[3] ?? ''}`;
}

/** 앱 버전 표시 문자열. 외부 값(Constants)이므로 문자열이고 짧을 때만 쓴다. 아니면 null(행을 숨긴다). */
export function normalizeVersion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  return v !== '' && v.length <= 32 ? v : null;
}

export type SettingsPlan = 'loading' | 'free' | 'premium';

/**
 * 구매 상태 표시. 홈이 [광고 제거]를 내는 규칙(free 이고 basis !== 'none')과 같다.
 * loading(캐시 읽기 전)과 free/none(캐시 없음 + Play 확인 전: 재설치한 프리미엄 사용자일 수 있다)에서는 무료/프리미엄을 단정하지 않는다.
 */
export function planOf(entitlement: EntitlementState): SettingsPlan {
  if (entitlement.status === 'loading') return 'loading';
  if (entitlement.status === 'premium') return 'premium';
  return entitlement.basis === 'none' ? 'loading' : 'free';
}

export type SettingsInput = {
  entitlement: EntitlementState;
  /** UMP(SDK)가 개인정보 선택 재설정이 필요하다고 알렸는가. 앱은 이 값을 복사 저장하지 않는다(메모리의 SDK 판정). */
  privacyOptionsRequired: boolean;
  /** parsePolicyUrl 결과 */
  policyUrl: string | null;
};

export type SettingsLayout = {
  plan: SettingsPlan;
  /** [프리미엄 받기] 행: 무료일 때만 */
  showGetPremium: boolean;
  /** [개인정보 선택] 행: 무료이고 UMP 가 필요하다고 알릴 때만 (D6) */
  showPrivacyChoices: boolean;
  /** 광고와 개인정보 섹션: 보일 행이 하나도 없으면 제목도 숨긴다. 프리미엄이면 섹션 전체 숨김 */
  showAdsSection: boolean;
  /** 방침 링크 행: URL 이 유효할 때만 */
  showPolicy: boolean;
};

export function decideSettingsLayout(input: SettingsInput): SettingsLayout {
  const plan = planOf(input.entitlement);
  const showPrivacyChoices = plan === 'free' && input.privacyOptionsRequired === true;
  return {
    plan,
    showGetPremium: plan === 'free',
    showPrivacyChoices,
    showAdsSection: showPrivacyChoices,
    showPolicy: input.policyUrl !== null,
  };
}
