// 오룬카 게임 로그인 페이지(/orunka/login/)의 순수 검사 함수 — node 로 단위 시험한다(scripts/test-orunka-login.mjs).
// 계약: OrunkaUnity/tools/cloud/README.md — cb 는 127.0.0.1 임시 수신(맥·윈도우) 또는 orunka://auth(iPhone)만.
export function validCb(cb: string | null): boolean {
  if (!cb) return false;
  if (cb === 'orunka://auth') return true;
  const m = /^http:\/\/127\.0\.0\.1:(\d{4,5})\/[A-Za-z0-9/_-]*$/.exec(cb);
  if (!m) return false;
  const port = +m[1];
  return port >= 1024 && port <= 65535;
}

export function validState(s: string | null): boolean {
  return !!s && /^[A-Za-z0-9_-]{8,128}$/.test(s);
}

/** 받는 쪽으로 돌려보낼 주소 — cb 에는 쿼리가 없다(검사로 막힘) */
export function backUrl(cb: string, state: string, kv: Record<string, string>): string {
  const q = new URLSearchParams({ state, ...kv });
  return `${cb}?${q.toString()}`;
}

// ---- Sign in with Apple(웹, 리디렉트 + fragment) -------------------------------------------------
// Services ID com.seanson.orunka.signin(주 App ID com.seanson.orunka) · 도메인 hub.seanson.com · Return URL 이 페이지.
// 범위(scope)를 안 받는다 → 이름·이메일을 안 받음(Apple 규칙상 scope 가 없어야 response_mode=fragment 가능 — 정적 페이지라 form_post 를 못 받는다).
// nonce: 페이지가 원래 값을 만들어 Apple 엔 SHA-256(hex)을, 게임엔 원래 값을 넘긴다 → 게임이 Firebase signInWithIdp(&nonce=원래 값).
// 게임의 cb·state 는 Apple 을 다녀오는 동안 sessionStorage 에 둔다(Return URL 은 쿼리 없이 정확히 같아야 함).
export const APPLE_CLIENT = 'com.seanson.orunka.signin';
export const APPLE_REDIRECT = 'https://hub.seanson.com/orunka/login/';
export const APPLE_SS = 'orunka.login.apple';
export type AppleSaved = { cb: string; state: string; as: string; nonce: string; why?: string };

export function appleAuthUrl(appleState: string, nonceHash: string): string {
  const q: Record<string, string> = {
    client_id: APPLE_CLIENT, redirect_uri: APPLE_REDIRECT, response_type: 'code id_token', response_mode: 'fragment',
    state: appleState, nonce: nonceHash,
  };
  return 'https://appleid.apple.com/auth/authorize?' + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

export function randomHex(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Apple 에서 돌아온 fragment(#code=…&id_token=…&state=…) + 떠나기 전 저장값 → 게임으로 보낼 값 또는 오류 문구 */
export function appleReturn(fragment: string, saved: AppleSaved | null):
  { ok: true; cb: string; state: string; kv: Record<string, string> } | { ok: false; msg: string; cb?: string; state?: string } {
  const f = new URLSearchParams(fragment.replace(/^#/, ''));
  if (!saved || !validCb(saved.cb) || !validState(saved.state))
    return { ok: false, msg: 'Apple 로그인 전에 열었던 게임 정보가 없습니다. 게임에서 로그인을 다시 눌러 주십시오.' };
  if (f.get('state') !== saved.as) return { ok: false, msg: 'Apple 응답이 올바르지 않습니다(state). 다시 해 주십시오.' };
  const err = f.get('error');
  if (err) return { ok: false, msg: err === 'user_cancelled_authorize' ? 'Apple 로그인을 취소했습니다.' : `Apple 로그인 실패: ${err}`, cb: saved.cb, state: saved.state };
  const idt = f.get('id_token');
  if (!idt || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idt)) return { ok: false, msg: 'Apple 이 토큰을 주지 않았습니다. 다시 해 주십시오.', cb: saved.cb, state: saved.state };
  return { ok: true, cb: saved.cb, state: saved.state, kv: { idt, prov: 'apple.com', nonce: saved.nonce, code: f.get('code') || '' } };
}

// ---- Google 리디렉트(iPhone 앱 시트용) ---------------------------------------------------------
// iPhone ASWebAuthenticationSession 시트에서는 GIS 팝업이 원래 페이지를 덮어써서 콜백이 안 돌아온다 →
// cb=orunka://auth 일 때만 OAuth 암시적 흐름(response_type=id_token, fragment)으로 이 페이지에 돌아온다.
// 전제: GOOGLE_CLIENT 의 '승인된 리디렉션 URI'에 GOOGLE_REDIRECT 가 등록돼 있어야 한다(없으면 Google 이 redirect_uri_mismatch).
// nonce 는 Google 이 요구해서 보낼 뿐(원래 값 그대로) 게임에는 안 넘긴다 — 게임은 google.com 에 nonce 를 안 붙인다(Cloud.cs).
export const GOOGLE_REDIRECT = APPLE_REDIRECT;
// 오룬카 전용 Google 클라이언트(2026-10-05, Sean 'admin 말고 별도 로그인으로') — orunka-game 프로젝트 '오룬카 로그인',
// 브랜딩 = 오룬카(홈 /orunka/, 개인정보 /orunka/privacy/), 원본 https://hub.seanson.com · 리디렉트 GOOGLE_REDIRECT.
// Firebase(orunka-game) Google 공급자 웹 클라이언트는 hub 클라이언트 그대로(admin 「서버 저장」 패널이 hub 토큰을 씀) +
// 이 클라이언트를 '외부 프로젝트 클라이언트 ID 허용 목록'에 넣어 둠 — 빼면 게임 Google 로그인이 INVALID_IDP_RESPONSE(aud)로 막힌다.
export const GOOGLE_CLIENT = '604275267710-osphbssbca4v37v41ccnnm0kt53ofiia.apps.googleusercontent.com';
export const GOOGLE_SS = 'orunka.login.google';
export function googleAuthUrl(clientId: string, gs: string, nonce: string): string {
  const q: Record<string, string> = {
    client_id: clientId, redirect_uri: GOOGLE_REDIRECT, response_type: 'id_token', scope: 'openid email',
    state: gs, nonce, prompt: 'select_account',
  };
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}
export function googleReturn(fragment: string, saved: AppleSaved | null):
  { ok: true; cb: string; state: string; kv: Record<string, string> } | { ok: false; msg: string; cb?: string; state?: string } {
  const f = new URLSearchParams(fragment.replace(/^#/, ''));
  if (!saved || !validCb(saved.cb) || !validState(saved.state))
    return { ok: false, msg: 'Google 로그인 전에 열었던 게임 정보가 없습니다. 게임에서 로그인을 다시 눌러 주십시오.' };
  if (f.get('state') !== saved.as) return { ok: false, msg: 'Google 응답이 올바르지 않습니다(state). 다시 해 주십시오.' };
  const err = f.get('error');
  if (err) return { ok: false, msg: err === 'access_denied' ? 'Google 로그인을 취소했습니다.' : `Google 로그인 실패: ${err}`, cb: saved.cb, state: saved.state };
  const idt = f.get('id_token');
  if (!idt || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idt)) return { ok: false, msg: 'Google 이 토큰을 주지 않았습니다. 다시 해 주십시오.', cb: saved.cb, state: saved.state };
  return { ok: true, cb: saved.cb, state: saved.state, kv: { idt, prov: 'google.com' } };
}
