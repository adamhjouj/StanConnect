import { Database } from 'bun:sqlite';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { BeeperError, beeperClient, readReply, tokenReader, type Beeper, type Target } from './beeper';

const hash = (text: string) => createHash('sha256').update(text).digest();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const lifetime = 5 * 60_000;
const retention = 7 * 24 * 60 * 60_000;

type Job = {
  id: string; prompt_hash: string; marker: string; cursor: string | null; pending_id: string | null;
  deadline: number; status: 'pending' | 'completed' | 'failed' | 'timed_out'; answer: string | null;
};

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export function stanleyApi(db: Database, apiKey: string, target: Target, beeper: Beeper, now = Date.now) {
  if (apiKey.length < 32) throw new Error('STANLEY_API_KEY must have at least 32 characters.');
  const authHeaderHash = hash('Bearer ' + apiKey);
  const scope = hash(JSON.stringify(target)).toString('hex');
  db.exec(`CREATE TABLE IF NOT EXISTS stanley_requests (
    scope TEXT NOT NULL, id TEXT NOT NULL, prompt_hash TEXT NOT NULL, marker TEXT NOT NULL,
    cursor TEXT, pending_id TEXT, deadline INTEGER NOT NULL, status TEXT NOT NULL, answer TEXT,
    PRIMARY KEY (scope, id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS stanley_one_pending ON stanley_requests(scope) WHERE status='pending';`);
  const find = db.query<Job, [string, string]>('SELECT * FROM stanley_requests WHERE scope=? AND id=?');
  const active = db.query<Job, [string]>("SELECT * FROM stanley_requests WHERE scope=? AND status='pending'");
  const finish = db.query("UPDATE stanley_requests SET status=?, answer=? WHERE scope=? AND id=? AND status='pending'");
  const result = (job: Job) => json({ id: job.id, status: job.status, answer: job.answer },
    job.status === 'pending' ? 202 : 200, {
      Location: '/v1/requests/' + job.id, ...(job.status === 'pending' ? { 'Retry-After': '2' } : {}),
    });

  async function inspect(job: Job) {
    if (job.deadline <= now()) {
      finish.run('timed_out', null, scope, job.id);
      return;
    }
    let sentId = job.pending_id;
    if (sentId) {
      try {
        const sent = await beeper.sentMessage(sentId);
        if (sent.chatID === target.chatId && sent.isSender) {
          sentId = sent.id;
          if (sent.sendStatus?.status === 'FAIL_PERMANENT') {
            finish.run('failed', null, scope, job.id);
            return;
          }
        }
      } catch {
        // Some builds index the pending ID only after WhatsApp acknowledges the send.
      }
    }
    let cursor = job.cursor;
    for (let page = 0; page < 8; page++) {
      const messages = await beeper.messages(cursor ?? undefined);
      for (const message of messages.items) {
        const answer = readReply(message, target, job.marker, sentId);
        if (answer) {
          finish.run('completed', answer, scope, job.id);
          return;
        }
      }
      if (!messages.hasMore || !messages.newestCursor || messages.newestCursor === cursor) break;
      cursor = messages.newestCursor;
      // Advance only after a complete page. A later poll resumes long backlogs here.
      db.query("UPDATE stanley_requests SET cursor=? WHERE scope=? AND id=? AND status='pending'")
        .run(cursor, scope, job.id);
    }
  }
  let polling: Promise<void> | undefined;
  function poll() {
    if (!polling) {
      const job = active.get(scope);
      if (!job) return Promise.resolve();
      polling = inspect(job).finally(() => { polling = undefined; });
    }
    return polling;
  }

  async function handle(req: Request) {
    if (!timingSafeEqual(hash(req.headers.get('authorization') ?? ''), authHeaderHash)) {
      return json({ error: 'unauthorized' }, 401);
    }
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/v1/status') {
      await beeper.check();
      return json({ status: 'connected', network: 'whatsapp' });
    }
    const path = '/v1/requests';
    if (req.method === 'GET' && url.pathname.startsWith(path + '/')) {
      const id = url.pathname.slice(path.length + 1).toLowerCase();
      const job = uuid.test(id) && find.get(scope, id);
      if (!job) return json({ error: 'not_found' }, 404);
      if (job.status === 'pending') await poll();
      return result(find.get(scope, id)!);
    }
    if (req.method !== 'POST' || url.pathname !== path) return json({ error: 'not_found' }, 404);
    const id = (req.headers.get('idempotency-key') ?? '').toLowerCase();
    if (!uuid.test(id)) return json({ error: 'idempotency_key_must_be_uuid_v4' }, 400);
    if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return json({ error: 'expected_json' }, 415);
    }
    const body = await req.json().catch(() => null);
    if (!body || Object.keys(body).length !== 1 || typeof body.prompt !== 'string' ||
      !body.prompt.trim() || body.prompt.length > 6000) return json({ error: 'invalid_prompt' }, 400);
    const prompt = body.prompt.trim();
    const digest = hash(prompt).toString('hex');
    const replay = (job: Job) => job.prompt_hash === digest ? result(job) : json({ error: 'key_reused' }, 409);
    const prior = find.get(scope, id);
    if (prior) return replay(prior);
    await poll();
    const pending = active.get(scope);
    if (pending) return pending.id === id ? replay(pending) : json({ error: 'stanley_busy' }, 409, { 'Retry-After': '2' });
    await beeper.check();
    const baseline = await beeper.messages();
    if (baseline.items.length && !baseline.newestCursor) throw new Error('Missing Beeper cursor.');
    const marker = 'SC-' + randomBytes(8).toString('hex').toUpperCase();
    // Reserve before sending. A crash or dropped POST response must never replay a WhatsApp send.
    const insert = db.query(`INSERT INTO stanley_requests(scope,id,prompt_hash,marker,cursor,deadline,status)
      VALUES (?,?,?,?,?,?,'pending') ON CONFLICT DO NOTHING`);
    if (!insert.run(scope, id, digest, marker, baseline.newestCursor, now() + lifetime).changes) {
      const raced = find.get(scope, id);
      return raced ? replay(raced) : json({ error: 'stanley_busy' }, 409, { 'Retry-After': '2' });
    }
    try {
      const pendingId = await beeper.send(prompt +
        '\n\nReply in one text message. Put this reference on its own final line so my app can identify your answer:\n' + marker);
      db.query('UPDATE stanley_requests SET pending_id=? WHERE scope=? AND id=?').run(pendingId, scope, id);
    } catch (error) {
      if (error instanceof BeeperError && error.status >= 400 && error.status < 500 && error.status !== 408) {
        finish.run('failed', null, scope, id);
      }
      // Delivery may have succeeded on a broken connection. Continue looking for the tagged reply.
    }
    return result(find.get(scope, id)!);
  }
  return {
    poll,
    prune: () => db.query('DELETE FROM stanley_requests WHERE deadline < ?').run(now() - retention),
    async fetch(req: Request) {
      try { return await handle(req); }
      catch (error) {
        return json({ error: error instanceof BeeperError && [401, 403].includes(error.status)
          ? 'beeper_authorization_required' : 'beeper_unavailable' }, 503, { 'Retry-After': '2' });
      }
    },
  };
}

if (import.meta.main) {
  const { STANLEY_API_KEY: key, STANLEY_CHAT_ID: chatId, STANLEY_PEER_ID: peerId } = Bun.env;
  if (!key || !chatId || !peerId) throw new Error('Configure STANLEY_API_KEY, STANLEY_CHAT_ID and STANLEY_PEER_ID.');
  const port = Number(Bun.env.STANLEY_API_PORT || 4319);
  const path = resolve(Bun.env.STANLEY_DATABASE || 'server/data/stanley/requests.sqlite');
  process.umask(0o077);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new Database(path, { create: true, strict: true });
  const target = { chatId, peerId };
  const api = stanleyApi(db, key, target, beeperClient(target, tokenReader(Bun.env)));
  api.prune();
  Bun.serve({ hostname: '127.0.0.1', port, maxRequestBodySize: 32_768, fetch: api.fetch });
  setInterval(() => { void api.poll().catch(() => { /* Retry transient Beeper reads on the next tick. */ }); }, 2000);
  setInterval(api.prune, 60 * 60_000);
  console.info('Stanley API listening at http://127.0.0.1:' + port);
}
