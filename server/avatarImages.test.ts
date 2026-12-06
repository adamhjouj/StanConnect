import { describe, expect, test } from 'bun:test';
import { avatarPath, createAvatarImages } from './avatarImages';

const cdn = 'https://scontent.cdninstagram.com/v/t51/photo.jpg?oe=1';
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function photoFetch(calls: string[], body = jpeg, type = 'image/jpeg', status = 200) {
  return (async (input: string | URL | Request) => {
    calls.push(String(input));
    return new Response(body, { status, headers: { 'Content-Type': type } });
  }) as unknown as typeof fetch;
}

describe('avatar images', () => {
  test('match a handle path and nothing else', () => {
    expect(avatarPath.exec('/avatars/mkbhd')?.[1]).toBe('mkbhd');
    expect(avatarPath.exec('/avatars/ali.abdaal')?.[1]).toBe('ali.abdaal');
    expect(avatarPath.exec('/avatars/../me')).toBeNull();
    expect(avatarPath.exec('/avatars/MKBHD')).toBeNull();
  });

  test('serve the photo with a long cache, fetching it once', async () => {
    const calls: string[] = [];
    const serve = createAvatarImages(async () => cdn, photoFetch(calls));
    const first = await serve('mkbhd');
    expect(first.status).toBe(200);
    expect(first.headers.get('Content-Type')).toBe('image/jpeg');
    expect(first.headers.get('Cache-Control')).toContain('max-age=86400');
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(jpeg);
    await serve('mkbhd');
    expect(calls).toEqual([cdn]);
  });

  test('answer a creator with no photo with a 404 the app turns into initials', async () => {
    const serve = createAvatarImages(async () => null, photoFetch([]));
    const response = await serve('nobody');
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=600');
  });

  test('refuse what is not an image', async () => {
    const serve = createAvatarImages(async () => cdn, photoFetch([], new Uint8Array([60, 104]), 'text/html'));
    expect((await serve('mkbhd')).status).toBe(404);
  });

  test('refuse a link that is not Instagram’s CDN after a redirect', async () => {
    const redirected = (async () => {
      const response = new Response(jpeg, { headers: { 'Content-Type': 'image/jpeg' } });
      Object.defineProperty(response, 'url', { value: 'https://example.com/photo.jpg' });
      return response;
    }) as unknown as typeof fetch;
    const serve = createAvatarImages(async () => cdn, redirected);
    expect((await serve('mkbhd')).status).toBe(404);
  });
});
