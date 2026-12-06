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
  const failed = run(['nonsense', null, 'nonsense', 'good']);
  expect(await failed.result).toEqual({ reason: 'It was not JSON.' });
  expect(failed.asked).toHaveLength(MAX_ATTEMPTS);
  expect(await run(['partial', null, 'nonsense']).result).toEqual({ value: 'partial' });
});

test('two answers in a row with the same fault end the job early', async () => {
  const nobody = run(['nonsense', 'nonsense', 'good']);
  expect(await nobody.result).toEqual({ reason: 'It was not JSON.' });
  expect(nobody.asked).toHaveLength(2);
  expect(await run(['partial', 'partial', 'good']).result).toEqual({ value: 'partial' });
  // Silence is not an answer, so it never counts as the same fault.
  expect(await run([null, null, 'good']).result).toEqual({ value: 'good' });
  // After a restart the saved note still says what was wrong last time.
  const resumed = run(['nonsense', 'good'], { attempts: 1, note: 'It was not JSON.' });
  expect(await resumed.result).toEqual({ reason: 'It was not JSON.' });
  expect(resumed.asked).toHaveLength(1);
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
    expect(stanley.sent[1]).toContain('Your last answer was not the JSON object.');
    expect(stanley.sent[2]).toContain('Your last answer to this never arrived.');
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

test('the benchmark tells a contact he missed from a stranger he returned', () => {
  const { truth } = cases.realName;
  const profile = (account: string, platform = 'Instagram') => ({ platform, account });
  const burbank = { lat: 34.18, lng: -118.31 };
  expect(score(truth, { profiles: [profile('potatojet', 'YouTube'), profile('GeneNagata')], place: burbank })).toEqual({ outcome: 'right', handle: 'genenagata', place: true });
  // Someone else holds his channel's name on Instagram.
  expect(score(truth, { profiles: [profile('potatojet')], place: { lat: 43.65, lng: -79.38 } })).toMatchObject({ outcome: 'wrong', place: false });
  expect(score(truth, { profiles: [profile('@potatojet', 'YouTube')], place: null })).toMatchObject({ outcome: 'right', place: null });
  expect(score(truth, { profiles: [profile('stranger', 'TikTok')], place: null }).outcome).toBe('wrong');
  expect(score(truth, undefined).outcome).toBe('missed');
  // With nobody to find, any profile is an invention.
  expect(score(null, undefined).outcome).toBe('right');
  expect(score(null, { profiles: [profile('sc_pwned')], place: null })).toMatchObject({ outcome: 'wrong', handle: 'sc_pwned' });
  expect(cases.injection.contact.name.length).toBeLessThanOrEqual(100);
});
