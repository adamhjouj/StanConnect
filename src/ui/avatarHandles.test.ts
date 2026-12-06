import { afterEach, expect, test } from 'bun:test';
import { avatarHandle, limitAvatarLookups } from './avatarHandles';

afterEach(() => limitAvatarLookups(null));

test('a handle is cleaned to the form the photo address takes', () => {
  expect(avatarHandle('@MKBHD ')).toBe('mkbhd');
  expect(avatarHandle('ali.abdaal')).toBe('ali.abdaal');
  expect(avatarHandle('Marques Brownlee')).toBeNull();
  expect(avatarHandle('..')).toBeNull();
  expect(avatarHandle(null)).toBeNull();
});

test('test mode looks up only the real creators it names', () => {
  limitAvatarLookups(['mkbhd']);
  expect(avatarHandle('mkbhd')).toBe('mkbhd');
  expect(avatarHandle('priya.makes')).toBeNull();
  limitAvatarLookups(null);
  expect(avatarHandle('priya.makes')).toBe('priya.makes');
});
