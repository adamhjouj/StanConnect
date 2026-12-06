/**
 * The Montage Pitches Studio cut for Leon (clean look) and Parth (anime look) on December 6, 2026, as montage.typefloat.com
 * jobs 001f9c96-ade1-418e-813a-b9dff12bcf9e and bb382654-9a23-4906-a890-edcf1bd21c66. Studio exports Opus audio, so the
 * copies here have it re-encoded to AAC with the index at the front, which iOS needs. They are in the public R2 bucket
 * stanconnect-media, served at stan-media.typefloat.com, which answers the range requests AVPlayer streams with.
 * `handles` are the Instagram handle on the real account and the one test mode uses.
 */
export const savedMontages = [
  { key: 'leon', name: 'Leon', handles: ['leonsilicon'],
    url: 'https://stan-media.typefloat.com/montages/leon-001f9c96.mp4' },
  { key: 'parth', name: 'Parth', handles: ['parth_jairam.exe', 'parthjairam'],
    url: 'https://stan-media.typefloat.com/montages/parth-bb382654.mp4' },
] as const;

export type SavedMontage = (typeof savedMontages)[number];

/** The montage cut for this member, if one was. */
export function ownMontage(handle: string | null | undefined): SavedMontage | undefined {
  const own = handle?.replace(/^@/, '').toLowerCase();
  return savedMontages.find(item => (item.handles as readonly string[]).includes(own ?? ''));
}
