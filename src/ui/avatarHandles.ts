// Which handles a face may be looked up by. No imports, so test mode and tests can use it without React Native.

const handleShape = /^[a-z0-9._]{1,30}$/;
let lookups: ReadonlySet<string> | null = null;

/**
 * Looks up only these handles' photos, or every handle again with null. Test mode's people are made up apart from the
 * real creators it names, and a made-up handle may belong to a stranger, whose face must not stand in for them.
 */
export function limitAvatarLookups(handles: Iterable<string> | null) {
  lookups = handles ? new Set(handles) : null;
}

/** An Instagram handle as the API's photo address takes it, or null when it isn't one or may not be looked up. */
export function avatarHandle(value?: string | null) {
  const handle = value?.trim().replace(/^@/, '').toLowerCase();
  if (!handle || !handleShape.test(handle) || handle === '.' || handle === '..') return null;
  return !lookups || lookups.has(handle) ? handle : null;
}
