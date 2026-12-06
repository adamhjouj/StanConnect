import { describe, expect, test } from 'bun:test';
import { isSignInLink, readAuthReturn } from './callback';

// Returns captured from Supabase Auth's `/verify` page and from Facebook's login, with the tokens shortened.
const session = 'stanconnect://auth/callback#access_token=access&expires_at=1796588073&expires_in=3600&refresh_token=refresh&sb=&token_type=bearer&type=magiclink';
const reused = 'stanconnect://auth/callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=';
const facebook = 'stanconnect://auth/callback?code=2f9a6f0e-6f0b-4b8e-9d55-6c1c7c0a1b2c';

describe('readAuthReturn', () => {
  test('a link from our email template carries a token hash', () => {
    expect(readAuthReturn('stanconnect://auth/callback?token_hash=abc123')).toEqual({ kind: 'token', tokenHash: 'abc123' });
  });

  test('a link from Supabase’s own email template, sent without PKCE, carries the session', () => {
    expect(readAuthReturn(session)).toEqual({ kind: 'session', accessToken: 'access', refreshToken: 'refresh' });
    expect(readAuthReturn('https://stan.typefloat.com/auth/callback' + session.slice(session.indexOf('#'))).kind).toBe('session');
  });

  test('opening a link again says it expired, rather than that Facebook was turned down', () => {
    expect(readAuthReturn(reused)).toEqual({ kind: 'link-failed' });
  });

  test('Facebook returns a code, a refusal or a failure', () => {
    expect(readAuthReturn(facebook)).toEqual({ kind: 'code', code: '2f9a6f0e-6f0b-4b8e-9d55-6c1c7c0a1b2c' });
    expect(readAuthReturn('stanconnect://auth/callback?error=access_denied&error_description=Permissions+error').kind).toBe('declined');
    expect(readAuthReturn('stanconnect://auth/callback?error=server_error&error_description=Error+getting+user+email+from+external+provider'))
      .toEqual({ kind: 'failed', reason: 'Error getting user email from external provider' });
  });
});

describe('isSignInLink', () => {
  test('only emailed links count', () => {
    expect(isSignInLink(session)).toBe(true);
    expect(isSignInLink(reused)).toBe(true);
    expect(isSignInLink('stanconnect://auth/callback?token_hash=abc123')).toBe(true);
    expect(isSignInLink(facebook)).toBe(false);
    expect(isSignInLink('not a url')).toBe(false);
  });
});
