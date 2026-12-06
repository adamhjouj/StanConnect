/**
 * What came back to the auth callback. Supabase puts it in the query or in the fragment, depending on the flow:
 * - `token`: an emailed sign-in link made from our template (`web/supabase/templates/sign-in-link.html`).
 * - `session`: an emailed sign-in link made from Supabase's own template, which hosted Supabase sends. The link is
 *   asked for without PKCE (see `sendSignInLink`), so Supabase's `/verify` page comes back with the session itself.
 * - `code`: Facebook's login, which only the device that started it can exchange.
 * - `link-failed`: an emailed link that has expired or was already used.
 * - `declined`: the person turned Facebook down.
 */
export type AuthReturn =
  | { kind: 'token'; tokenHash: string }
  | { kind: 'session'; accessToken: string; refreshToken: string }
  | { kind: 'code'; code: string }
  | { kind: 'link-failed' }
  | { kind: 'declined' }
  | { kind: 'failed'; reason: string };

export function readAuthReturn(returnUrl: string): AuthReturn {
  const url = new URL(returnUrl);
  const fields = new URLSearchParams(url.hash.slice(1));
  url.searchParams.forEach((value, name) => fields.set(name, value));
  const tokenHash = fields.get('token_hash');
  if (tokenHash) return { kind: 'token', tokenHash };
  const accessToken = fields.get('access_token');
  const refreshToken = fields.get('refresh_token');
  if (accessToken && refreshToken) return { kind: 'session', accessToken, refreshToken };
  const code = fields.get('code');
  if (code) return { kind: 'code', code };
  const reason = fields.get('error_description') ?? '';
  // Supabase's `/verify` page says so when a link is opened a second time or too late.
  if (fields.get('error_code') === 'otp_expired' || /email link/i.test(reason)) return { kind: 'link-failed' };
  if (fields.get('error') === 'access_denied') return { kind: 'declined' };
  return { kind: 'failed', reason };
}

/** Whether a return to the auth callback came from an emailed sign-in link, rather than from Facebook. */
export function isSignInLink(returnUrl: string) {
  try {
    return ['token', 'session', 'link-failed'].includes(readAuthReturn(returnUrl).kind);
  } catch {
    return false;
  }
}
