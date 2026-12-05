import { StudioError, studioOrigin } from './studio';

const clerkOrigin = 'https://clerk.autocut.getstanley.ai';
const clerkVersion = '2026-05-12';

type SecretEnv = { STANLEY_STUDIO_TOKEN?: string; CLERK_CLIENT?: string; STUDIO_URL?: string };

export function studioBase(env: SecretEnv) {
  const configured = env.STUDIO_URL?.trim();
  if (!configured) return studioOrigin;
  const url = new URL(configured);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' && url.pathname !== '') {
    throw new StudioError('STANLEY_STUDIO_URL must be an https origin.', false);
  }
  return url.origin;
}

export function studioConfigured(env: SecretEnv) {
  return Boolean(env.STANLEY_STUDIO_TOKEN?.trim() || env.CLERK_CLIENT?.trim());
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export async function studioToken(env: SecretEnv, fetchImpl: typeof fetch = fetch) {
  const bearer = env.STANLEY_STUDIO_TOKEN?.trim();
  if (bearer) return bearer;
  const client = env.CLERK_CLIENT?.trim();
  if (!client) throw new StudioError('Stanley Studio is not signed in.', false);
  const headers = { Cookie: `__client=${client}`, Origin: studioOrigin };
  const clientUrl = `${clerkOrigin}/v1/client?__clerk_api_version=${clerkVersion}`;
  const response = await fetchImpl(clientUrl, { headers, signal: AbortSignal.timeout(15_000) });
  const payload = asRecord(await response.json().catch(() => null));
  const body = asRecord(payload?.response) ?? payload;
  const sessions = Array.isArray(body?.sessions) ? body.sessions : [];
  const active = sessions.map(asRecord).find(session => session?.status === 'active' || session?.status === undefined);
  const sessionId = typeof body?.last_active_session_id === 'string' ? body.last_active_session_id : active?.id;
  if (!response.ok || typeof sessionId !== 'string') throw new StudioError('Stanley Studio is not signed in.', false);
  const tokenResponse = await fetchImpl(
    `${clerkOrigin}/v1/client/sessions/${encodeURIComponent(sessionId)}/tokens?__clerk_api_version=${clerkVersion}`,
    { method: 'POST', headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: '', signal: AbortSignal.timeout(15_000) },
  );
  const tokenBody = asRecord(await tokenResponse.json().catch(() => null));
  const jwt = typeof tokenBody?.jwt === 'string' ? tokenBody.jwt : typeof tokenBody?.token === 'string' ? tokenBody.token : '';
  if (!tokenResponse.ok || !jwt) throw new StudioError('Stanley Studio is not signed in.', false);
  return jwt;
}
