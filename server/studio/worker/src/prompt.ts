import { createHash } from 'node:crypto';

function clean(value: string) {
  return value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function montagePrompt(name?: string, override?: string) {
  const custom = override ? clean(override) : '';
  if (custom) return custom.slice(0, 2_000);
  const who = name ? clean(name).slice(0, 80) : '';
  const subject = who || 'the creator in these clips';
  const named = who ? ` The intro card can use the name ${who}.` : '';
  return [
    'Use 9:16 aspect ratio. Preferences: add a title card.',
    `Cut an epic short vertical montage of ${subject} so another creator immediately knows what they are about and whether they would want to meet.`,
    'The only graphic you may add is a full-frame animated 2D title card at the start of each clip. It fills the frame for a beat, with motion, then the footage plays.',
    `The card shows which video this is, the date it was posted, and a short title.${named}`,
    'Do not caption the clips. Do not write any other words on the picture. Do not add B-roll, screenshots, or pictures on top of the frame. Leave the captions already burned into the footage alone.',
    'Open on their introduction if one is there, then the strongest work. Tight pacing. Keep it under 20 seconds. Use only what is said or shown.',
    'Add background music that hits, and keep their voice clear of it when they talk.',
  ].join(' ');
}

export function clipSheet(clips: { title?: string; postedOn?: string }[]) {
  const lines = clips.map((clip, index) => {
    const parts = [`Clip ${index + 1}`];
    if (clip.title) parts.push(clip.title);
    if (clip.postedOn) parts.push(`posted ${clip.postedOn}`);
    return parts.join(', ');
  });
  if (lines.length === 0) return '';
  return `Title cards must use these facts and no others: ${lines.join('. ')}.`;
}

export function requestDigest(links: string[], prompt: string, name: string | null) {
  return createHash('sha256').update(JSON.stringify({ links, prompt, name })).digest('hex');
}
