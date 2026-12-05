import { apiConfig, createApi } from '../../server/api';
import { operator, project, requireDemo } from '../scripts/operator';

// For the local browser suite. The production server always calls Meta.
const callback = 'https://instagram-test.example.test/api/instagram/callback';
const appId = '100000000000000';
const profiles = ['invited', 'group-a', 'group-b', 'group-guest'];

async function simulatedMeta(url: URL, init: RequestInit) {
  const request = new Request(url, init);
  if (url.href === 'https://api.instagram.com/oauth/access_token' && request.method === 'POST' && init.body instanceof FormData) {
    const form = Object.fromEntries(init.body);
    const index = profiles.findIndex(profile => form.code === `synthetic-browser-consent-${profile}`);
    if (index >= 0 && form.client_id === appId && form.redirect_uri === callback) {
      return Response.json({ data: [{ access_token: `synthetic-browser-token-${index}`,
        user_id: `1999988887777666${index}`, permissions: 'instagram_business_basic' }] });
    }
  }
  if (url.hostname === 'graph.instagram.com' && /^\/v\d+\.\d+\/me$/.test(url.pathname)) {
    const token = url.searchParams.get('access_token') ?? request.headers.get('Authorization')?.replace(/^Bearer /, '');
    const index = profiles.findIndex((_, i) => token === `synthetic-browser-token-${i}`);
    if (index >= 0) return Response.json({ user_id: `1999988887777666${index}`,
      username: `stan.${profiles[index].replaceAll('-', '.')}.creator` });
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
    INSTAGRAM_CONFIG_ID: undefined, INSTAGRAM_REDIRECT_URI: callback, OPENAI_API_KEY: undefined, STANLEY_API_KEY: 'synthetic-key' });
  config.stanley!.baseUrl = `http://127.0.0.1:${config.port}/__fixture/stanley`;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(config.origin).hostname)) {
    throw new Error('APP_BASE_URL must also point to the local Expo web app.');
  }
  const app = createApi(config, { fetchMeta: simulatedMeta, avatarLookup: async () => null });
  const stanleyReplies = new Map<string, string>();
  Bun.serve({ hostname: '127.0.0.1', port: config.port, async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__fixture/instagram-return' && request.method === 'GET') {
      return app(new Request(callback + url.search));
    }
    if (url.pathname.startsWith('/__fixture/stanley/v1/requests')) {
      if (request.headers.get('Authorization') !== 'Bearer synthetic-key') return new Response(null, { status: 401 });
      const id = request.headers.get('Idempotency-Key')!;
      if (request.method === 'GET' && url.pathname.endsWith('/' + id)) {
        const answer = stanleyReplies.get(id);
        return answer ? Response.json({ id, status: 'completed', answer, network: 'telegram' })
          : Response.json({ error: 'not_found' }, { status: 404 });
      }
      if (request.method === 'POST' && url.pathname.endsWith('/requests')) {
        const { prompt } = await request.json() as { prompt: string };
        if (prompt.startsWith('Which creators make the most similar Instagram content to @stan.')) {
          stanleyReplies.set(id, JSON.stringify({ lane: 'Short videos about making software.', matches: [
            { handle: 'synthetic.dev', name: 'Synthetic Dev', reason: 'Both explain software projects in short videos.', topics: ['Software projects'] },
            { handle: 'synthetic.builds', name: 'Synthetic Builds', reason: 'Both document how they build student projects.', topics: ['Student projects'] },
          ] }));
          return Response.json({ id, status: 'pending' }, { status: 202 });
        }
        const { candidates, niches } = JSON.parse(prompt.split('\n').at(-1)!);
        if (JSON.stringify(candidates) !== '["@synthetic.tech"]' || !niches.includes('technology')) {
          return Response.json({ error: 'invalid_prompt' }, { status: 422 });
        }
        stanleyReplies.set(id, '@synthetic.tech');
        return Response.json({ id, status: 'pending' }, { status: 202 });
      }
      return new Response(null, { status: 404 });
    }
    return app(request);
  } });
  console.info(`Synthetic Instagram test gateway on 127.0.0.1:${config.port}`);
}
