import type { ContactEdges } from '../../web/lib/contracts/contacts';

export type ResearchActivity = {
  /** What Stanley is doing now, for his speech bubble. Null once he has finished everyone he was given. */
  now: { title: string; detail: string } | null;
  /** Who is waiting, in no promised order. */
  queued: string[];
  /** Everyone he finished, newest first. */
  finished: { id: string; name: string; found: boolean; detail: string; at: string; avatar: string | null }[];
  total: number;
};

/** Keeps a long contact name from filling Stanley's speech bubble. */
const short = (name: string) => name.length > 26 ? `${name.slice(0, 25).trimEnd()}…` : name;
export const listed = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';

/** What Stanley has been doing with the contacts he was given. `owner` is the member's first name. Null when he was given no one. */
export function researchActivity(edges: ContactEdges | undefined, owner?: string | null): ResearchActivity | null {
  const contacts = edges?.contacts ?? [];
  const waiting = contacts.filter(contact => contact.status === 'researching');
  const current = waiting.find(contact => contact.id === edges?.researching);
  // Only contacts Stanley researched have a finish time.
  const finished = contacts.filter(contact => contact.finishedAt).sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!));
  if (!waiting.length && !finished.length) return null;
  return {
    now: current ? {
      title: `Learning more about ${short(current.name)} from ${owner ? `${owner}’s` : 'your'} Contacts`,
      detail: current.attempts ? 'The last answer wasn’t enough, so he’s searching again.' : 'Looking for their public profiles and where they’re based.',
    } : waiting.length ? { title: 'Getting ready to look up your contacts', detail: 'He takes them one at a time, a few minutes each.' } : null,
    queued: waiting.filter(contact => contact !== current).map(contact => contact.name),
    finished: finished.map(contact => ({
      id: contact.id, name: contact.name, found: contact.status === 'ready', at: contact.finishedAt!, avatar: contact.avatar,
      detail: contact.status === 'failed' ? 'No public profile Stanley could confirm'
        : [listed([...new Set(contact.profiles.map(profile => profile.platform))]), contact.place?.name].filter(Boolean).join(' · '),
    })),
    total: waiting.length + finished.length,
  };
}
