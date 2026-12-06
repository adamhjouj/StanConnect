import { DurableObject } from 'cloudflare:workers';

const lifetime = 2 * 60 * 60_000;
const headers = { 'cache-control': 'private, no-store' };

export class DemoActivity extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS calls (
      service TEXT PRIMARY KEY, count INTEGER NOT NULL, status INTEGER NOT NULL, at INTEGER NOT NULL
    )`);
  }

  read() {
    const rows = this.ctx.storage.sql.exec('SELECT * FROM calls WHERE at > ?', Date.now() - lifetime);
    return Object.fromEntries(rows.toArray().map(({ service, ...call }) => [service, call]));
  }

  async record(service, status) {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM calls WHERE at <= ?', now - lifetime);
    this.ctx.storage.sql.exec(
      `INSERT INTO calls (service, count, status, at) VALUES (?, 1, ?, ?)
       ON CONFLICT(service) DO UPDATE SET count = count + 1, status = excluded.status, at = excluded.at`,
      service, status, now,
    );
    await this.ctx.storage.setAlarm(now + lifetime);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/activity') return new Response(null, { status: 404 });
    const key = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!key) return new Response(null, { status: 401, headers });
    if (request.method === 'GET') return Response.json(await env.ACTIVITY.getByName(key).read(), { headers });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, POST' } });

    const service = request.headers.get('X-Demo-Service');
    const status = request.headers.get('X-Demo-Status');
    if (!['stanley', 'studio'].includes(service) || !/^(200|202)$/.test(status ?? '')) {
      return new Response(null, { status: 400, headers });
    }
    // The relay key writes to its hash. The key shared with viewers can only read this room.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
    const room = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    await env.ACTIVITY.getByName(room).record(service, Number(status));
    return new Response(null, { status: 204, headers });
  },
};
