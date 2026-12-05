import { DurableObject } from 'cloudflare:workers';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const ttl = 300_000;
const retain = 7 * 86_400_000;
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const hash = (value: string) => createHash('sha256').update(value).digest();

type Network = 'telegram' | 'whatsapp';
type Target = { network: Network; roomId: string; peerId: string };
type StanleyEnv = Env & { STANLEY_TELEGRAM_CHAT_ID?: string; STANLEY_TELEGRAM_PEER_ID?: string };
const channelOrder = ['telegram', 'whatsapp'] as const;
type BridgeCommand = { kind: 'check' }
  | { kind: 'send'; id: string; text: string }
  | { kind: 'reply'; marker: string; sentAt: number; eventId: string | null };
type Jaws = DurableObjectStub & { stanley(command: BridgeCommand & { target: Target }): Promise<{
  status?: 'connected' | 'unavailable'; eventId?: string; answer?: string | null;
}> };

type Job = {
  id: string; digest: string; marker: string; started_at: number;
  event_id: string | null; status: 'pending' | 'completed' | 'timed_out' | 'failed'; answer: string | null;
  network: Network | null; room_id: string | null; peer_id: string | null;
};

function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function present(job: Job) {
  const pending = job.status === 'pending';
  return json({ id: job.id, status: job.status, answer: job.answer, network: job.network }, pending ? 202 : 200,
    { Location: '/v1/requests/' + job.id, ...(pending && { 'Retry-After': '5' }) });
}

async function promptInput(request: Request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return;
  const reader = request.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32_768) {
        void reader.cancel().catch(() => {});
        return;
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (body && typeof body.prompt === 'string' && body.prompt.length <= 6000 &&
      (body.allowFallback === undefined || typeof body.allowFallback === 'boolean') &&
      Object.keys(body).every(key => key === 'prompt' || key === 'allowFallback')) {
      return { prompt: body.prompt.trim(), allowFallback: body.allowFallback !== false };
    }
  } catch {
    return;
  } finally {
    reader.releaseLock();
  }
}

export class StanleyRequests extends DurableObject<StanleyEnv> {
  constructor(ctx: DurableObjectState, env: StanleyEnv) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL, marker TEXT NOT NULL, started_at INTEGER NOT NULL,
      event_id TEXT, status TEXT NOT NULL, answer TEXT, network TEXT, room_id TEXT, peer_id TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON requests(status) WHERE status='pending';`);
    const sql = ctx.storage.sql;
    ctx.storage.transactionSync(() => {
      const columns = sql.exec<{ name: string }>('PRAGMA table_info(requests)').toArray();
      if (columns.some(({ name }) => name === 'network')) return;
      sql.exec("ALTER TABLE requests ADD COLUMN network TEXT DEFAULT 'whatsapp'");
      sql.exec('ALTER TABLE requests ADD COLUMN room_id TEXT');
      sql.exec('ALTER TABLE requests ADD COLUMN peer_id TEXT');
    });
  }

  #target(network: Network): Target | undefined {
    const roomId = network === 'telegram' ? this.env.STANLEY_TELEGRAM_CHAT_ID : this.env.STANLEY_CHAT_ID;
    const peerId = network === 'telegram' ? this.env.STANLEY_TELEGRAM_PEER_ID : this.env.STANLEY_PEER_ID;
    if (roomId && peerId) return { network, roomId, peerId };
  }

  #bridge(target: Target, command: BridgeCommand) {
    const jaws = this.env.JAWS.getByName('account', { locationHint: 'weur' }) as Jaws;
    return jaws.stanley({ ...command, target });
  }

  #find(id: string) {
    return this.ctx.storage.sql.exec<Job>('SELECT * FROM requests WHERE id=?', id).toArray()[0];
  }

  async #scheduleNext() {
    const sql = this.ctx.storage.sql;
    const pending = sql.exec("SELECT 1 FROM requests WHERE status='pending' LIMIT 1").toArray().length > 0;
    const oldest = sql.exec<{ started_at: number }>('SELECT started_at FROM requests ORDER BY started_at LIMIT 1').toArray()[0];
    const due = pending ? Date.now() + 5000 : oldest && oldest.started_at + retain;
    if (due) await this.ctx.storage.setAlarm(due);
  }

  async alarm() {
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    sql.exec('DELETE FROM requests WHERE started_at <= ?', now - retain);
    const pending = sql.exec<Job>("SELECT * FROM requests WHERE status='pending'").toArray()[0];
    if (pending) {
      if (pending.started_at + ttl <= now) {
        sql.exec("UPDATE requests SET status='timed_out' WHERE id=? AND status='pending'", pending.id);
      } else if (pending.network) {
        const target = pending.room_id && pending.peer_id
          ? { network: pending.network, roomId: pending.room_id, peerId: pending.peer_id }
          : this.#target(pending.network);
        try {
          const reply = target && await this.#bridge(target, { kind: 'reply', marker: pending.marker,
            sentAt: pending.started_at, eventId: pending.event_id });
          if (reply?.answer) sql.exec("UPDATE requests SET status='completed', answer=? WHERE id=? AND status='pending'",
            reply.answer, pending.id);
        } catch {
          // Jaws or the bridge can be temporarily unavailable. The next alarm retries the read.
        }
      }
    }
    await this.#scheduleNext();
  }

  async check() {
    for (const network of channelOrder) {
      const target = this.#target(network);
      const status = target && await this.#bridge(target, { kind: 'check' }).catch(() => null);
      if (status?.status === 'connected') return network;
    }
    throw new Error('Stanley messaging is unavailable.');
  }

  async submit(id: string, { prompt, allowFallback }: { prompt: string; allowFallback: boolean }) {
    const sql = this.ctx.storage.sql;
    const digest = hash(allowFallback ? prompt : JSON.stringify([prompt, false])).toString('hex');
    const existing = this.#find(id);
    if (existing) return existing.digest === digest ? present(existing) : json({ error: 'key_reused' }, 409);
    const marker = 'SC-' + randomBytes(8).toString('hex').toUpperCase();
    const reservation = sql.exec<Job>(`INSERT INTO requests(id,digest,marker,started_at,status,network)
      VALUES (?,?,?,?,'pending',NULL) ON CONFLICT DO NOTHING RETURNING *`, id, digest, marker, Date.now()).toArray()[0];
    if (!reservation) return json({ error: 'stanley_busy' }, 409, { 'Retry-After': '5' });

    // Persist the route before dispatch. An ambiguous result stays on that channel.
    await this.ctx.storage.setAlarm(Date.now() + 5000);
    const text = prompt +
      '\n\nReply in one text message. Put this reference on its own final line so my app can identify your answer:\n' + marker;
    for (const network of channelOrder) {
      if (network === 'whatsapp' && !allowFallback) break;
      if (network === 'telegram' && text.length > 4096) continue;
      const target = this.#target(network);
      if (!target) continue;
      const selected = sql.exec(`UPDATE requests SET network=?, room_id=?, peer_id=?
        WHERE id=? AND status='pending' RETURNING id`, network, target.roomId, target.peerId, id).toArray();
      if (!selected.length) return present(this.#find(id)!);
      const outcome = await this.#bridge(target, { kind: 'send', id, text }).catch(() => null);
      if (outcome?.status === 'unavailable') continue;
      if (outcome?.eventId) sql.exec('UPDATE requests SET event_id=? WHERE id=?', outcome.eventId, id);
      return present(this.#find(id)!);
    }
    sql.exec("UPDATE requests SET status='failed', network=NULL WHERE id=? AND status='pending'", id);
    return present(this.#find(id)!);
  }

  read(id: string) {
    const job = this.#find(id);
    return job ? present(job) : json({ error: 'not_found' }, 404);
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/health') return json({ status: 'ok' });
    if (!env.STANLEY_API_KEY || !timingSafeEqual(hash(request.headers.get('Authorization') ?? ''),
      hash('Bearer ' + env.STANLEY_API_KEY))) return json({ error: 'unauthorized' }, 401);

    const stub = env.REQUESTS.getByName('personal');
    try {
      if (request.method === 'GET' && pathname === '/v1/status') {
        const network = await stub.check();
        return json({ status: 'connected', network });
      }
      if (request.method === 'POST' && pathname === '/v1/requests') {
        const id = request.headers.get('Idempotency-Key')?.toLowerCase() ?? '';
        if (!uuid.test(id)) return json({ error: 'idempotency_key_must_be_uuid_v4' }, 400);
        if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
          return json({ error: 'expected_json' }, 415);
        const input = await promptInput(request);
        if (!input?.prompt) return json({ error: 'invalid_prompt' }, 400);
        return await stub.submit(id, input);
      }
      if (request.method === 'GET' && pathname.startsWith('/v1/requests/')) {
        const id = pathname.slice('/v1/requests/'.length).toLowerCase();
        if (uuid.test(id)) return await stub.read(id);
      }
      return json({ error: 'not_found' }, 404);
    } catch {
      return json({ error: 'beeper_unavailable' }, 503, { 'Retry-After': '5' });
    }
  },
} satisfies ExportedHandler<StanleyEnv>;
