/** The foil that shimmers across the profile card as it tilts. */
export const foils = {
  prism: { label: 'Prism', colors: ['#ff5f9e', '#ffd166', '#5eead4', '#60a5fa', '#c084fc'] },
  aurora: { label: 'Aurora', colors: ['#34d399', '#22d3ee', '#818cf8', '#e879f9'] },
  sunset: { label: 'Sunset', colors: ['#fb7185', '#fb923c', '#fde047', '#f472b6'] },
  gold: { label: 'Gold', colors: ['#fff7d6', '#f5c451', '#b7791f', '#fde68a'] },
} as const;

/** The card stock under the foil. All dark, so the white type and the foil both read. */
export const finishes = {
  midnight: { label: 'Midnight', colors: ['#1b2f6b', '#0b1433'] },
  violet: { label: 'Violet', colors: ['#6a58e6', '#2d2380'] },
  ink: { label: 'Ink', colors: ['#2a2a31', '#0c0c0f'] },
  forest: { label: 'Forest', colors: ['#1f6b54', '#0a2a22'] },
} as const;

export type HoloLook = { foil: keyof typeof foils; finish: keyof typeof finishes };
export const defaultLook: HoloLook = { foil: 'prism', finish: 'midnight' };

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
