import { createHash } from 'node:crypto';

function clean(value: string) {
  return value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function montagePrompt(name?: string, override?: string) {
  const custom = override ? clean(override) : '';
  if (custom) return custom.slice(0, 2_000);
  const who = name ? clean(name).slice(0, 80) : '';
  const subject = who || 'the creator in these clips';
  const nameLine = who
    ? `Put ${who} on one caption line when they say their name.`
    : 'Put their name on one caption line when they say it.';
  return [
    `Cut an epic short vertical montage of ${subject} so another creator immediately knows what they are about and whether they would want to meet.`,
    'Open on their introduction if one is there, then the strongest work.',
    `Tight pacing. ${nameLine} Keep their voice clear of the music.`,
    'Use only what is said or shown in the clips. Keep it under 20 seconds.',
    'Cut the pauses and use the best takes. Add captions. Add pictures of the real things they name. Add background music.',
  ].join(' ');
}

export function requestDigest(links: string[], prompt: string, name: string | null) {
  return createHash('sha256').update(JSON.stringify({ links, prompt, name })).digest('hex');
}
