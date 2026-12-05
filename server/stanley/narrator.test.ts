import { expect, test } from 'bun:test';
import { createNarrator, plainSteps, type Told } from './narrator';

const asked = { type: 'asked' as const, attempt: 0, prompt: 'Find the public social profiles of one person… ' + 'rules '.repeat(900) };
const answered = { type: 'answered' as const, attempt: 0, answer: '{"found":true}', problems: ['The last reply left out the city they are based in.'] };

test('the narrator hands the model the exchange and cleans what it writes for the feed', async () => {
  const requests: { instructions: string; input: string }[] = [];
  const model = (steps: unknown) => ({ responses: { parse: async (request: { instructions: string; input: string }) => {
    requests.push(request);
    return { output_parsed: steps === null ? null : { steps } };
  } } }) as never;

  const narrate = createNarrator(model([
    { kind: 'found', text: '  Found @priya.r on   Instagram. ' }, { kind: 'unsure', text: 'Already said' },
    { kind: 'retry', text: 'x'.repeat(300) }, { kind: 'check', text: '' }, { kind: 'found', text: 'four' }, { kind: 'found', text: 'five' },
  ]), 'model');
  expect(await narrate({ name: 'Priya Raman' }, answered, [{ kind: 'search', text: 'Already said' }])).toEqual([
    { kind: 'found', text: 'Found @priya.r on Instagram' }, { kind: 'retry', text: 'x'.repeat(120) }, { kind: 'found', text: 'four' }]);
  const input = JSON.parse(requests[0].input);
  expect(input).toMatchObject({ contact: 'Priya Raman', feed: ['Already said'], event: { type: 'reply', attempt: 1, text: '{"found":true}', problems: answered.problems } });

  // A long harness prompt is cut before it reaches the model.
  await narrate({ name: 'Priya Raman' }, asked, []);
  expect(JSON.parse(requests[1].input).event.text.length).toBe(2_500);
  // No steps is the model saying the feed already covers it.
  expect(await createNarrator(model([]), 'model')({ name: 'Priya' }, asked, [])).toEqual([]);
});

test('with no model, or a failing one, the feed stays plain and true', async () => {
  const failing = { responses: { parse: async () => { throw new Error('down'); } } } as never;
  const plain: Told[] = [{ kind: 'search', text: 'Searching for Priya’s public profiles' }];
  expect(await createNarrator()({ name: 'Priya Raman' }, asked, [])).toEqual(plain);
  expect(await createNarrator(failing, 'model')({ name: 'Priya Raman' }, asked, [])).toEqual(plain);
  expect(plainSteps('Priya Raman', { ...asked, attempt: 1 })).toEqual([{ kind: 'retry', text: 'Looking again for Priya' }]);
  expect(plainSteps('Priya', answered)[0].kind).toBe('unsure');
  expect(plainSteps('Priya', { ...answered, problems: [] })[0].kind).toBe('found');
  expect(plainSteps('', { ...answered, answer: null })).toEqual([{ kind: 'unsure', text: 'Stanley didn’t reply this time' }]);
});
