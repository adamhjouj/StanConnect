import { afterEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stanleyApi } from './api';
import { askStanley } from './ask';
import { beeperClient, type Beeper } from './beeper';

const key = 'test-key'.repeat(5);
const target = { chatId: '!stanley:beeper.test', peerId: '@stanley:test' };
const prompt = 'Which creators can I learn from?';
type Message = Awaited<ReturnType<Beeper['sentMessage']>>;
const cleanup: (() => void)[] = [];
afterEach(() => { while (cleanup.length) cleanup.pop()!(); });

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'stanley-test-'));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
  let time = Date.now();
  const sent: string[] = [];
  const incoming: Message[] = [];
  let deliveryFailure = false;
  const bridge: Beeper = {
    check: async () => {},
    send: async text => {
      sent.push(text);
      if (deliveryFailure) throw new TypeError('connection dropped after send');
      return 'pending-id';
    },
    messages: async cursor => ({ items: cursor ? incoming : [], newestCursor: 'baseline', hasMore: false }),
    sentMessage: async () => ({ id: 'network-id', chatID: target.chatId, senderID: 'me', isSender: true }),
  };
  function open() {
    const db = new Database(join(dir, 'test.sqlite'), { create: true, strict: true });
    cleanup.push(() => db.close());
    return stanleyApi(db, key, target, bridge, () => time);
  }
  let api = open();
  function request(method: string, path: string, id: string, body?: unknown, auth = key) {
    return api.fetch(new Request('http://localhost' + path, {
      method, headers: { Authorization: 'Bearer ' + auth, 'Idempotency-Key': id, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
  }
  return { bridge, sent, incoming, request, handle: (req: Request) => api.fetch(req), restart: () => { api = open(); },
    expire: () => { time += 310_000; }, loseAck: () => { deliveryFailure = true; } };
}

const incoming = (text: string, change: Partial<Message> = {}): Message => ({
  id: 'reply', chatID: target.chatId, senderID: target.peerId, type: 'TEXT', isSender: false, text, ...change,
});

test('racing calls send once and persisted replies belong to the authorized request', async () => {
  const f = setup();
  const id = crypto.randomUUID();
  const submit = () => f.request('POST', '/v1/requests', id, { prompt });
  expect((await Promise.all([submit(), submit()])).map(r => r.status)).toEqual([202, 202]);
  expect(f.sent).toHaveLength(1);
  expect((await f.request('POST', '/v1/requests', id, { prompt: 'different' })).status).toBe(409);
  expect((await f.request('POST', '/v1/requests', crypto.randomUUID(), { prompt })).status).toBe(409);
  const tag = f.sent[0].split('\n').at(-1)!;
  const tagged = 'Answer from this request.\n' + tag;
  f.incoming.push(incoming('Old or untagged answer'), incoming(tagged, { senderID: 'other' }),
    incoming(tagged, { isSender: true }), incoming(tagged, { chatID: 'other' }), incoming(tagged, { isDeleted: true }));
  const status = () => f.request('GET', '/v1/requests/' + id, id);
  expect((await status()).status).toBe(202);
  f.restart();
  expect((await submit()).status).toBe(202);
  f.incoming.push(incoming(tagged.replace('\n', '<br><br>')));
  expect(await (await status()).json()).toEqual({ id, status: 'completed', answer: 'Answer from this request.' });
  f.restart();
  expect((await (await submit()).json()).status).toBe('completed');
  expect(f.sent).toHaveLength(1);
});

test('a lost send acknowledgement survives a restart and never sends the prompt again', async () => {
  const f = setup();
  const id = crypto.randomUUID();
  f.loseAck();
  await f.request('POST', '/v1/requests', id, { prompt });
  f.restart();
  await f.request('POST', '/v1/requests', id, { prompt });
  f.incoming.push(incoming('Recovered answer\n' + f.sent[0].split('\n').at(-1)));
  expect((await (await f.request('GET', '/v1/requests/' + id, id)).json()).answer).toBe('Recovered answer');
  expect(f.sent).toHaveLength(1);
});

test('timed-out replies cannot satisfy the next prompt and a native quoted reply works', async () => {
  const f = setup();
  const first = crypto.randomUUID();
  await f.request('POST', '/v1/requests', first, { prompt });
  f.expire();
  expect((await (await f.request('GET', '/v1/requests/' + first, first)).json()).status).toBe('timed_out');
  const next = crypto.randomUUID();
  await f.request('POST', '/v1/requests', next, { prompt });
  f.incoming.push(incoming('Late answer\n' + f.sent[0].split('\n').at(-1)));
  expect((await f.request('GET', '/v1/requests/' + next, next)).status).toBe(202);
  f.incoming.push(incoming('Native reply', { linkedMessageID: 'network-id' }));
  expect((await (await f.request('GET', '/v1/requests/' + next, next)).json()).answer).toBe('Native reply');
});

test('requires authentication, validates inputs and rejects recipient overrides', async () => {
  const f = setup();
  const id = crypto.randomUUID();
  expect((await f.request('GET', '/v1/status', id, undefined, 'wrong')).status).toBe(401);
  expect((await f.request('GET', '/v1/requests/' + id, id)).status).toBe(404);
  expect((await f.request('POST', '/v1/requests', 'bad', { prompt })).status).toBe(400);
  expect((await f.request('POST', '/v1/requests', id, { prompt, chatId: 'other' })).status).toBe(400);
  expect((await f.request('POST', '/v1/requests', id, { prompt: ' ' })).status).toBe(400);
  expect(f.sent).toHaveLength(0);
});

test('Beeper transport verifies the exact WhatsApp DM before posting to its encoded path', async () => {
  const routes: string[] = [];
  const chat = { id: target.chatId, accountID: 'wa', type: 'single', participants: { items: [{ id: target.peerId }] } };
  let network = 'whatsapp';
  const transport = (async (input: string, init: RequestInit) => {
    const path = new URL(input).pathname;
    routes.push(path);
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer beeper-only');
    if (path === '/v1/accounts/wa') return Response.json({ bridge: { type: network }, status: 'connected' });
    if (init.method === 'POST') {
      expect(JSON.parse(String(init.body))).toEqual({ text: prompt });
      return Response.json({ chatID: target.chatId, pendingMessageID: 'p1' });
    }
    return Response.json(chat);
  }) as typeof fetch;
  const client = beeperClient(target, () => 'beeper-only', transport);
  await client.check();
  expect(await client.send(prompt)).toBe('p1');
  expect(routes.at(-1)).toBe('/v1/chats/' + encodeURIComponent(target.chatId) + '/messages');
  network = 'signal';
  await expect(client.check()).rejects.toThrow('WhatsApp');
  chat.type = 'group';
  await expect(client.check()).rejects.toThrow('direct conversation');
});


test('backend client receives a correlated answer over HTTP', async () => {
  const f = setup();
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: f.handle });
  cleanup.push(() => { void server.stop(true); });
  f.bridge.send = async text => {
    const marker = text.split('\n').at(-1);
    f.incoming.push(incoming('Try a three-shot opening.\n' + marker));
    return 'accepted';
  };
  expect(await askStanley(prompt, { apiKey: key, baseUrl: server.url.origin })).toBe('Try a three-shot opening.');
});
