import { randomUUID } from 'expo-crypto';
import { getSession } from '../auth';
import { ApiError } from './errors';

export { ApiError } from './errors';

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown, requestId?: string): Promise<T> {
  if (!/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*(?:\?[^#]*)?$/i.test(path)) {
    throw new ApiError(422, 'invalid_input', 'Check the API path.');
  }
  const base = process.env.EXPO_PUBLIC_STANCONNECT_API_URL?.replace(/\/+$/, '');
  if (!base) throw new ApiError(503, 'setup_required', 'The Stan CONNECT API is not configured.');
  const session = await getSession();
  if (!session) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.');

  const httpMethod = method.toUpperCase();
  const headers: Record<string, string> = { Authorization: `Bearer ${session.access_token}` };
  if (httpMethod !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['Idempotency-Key'] = requestId ?? randomUUID();
  }

  let response: Response;
  let payload: { data?: T; error?: { code: string; message: string } };
  try {
    response = await fetch(`${base}/api${path}`, {
      method: httpMethod,
      headers,
      credentials: 'omit',
      redirect: 'error',
      body: httpMethod === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    payload = await response.json();
  } catch {
    throw new ApiError(503, 'unavailable', 'Stan CONNECT could not be reached. Try again.');
  }
  if (!response.ok || !payload || !Object.hasOwn(payload, 'data')) {
    throw new ApiError(response.status, payload?.error?.code ?? 'unavailable', payload?.error?.message ?? 'The request could not be completed.');
  }
  return payload.data as T;
}

export const read = <T = unknown>(path: string): Promise<T> => api<T>(path);
