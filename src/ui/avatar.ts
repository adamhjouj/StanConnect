import { useState } from 'react';
import { apiUrl } from '../endpoints';
import { dropAvatar, saveAvatar, savedAvatar } from './avatarCache';
import { avatarHandle } from './avatarHandles';

// Links that failed this session, so no other face tries them again.
const broken = new Set<string>();

/** The API's copy of a creator's photo, by handle. Unlike Instagram's own links it never expires. */
export function avatarAddress(handle?: string | null) {
  const clean = avatarHandle(handle);
  return apiUrl && clean ? `${apiUrl}/avatars/${clean}` : null;
}

/** Where a meetup photo loads from. The API names it by path, like `/photos/<id>`. */
export function photoAddress(path?: string | null) {
  return apiUrl && path && /^\/photos\/[0-9a-f-]{36}$/.test(path) ? `${apiUrl}${path}` : null;
}

function hashed(text: string) {
  let hash = 5381;
  for (let index = 0; index < text.length; index++) hash = (hash * 33 + text.charCodeAt(index)) >>> 0;
  return hash.toString(36);
}

/**
 * Where to load a face from, best first: the copy saved on this device, the photo link we were given, then the API's copy
 * by Instagram handle. Instagram's links are signed and lapse within days, so a stored one often fails; the API's copy
 * does not. Wire `onError` and `onLoad` to the image: an error moves to the next source, and when none is left `uri` is
 * null and the caller shows the person's initials, which should sit under the photo so nothing blank ever shows.
 */
export function useAvatar(uri?: string | null | readonly (string | null | undefined)[], handle?: string | null) {
  const clean = avatarHandle(handle);
  const links = (Array.isArray(uri) ? uri : [uri]).filter((value): value is string => !!value && /^(https?|file|data):/.test(value));
  const given = links[0] ?? null;
  const key = clean ? `@${clean}` : given?.startsWith('http') ? `u${hashed(given)}` : null;
  const proxy = avatarAddress(clean);
  const saved = key ? savedAvatar(key) : null;
  const sources = [saved, ...links, proxy]
    .filter((value, index, all): value is string => !!value && all.indexOf(value) === index && !broken.has(value));
  const id = sources.join('|');
  const [state, setState] = useState({ id, index: 0 });
  const index = state.id === id ? state.index : 0;
  const current = sources[index] ?? null;
  return {
    uri: current,
    onLoad() {
      // Keep a copy for next time; from a saved copy, refresh it once a session from the address that lasts.
      const from = current === saved ? proxy ?? given : current;
      // A contact's photo from this device is already local; only links on the network are worth keeping.
      if (key && from && /^https?:\/\//.test(from)) saveAvatar(key, from);
    },
    onError() {
      if (!current) return;
      if (current === saved && key) dropAvatar(key);
      else broken.add(current);
      setState({ id, index: index + 1 });
    },
  };
}
