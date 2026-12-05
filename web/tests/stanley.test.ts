import { expect, test } from 'bun:test';
import { submitInstagramHandle } from '../../server/stanley';

test('Stanley accepts a verified Instagram username and an optional prompt-and-response provider', async () => {
  expect(await submitInstagramHandle('creator.test')).toEqual({ status: 'unconfigured' });
  const result = await submitInstagramHandle('creator.test', async input => {
    expect(input.instagramHandle).toBe('creator.test');
    expect(input.prompt).toContain('@creator.test');
    return 'A response from the test provider';
  });
  expect(result).toEqual({ status: 'ready', response: 'A response from the test provider' });
  expect(await submitInstagramHandle('creator.test', async () => { throw new Error('offline'); }))
    .toEqual({ status: 'unavailable' });
});
