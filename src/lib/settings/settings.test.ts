import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EntitlementState } from '../billing/entitlement.ts';
import { decideSettingsLayout, normalizeVersion, parsePolicyUrl, planOf } from './settings.ts';

const loading: EntitlementState = { status: 'loading' };
const freePlay: EntitlementState = { status: 'free', basis: 'play' };
const freeNone: EntitlementState = { status: 'free', basis: 'none' };
const premiumPlay: EntitlementState = { status: 'premium', basis: 'play' };
const premiumCache: EntitlementState = { status: 'premium', basis: 'cache' };

test('parsePolicyUrl: 정상 https URL 은 그대로(앞뒤 공백 제거)', () => {
  assert.equal(parsePolicyUrl('https://example.com/privacy'), 'https://example.com/privacy');
  assert.equal(parsePolicyUrl('  https://example.com/privacy  '), 'https://example.com/privacy');
  assert.equal(parsePolicyUrl('https://203.0.113.5/p'), 'https://203.0.113.5/p'); // 공인 IP 는 형식상 허용
  assert.equal(parsePolicyUrl('https://example.com:8443/p'), 'https://example.com:8443/p');
  assert.equal(parsePolicyUrl('https://user.github.io/kbfit/privacy.html'), 'https://user.github.io/kbfit/privacy.html');
});

test('parsePolicyUrl: 스킴/호스트는 소문자로 정규화하고 경로/쿼리/해시의 대소문자는 보존', () => {
  assert.equal(parsePolicyUrl('HTTPS://Example.COM/A?B=c#D'), 'https://example.com/A?B=c#D');
  assert.equal(parsePolicyUrl('Https://Example.com:8443/P'), 'https://example.com:8443/P');
  assert.equal(parsePolicyUrl('  HTTPS://EXAMPLE.com  '), 'https://example.com');
});

test('parsePolicyUrl: http(평문)는 거부', () => {
  assert.equal(parsePolicyUrl('http://example.com'), null);
  assert.equal(parsePolicyUrl('HTTP://example.com/privacy'), null);
});

test('parsePolicyUrl: localhost/사설/루프백/링크로컬 주소와 포트 0 은 거부', () => {
  for (const bad of [
    'https://localhost/p',
    'https://LOCALHOST:8443/p',
    'https://app.localhost/p',
    'https://127.0.0.1/p',
    'https://127.1/p',
    'https://10.0.0.5/p',
    'https://172.16.0.1/p',
    'https://172.31.255.255/p',
    'https://192.168.0.10/p',
    'https://169.254.169.254/p',
    'https://0.0.0.0/p',
    'https://100.64.0.1/p',
    'https://010.0.0.1/p',
    'https://256.1.1.1/p',
    'https://2130706433/p',
    'https://example.com:0/p',
    'https://example.com:00/p',
  ]) {
    assert.equal(parsePolicyUrl(bad), null, bad);
  }
  assert.equal(parsePolicyUrl('https://172.15.0.1/p'), 'https://172.15.0.1/p'); // 사설 범위 밖
  assert.equal(parsePolicyUrl('https://172.32.0.1/p'), 'https://172.32.0.1/p');
  assert.equal(parsePolicyUrl('https://localhost.example.com/p'), 'https://localhost.example.com/p'); // 이름이 비슷할 뿐
});

test('parsePolicyUrl: 값이 없거나 문자열이 아니면 null (행 숨김)', () => {
  assert.equal(parsePolicyUrl(undefined), null);
  assert.equal(parsePolicyUrl(null), null);
  assert.equal(parsePolicyUrl(''), null);
  assert.equal(parsePolicyUrl('   '), null);
  assert.equal(parsePolicyUrl(123), null);
  assert.equal(parsePolicyUrl({}), null);
});

test('parsePolicyUrl: http(s) 가 아닌 스킴은 거부', () => {
  for (const bad of [
    'javascript:alert(1)',
    'intent://x#Intent;scheme=https;end',
    'file:///etc/passwd',
    'ftp://example.com/p',
    'market://details?id=a.b',
    'content://x/y',
    'data:text/html,hi',
    '//example.com/p',
    'example.com/privacy',
    'kbfit://settings',
  ]) {
    assert.equal(parsePolicyUrl(bad), null, bad);
  }
});

test('parsePolicyUrl: 호스트가 없거나 이상하면 거부', () => {
  for (const bad of [
    'https://',
    'https:///path',
    'https://.example.com',
    'https://example.com.',
    'https://-example.com',
    'https://exa mple.com',
    'https://exa_mple.com',
    'https://example.com:99999/p',
    'https://example.com:/p',
    'https://example.com:abc/p',
  ]) {
    assert.equal(parsePolicyUrl(bad), null, bad);
  }
});

test('parsePolicyUrl: 계정 정보(user@host)와 공백/제어 문자는 거부', () => {
  assert.equal(parsePolicyUrl('https://user:pw@example.com/p'), null);
  assert.equal(parsePolicyUrl('https://good.com@evil.com/p'), null);
  assert.equal(parsePolicyUrl('https://example.com/a b'), null);
  assert.equal(parsePolicyUrl('https://example.com/a\nb'), null);
  assert.equal(parsePolicyUrl('https://example.com/a\u0000b'), null);
  assert.equal(parsePolicyUrl('https://example.com/\u007f'), null);
  assert.equal(parsePolicyUrl('https://example.com/a\u0085b'), null); // C1 제어 문자
  assert.equal(parsePolicyUrl('https://example.com/a\u009fb'), null);
  assert.equal(parsePolicyUrl('https://example.com/a\u0080'), null);
});

test('parsePolicyUrl: 너무 긴 값은 거부', () => {
  assert.equal(parsePolicyUrl('https://example.com/' + 'a'.repeat(2100)), null);
  assert.equal(parsePolicyUrl('https://example.com/' + 'a'.repeat(100)) !== null, true);
});

test('normalizeVersion', () => {
  assert.equal(normalizeVersion('1.0.0'), '1.0.0');
  assert.equal(normalizeVersion(' 1.2.3 '), '1.2.3');
  assert.equal(normalizeVersion(''), null);
  assert.equal(normalizeVersion(undefined), null);
  assert.equal(normalizeVersion(1), null);
  assert.equal(normalizeVersion('x'.repeat(33)), null);
});

test('planOf: loading 과 free/none(Play 확인 전)은 단정하지 않는다 (홈의 isFree 와 같은 규칙)', () => {
  assert.equal(planOf(loading), 'loading');
  assert.equal(planOf(freeNone), 'loading');
  assert.equal(planOf(freePlay), 'free');
  assert.equal(planOf({ status: 'free', basis: 'unverified' }), 'free');
  assert.equal(planOf(premiumPlay), 'premium');
  assert.equal(planOf(premiumCache), 'premium');
});

test('레이아웃: 무료 + UMP 필요 -> 프리미엄 받기와 개인정보 선택이 보이고 섹션도 있다', () => {
  const l = decideSettingsLayout({ entitlement: freePlay, privacyOptionsRequired: true, policyUrl: null });
  assert.deepEqual(l, {
    plan: 'free',
    showGetPremium: true,
    showPrivacyChoices: true,
    showAdsSection: true,
    showPolicy: false,
  });
});

test('레이아웃(D6): UMP 가 필요하다고 알리지 않으면 개인정보 행도 섹션 제목도 없다', () => {
  const l = decideSettingsLayout({ entitlement: freePlay, privacyOptionsRequired: false, policyUrl: null });
  assert.equal(l.showPrivacyChoices, false);
  assert.equal(l.showAdsSection, false);
});

test('레이아웃: 프리미엄이면 구매 행과 광고/개인정보 섹션이 모두 없다 (UMP 필요여부와 무관)', () => {
  for (const e of [premiumPlay, premiumCache]) {
    const l = decideSettingsLayout({ entitlement: e, privacyOptionsRequired: true, policyUrl: 'https://example.com/p' });
    assert.equal(l.plan, 'premium');
    assert.equal(l.showGetPremium, false);
    assert.equal(l.showPrivacyChoices, false);
    assert.equal(l.showAdsSection, false);
    assert.equal(l.showPolicy, true);
  }
});

test('레이아웃: 판정 전(loading)에는 구매/개인정보 행을 내지 않는다', () => {
  const l = decideSettingsLayout({ entitlement: loading, privacyOptionsRequired: true, policyUrl: null });
  assert.equal(l.plan, 'loading');
  assert.equal(l.showGetPremium, false);
  assert.equal(l.showPrivacyChoices, false);
  assert.equal(l.showAdsSection, false);
});

test('레이아웃: free/none 이면 loading 처럼 구매/개인정보 행을 내지 않는다 (홈이 [광고 제거]를 숨기는 상태와 일치)', () => {
  const l = decideSettingsLayout({ entitlement: freeNone, privacyOptionsRequired: true, policyUrl: null });
  assert.equal(l.plan, 'loading');
  assert.equal(l.showGetPremium, false);
  assert.equal(l.showPrivacyChoices, false);
  assert.equal(l.showAdsSection, false);
});

test('레이아웃: free/unverified(확인 실패)는 무료로 보고 구매 행을 낸다', () => {
  const l = decideSettingsLayout({
    entitlement: { status: 'free', basis: 'unverified' },
    privacyOptionsRequired: false,
    policyUrl: null,
  });
  assert.equal(l.plan, 'free');
  assert.equal(l.showGetPremium, true);
});

test('레이아웃: 방침 링크는 유효한 URL 이 있을 때만 (URL 없으면 행 숨김)', () => {
  assert.equal(
    decideSettingsLayout({ entitlement: freePlay, privacyOptionsRequired: false, policyUrl: parsePolicyUrl('') }).showPolicy,
    false,
  );
  assert.equal(
    decideSettingsLayout({
      entitlement: freePlay,
      privacyOptionsRequired: false,
      policyUrl: parsePolicyUrl('https://example.com/p'),
    }).showPolicy,
    true,
  );
});

test('레이아웃: privacyOptionsRequired 는 정확히 true 일 때만 (외부 값 방어)', () => {
  const l = decideSettingsLayout({
    entitlement: freePlay,
    privacyOptionsRequired: 'true' as unknown as boolean,
    policyUrl: null,
  });
  assert.equal(l.showPrivacyChoices, false);
});
