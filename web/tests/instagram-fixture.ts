import { apiConfig, createApi } from '../../server/api';
import { operator, project, requireDemo } from '../scripts/operator';

// For the local browser suite. The production server always calls Meta.
const callback = 'https://instagram-test.example.test/api/instagram/callback';
const appId = '100000000000000';
const code = 'synthetic-browser-consent';
const accessToken = 'synthetic-browser-token';
const userId = '19999888877776665';

async function simulatedMeta(url: URL, init: RequestInit) {
  const request = new Request(url, init);
  if (url.href === 'https://api.instagram.com/oauth/access_token' && request.method === 'POST' && init.body instanceof FormData) {
    const form = Object.fromEntries(init.body);
    if (form.code === code && form.client_id === appId && form.redirect_uri === callback) {
      return Response.json({ data: [{ access_token: accessToken, user_id: userId, permissions: 'instagram_business_basic' }] });
    }
  }
  if (url.hostname === 'graph.instagram.com' && /^\/v\d+\.\d+\/me$/.test(url.pathname) &&
    (url.searchParams.get('access_token') === accessToken || request.headers.get('Authorization') === 'Bearer ' + accessToken)) {
    return Response.json({ user_id: userId, username: 'stan.invited.creator' });
  }
  return Response.json({ error: 'Unexpected fixture request' }, { status: 400 });
}

if (import.meta.main) {
  requireDemo();
  if (!project().local) throw new Error('The browser fixture requires a loopback test database.');
  const { data, error } = await operator().from('circles').select('id,is_demo');
  if (error || data?.length !== 1 || data[0].id !== '20000000-0000-4000-8000-000000000001' || !data[0].is_demo) {
    throw new Error('Seed the isolated local demo project first.');
  }
  const config = apiConfig({ ...Bun.env, INSTAGRAM_APP_ID: appId, INSTAGRAM_APP_SECRET: 'test-only',
    INSTAGRAM_REDIRECT_URI: callback, OPENAI_API_KEY: undefined });
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(config.origin).hostname)) {
    throw new Error('APP_BASE_URL must also point to the local Expo web app.');
  }
  const app = createApi(config, { fetchMeta: simulatedMeta });
  Bun.serve({ hostname: '127.0.0.1', port: config.port, fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__fixture/instagram-return' && request.method === 'GET') {
      return app(new Request(callback + url.search));
    }
    return app(request);
  } });
  console.info(`Synthetic Instagram test gateway on 127.0.0.1:${config.port}`);
}
