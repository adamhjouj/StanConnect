import { brand, palette } from '../ui/theme';

/** The foil that shimmers across the profile card as it tilts, in Stan's own colours. */
export const foils = {
  prism: { label: 'Prism', colors: [palette.coral, palette.gold, palette.mint, palette.sky, brand[300]] },
  aurora: { label: 'Aurora', colors: [palette.mint, palette.mintSoft, palette.sky, palette.iris300] },
  sunset: { label: 'Sunset', colors: [palette.coral, palette.flame, palette.gold, palette.orchidLight] },
  gold: { label: 'Gold', colors: [palette.goldLight, palette.gold, palette.flame, palette.goldSoft] },
} as const;

/**
 * The card stock under the foil, from Stan's purple scale and navy. All dark, so the white type and the foil both read.
 * The keys are kept from earlier finishes so a saved choice still loads.
 */
export const finishes = {
  violet: { label: 'Stan', colors: [brand[500], brand[800]] },
  midnight: { label: 'Navy', colors: [palette.navy, brand[950]] },
  ink: { label: 'Deep', colors: [brand[900], brand[950]] },
  forest: { label: 'Orchid', colors: [palette.orchid, brand[950]] },
} as const;

export type HoloLook = { foil: keyof typeof foils; finish: keyof typeof finishes };
export const defaultLook: HoloLook = { foil: 'prism', finish: 'violet' };

/** A follower count short enough for a stat: 950, 12.4K, 1.2M. */
export function compactCount(count: number) {
  const [size, unit] = count >= 1e6 ? [1e6, 'M'] : count >= 1e3 ? [1e3, 'K'] : [1, ''];
  // Truncated, not rounded: 999,950 stays 999.9K.
  return `${Math.floor(count / size * 10) / 10}${unit}`;
}

/** Reads a saved look, falling back to the default for anything missing or no longer offered. */
export function parseLook(saved: string | null): HoloLook {
  let value: Partial<Record<keyof HoloLook, unknown>> = {};
  try { value = JSON.parse(saved ?? '{}') ?? {}; } catch { /* A corrupt save gets the default look. */ }
  const pick = <T extends object>(options: T, key: unknown, fallback: keyof T) =>
    typeof key === 'string' && Object.hasOwn(options, key) ? key as keyof T : fallback;
  return { foil: pick(foils, value.foil, defaultLook.foil), finish: pick(finishes, value.finish, defaultLook.finish) };
}
