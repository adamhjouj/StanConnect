import { expect, test } from 'bun:test';
import { MAX_ATTEMPTS, pursue, type Progress } from './harness';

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
