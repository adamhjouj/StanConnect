import { createHash } from 'node:crypto';
import type { ClipFacts } from './studio';

function clean(value: string) {
  return value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function montagePrompt(name?: string, override?: string) {
  const custom = override ? clean(override) : '';
  if (custom) return custom.slice(0, 2_000);
  const who = name ? clean(name).slice(0, 80) : '';
  const subject = who || 'the creator in these clips';
  return [
    'Use 9:16 aspect ratio. Preferences: add a title card.',
    `Cut a high-production highlight reel of ${subject}, produced like a sports network introducing a star athlete, so another creator instantly knows who they are, what they are about, and whether to meet them.`,
    `Open with a full-frame animated player card for about 2 seconds: ${who ? `the name ${who}` : 'their name'} large, their handle, big stat tiles for followers and posts, and two or three short scouting-report bullets drawn from their bio and what they say.`,
    "Before every clip, including the last one, show a full-frame animated stat card for about 1.5 seconds: the clip number, a short punchy title you write from that clip's caption and what is said in it, the posted date, stat tiles for that clip's likes, comments, and views when given, and one or two talking-point bullets.",
    'Cut the footage like a highlight package: their strongest moments only, cuts on the beat, punch-in zooms on key lines, quick flash or whip transitions between clips.',
    'Close on a full-frame end card with their name, handle, and follower count.',
    'All cards share one bold sports-broadcast look: dark background, one bright accent color, heavy condensed type, oversized numbers that count up, clean stat tiles, bullets that slide in one at a time.',
    'Every number and fact on screen must come from the fact sheet or from what they say on camera. Never invent stats, rankings, awards, or facts. Leave out any tile whose number is not given.',
    'Do not caption the footage or put words over it. Leave captions already burned into the footage alone. No B-roll, screenshots, or pictures over the frame.',
    'Use a driving, cinematic sports-hype music track that hits on each card reveal, and duck it under their voice.',
    'Keep it under 30 seconds.',
  ].join(' ');
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function clipSheet(clips: (ClipFacts & { name?: string })[]) {
  if (clips.length === 0) return '';
  const lines = ['FACT SHEET.'];
  const seen = new Set<string>();
  for (const clip of clips) {
    if (!clip.handle || seen.has(clip.handle)) continue;
    seen.add(clip.handle);
    const stats = [clip.followers && `${clip.followers} followers`, clip.posts && `${clip.posts} posts`].filter(Boolean);
    lines.push([
      `Creator: ${clip.creator ? `${clip.creator} ` : ''}@${clip.handle}.`,
      stats.length ? `${stats.join(', ')}.` : '',
      clip.bio ? `Bio: "${clip.bio}".` : '',
    ].filter(Boolean).join(' '));
  }
  clips.forEach((clip, index) => {
    const posted = clip.postedOn ? new Date(`${clip.postedOn}T00:00:00Z`) : null;
    const facts = [
      posted && !Number.isNaN(posted.getTime()) ? `posted ${day.format(posted)}` : '',
      clip.views !== undefined ? `${compact.format(clip.views)} views` : '',
      clip.likes !== undefined ? `${compact.format(clip.likes)} likes` : '',
      clip.comments !== undefined ? `${compact.format(clip.comments)} comments` : '',
      clip.caption ? `caption "${clip.caption}"` : '',
    ].filter(Boolean);
    lines.push(`Clip ${index + 1}${clip.name ? ` (${clip.name})` : ''}: ${facts.length ? facts.join('; ') : 'no stats'}.`);
  });
  return lines.join(' ');
}

export function requestDigest(links: string[], prompt: string, name: string | null) {
  return createHash('sha256').update(JSON.stringify({ links, prompt, name })).digest('hex');
}
