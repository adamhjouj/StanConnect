/**
 * The Montage Pitches Studio cut for Leon (clean look, for Parth) and Parth (anime look, for Leon) on December 6, 2026, as
 * montage.typefloat.com jobs 31c725d6-24b6-412e-bf09-81616373b561 and 7a4d967f-4f88-447a-8ec7-732b23317c2b. Each ends on
 * "<viewer> × <sender>": Leon's on "Parth × Leon", Parth's on "Leon × Parth". Studio exports Opus audio, so the
 * copies here have it re-encoded to AAC with the index at the front, which iOS needs. They are in the public R2 bucket
 * stanconnect-media, served at stan-media.typefloat.com, which answers the range requests AVPlayer streams with.
 * `handles` are the Instagram handle on the real account and the one test mode uses.
 */
export const savedMontages = [
  { key: 'leon', name: 'Leon', handles: ['leonsilicon'],
    url: 'https://stan-media.typefloat.com/montages/leon-31c725d6.mp4' },
  { key: 'parth', name: 'Parth', handles: ['parth_jairam.exe', 'parthjairam'],
    url: 'https://stan-media.typefloat.com/montages/parth-7a4d967f.mp4' },
] as const;

export type SavedMontage = (typeof savedMontages)[number];

/** The montage cut for this member, if one was. */
export function ownMontage(handle: string | null | undefined): SavedMontage | undefined {
  const own = handle?.replace(/^@/, '').toLowerCase();
  return savedMontages.find(item => (item.handles as readonly string[]).includes(own ?? ''));
}
