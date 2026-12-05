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
    `Cut a sports-broadcast highlight reel of ${subject} under 30 seconds. Keep all cards full-frame and separate from footage.`,
    'Open on a 2-second player card with name, @handle, follower and post tiles, and 2–3 short bullets from bio or speech.',
    'Before every clip, including the last one, insert its own 1.5-second stat card, then play that clip. Match the card to its fact sheet row by filename. Show a title, the exact posted date, likes and comments in labeled tiles, views if supplied, and 1–2 bullets. Copy every available stat for each clip.',
    'End on a card with name, @handle, and follower count. Use dark backgrounds, one bright accent, bold condensed type, and animated tiles and bullets.',
    'Never invent stats. Use fact sheet values for every stat tile and omit a tile only if its value is missing. Use speech and captions for titles and bullets.',
    'Cut on the beat with punch-ins and flash transitions. Add sports-hype music and duck it under speech. Preserve burned-in captions. Keep footage free of added captions, text, screenshots, and B-roll.',
  ].join(' ');
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function clipSheet(clips: (ClipFacts & { name?: string })[]) {
  if (clips.length === 0) return '';
  const lines = ['FACT SHEET.'];
  const notes = [];
  const seen = new Set<string>();
  for (const clip of clips) {
    if (!clip.handle || seen.has(clip.handle)) continue;
    seen.add(clip.handle);
    const stats = [clip.followers && `${clip.followers} followers`, clip.posts && `${clip.posts} posts`].filter(Boolean);
    lines.push([
      `Creator: ${clip.creator ? `${clip.creator} ` : ''}@${clip.handle}.`,
      stats.length ? `${stats.join(', ')}.` : '',
    ].filter(Boolean).join(' '));
    if (clip.bio) notes.push(`Bio for @${clip.handle}: "${clip.bio}".`);
  }
  clips.forEach((clip, index) => {
    const posted = clip.postedOn ? new Date(`${clip.postedOn}T00:00:00Z`) : null;
    const facts = [
      posted && !Number.isNaN(posted.getTime()) ? `posted ${day.format(posted)}` : '',
      clip.likes !== undefined ? `${compact.format(clip.likes)} likes` : '',
      clip.comments !== undefined ? `${compact.format(clip.comments)} comments` : '',
      clip.views !== undefined ? `${compact.format(clip.views)} views` : '',
    ].filter(Boolean);
    lines.push(`Clip ${index + 1}${clip.name ? ` (${clip.name})` : ''}: ${facts.length ? facts.join('; ') : 'no stats'}.`);
    if (clip.caption) notes.push(`Clip ${index + 1} caption: "${clip.caption}".`);
  });
  return [...lines, ...notes].join(' ');
}

export function requestDigest(links: string[], prompt: string, name: string | null) {
  return createHash('sha256').update(JSON.stringify({ links, prompt, name })).digest('hex');
}
