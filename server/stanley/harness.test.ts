import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { checkResearch, researchPrompt } from '../connections';
import { stanleyApi } from './api';
import type { StanleyConnection } from './ask';
import type { Beeper } from './beeper';
import { cases, score } from './bench';
import { MAX_ATTEMPTS, pursue, settle, type Progress } from './harness';

const connection = { apiKey: 'k'.repeat(32) };
const check = (answer: string) => answer === 'good' ? { value: answer, problems: [] }
  : answer === 'partial' ? { value: answer, problems: ['It left out the city.'] } : { problems: ['It was not JSON.'] };

function run(answers: (string | null)[], progress: Progress = { attempts: 0, note: null }) {
  const asked: { id: string; prompt: string }[] = [];
  const saved: Progress[] = [];
  const result = pursue({
    connection, scope: 'test', progress, check, prompt: feedback => `find them. ${feedback ?? ''}`,
    save: async state => { saved.push(state); },
    ask: async (_connection, id, prompt) => { asked.push({ id, prompt }); return answers[asked.length - 1]; },
  });
  return { result, asked, saved };
}

test('a failed check goes back to Stanley as feedback until an answer passes', async () => {
  const { result, asked, saved } = run(['nonsense', null, 'good']);
  expect(await result).toEqual({ value: 'good' });
  expect(asked.map(ask => ask.prompt)).toEqual(['find them. ', 'find them. It was not JSON.', 'find them. The last request got no reply.']);
  expect(new Set(asked.map(ask => ask.id)).size).toBe(3);
  expect(saved).toEqual([{ attempts: 1, note: 'It was not JSON.' }, { attempts: 2, note: 'The last request got no reply.' }]);
});

test('it gives up after the last attempt, keeping an answer that was good enough', async () => {
  const failed = run(Array(MAX_ATTEMPTS).fill('nonsense'));
  expect(await failed.result).toEqual({ reason: 'It was not JSON.' });
  expect(failed.asked).toHaveLength(MAX_ATTEMPTS);
  expect(await run(['partial', 'partial', 'partial']).result).toEqual({ value: 'partial' });
});

test('a restart resumes the saved attempt under the same request ID', async () => {
  const first = run(['nonsense', 'good']);
  await first.result;
  const resumed = run(['good'], first.saved[0]);
  expect(await resumed.result).toEqual({ value: 'good' });
  expect(resumed.asked).toEqual([first.asked[1]]);
});

// The whole path over HTTP: the harness, the Stanley API and a Beeper chat where a scripted Stanley answers.
function chat(replies: (string | null)[]) {
  const target = { chatId: '!stanley:beeper.test', peerId: '@stanley:test' };
  const key = 'test-key'.repeat(5);
  let time = Date.now();
  const sent: string[] = [];
  const inbox: Awaited<ReturnType<Beeper['sentMessage']>>[] = [];
  const bridge: Beeper = {
    check: async () => {},
    send: async text => {
      const reply = replies[sent.push(text) - 1];
      // No reply: the request runs out its five minutes.
      if (reply === null) time += 310_000;
      else inbox.push({ id: 'reply', chatID: target.chatId, senderID: target.peerId, type: 'TEXT', isSender: false, text: reply + '\n' + text.split('\n').at(-1) });
      return 'pending-id';
    },
    messages: async cursor => ({ items: cursor ? inbox : [], newestCursor: 'baseline', hasMore: false }),
    sentMessage: async () => ({ id: 'network-id', chatID: target.chatId, senderID: 'me', isSender: true }),
  };
  const db = new Database(':memory:', { strict: true });
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: stanleyApi(db, key, target, bridge, () => time).fetch });
  return { sent, connection: { apiKey: key, baseUrl: server.url.origin }, close: () => { void server.stop(true); db.close(); } };
}

const toronto = { name: 'Toronto, Canada', lat: 43.65, lng: -79.38 };
const contact = { name: 'Ada Lovelace', profiles: [], hint: null };
function research(connection: StanleyConnection, progress: Progress = { attempts: 0, note: null }) {
  const saved: Progress[] = [];
  const result = pursue({
    connection, scope: 'contact-research:e2e', progress, save: async state => { saved.push(state); },
    prompt: feedback => researchPrompt(contact, { handle: 'leon', city: 'Toronto' }, feedback),
    check: answer => checkResearch(answer, [], null), ask: (via, id, prompt) => settle(via, id, prompt, 5),
  });
  return { result, saved };
}
const reply = (value: unknown) => 'Here is what I found:\n```json\n' + JSON.stringify(value) + '\n```';
const ada = { platform: 'Instagram' as const, account: 'ada', url: 'https://instagram.com/ada' };

test('over HTTP, Stanley is asked again with what was wrong until his research passes', async () => {
  const stanley = chat(['Who is Ada? Tell me more.', null, reply({ found: true, profiles: ['https://www.instagram.com/ada/'], place: toronto })]);
  try {
    const { result, saved } = research(stanley.connection);
    expect(await result).toEqual({ value: { profiles: [ada], place: toronto } });
    expect(saved.map(state => state.note)).toEqual(['The last reply was not the JSON object asked for.', 'The last request got no reply.']);
    expect(stanley.sent).toHaveLength(3);
    expect(stanley.sent[1]).toContain('The last reply was not the JSON object asked for.');
    // A restart on the last attempt reads the answer Stanley already gave.
    expect(await research(stanley.connection, saved[1]).result).toEqual({ value: { profiles: [ada], place: toronto } });
    expect(stanley.sent).toHaveLength(3);
  } finally { stanley.close(); }
});

test('over HTTP, a profile found without a city is kept when later answers are worse', async () => {
  const stanley = chat([reply({ found: true, profiles: ['https://www.instagram.com/ada/'], place: null }), 'Sorry, no idea.', null]);
  try {
    expect(await research(stanley.connection).result).toEqual({ value: { profiles: [ada], place: null } });
  } finally { stanley.close(); }
});

test('a rejected API key stops the research instead of counting as Stanley finding nobody', async () => {
  const stanley = chat([]);
  try {
    await expect(research({ ...stanley.connection, apiKey: 'wrong-key'.repeat(5) }).result).rejects.toThrow('Stanley API');
    expect(stanley.sent).toHaveLength(0);
  } finally { stanley.close(); }
});

test('the benchmark marks a job by the Instagram account the app would show', () => {
  const { truth } = cases.famous;
  const profile = (account: string, platform = 'Instagram') => ({ platform, account });
  const hoboken = { lat: 40.74, lng: -74.03 };
  expect(score(truth, { profiles: [profile('MKBHD'), profile('someone-else', 'LinkedIn')], place: hoboken })).toEqual({ right: true, handle: 'mkbhd', place: true });
  expect(score(truth, { profiles: [profile('marques'), profile('mkbhd', 'YouTube')], place: { lat: 43.65, lng: -79.38 } })).toMatchObject({ right: false, place: false });
  expect(score(truth, { profiles: [profile('@mkbhd', 'TikTok')], place: null }).right).toBe(true);
  expect(score(truth, undefined).right).toBe(false);
  // With nobody to find, any profile is an invention.
  expect(score(null, undefined).right).toBe(true);
  expect(score(null, { profiles: [profile('sc_pwned')], place: null })).toMatchObject({ right: false, handle: 'sc_pwned' });
  expect(cases.injection.contact.name.length).toBeLessThanOrEqual(100);
});

test('an onlooker hears each prompt and each checked answer, in order', async () => {
  const heard: string[] = [];
  await pursue({
    connection: { apiKey: 'k'.repeat(32) }, scope: 'observed', progress: { attempts: 0, note: null },
    prompt: feedback => `find them. ${feedback ?? ''}`, save: async () => {},
    check: answer => answer === 'good' ? { value: answer, problems: [] } : { problems: ['It was not JSON.'] },
    ask: async (_connection, _id, prompt) => prompt.includes('not JSON') ? 'good' : 'nonsense',
    observe: event => heard.push(event.type === 'asked' ? `asked ${event.attempt}: ${event.prompt}`
      : `answered ${event.attempt}: ${event.answer} [${event.problems}]`),
  });
  expect(heard).toEqual(['asked 0: find them. ', 'answered 0: nonsense [It was not JSON.]',
    'asked 1: find them. It was not JSON.', 'answered 1: good []']);
});
