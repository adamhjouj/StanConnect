import type { ContactEdges } from '../../web/lib/contracts/contacts';

export type ResearchUpdate = { id: string; state: 'working' | 'queued' | 'found' | 'missed'; title: string; detail?: string };

const listed = (names: string[], most = 3) => names.length > most
  ? `${names.slice(0, most).join(', ')} and ${names.length - most} more`
  : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];

/**
 * What Stanley has been doing with the contacts he was given, as updates: who he is on now, who is next, then
 * everyone he finished, newest first. `owner` is the member's first name. Empty when he was given no one.
 */
export function researchUpdates(edges: ContactEdges | undefined, owner?: string | null): ResearchUpdate[] {
  const contacts = edges?.contacts ?? [];
  const waiting = contacts.filter(contact => contact.status === 'researching');
  const current = waiting.find(contact => contact.id === edges?.researching);
  const queued = waiting.filter(contact => contact !== current);
  // Only contacts Stanley researched have a finish time.
  const finished = contacts.filter(contact => contact.finishedAt).sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!));
  return [
    ...(current ? [{
      id: `working:${current.id}`, state: 'working' as const,
      title: `Learning more about ${current.name} from ${owner ? `${owner}’s` : 'your'} Contacts`,
      detail: current.attempts ? 'The last answer wasn’t enough, so Stanley is searching again.'
        : 'Searching for their public profiles and where they’re based.',
    }] : []),
    ...(queued.length ? [{ id: 'queued', state: 'queued' as const, title: `Up next: ${listed(queued.map(contact => contact.name))}` }] : []),
    ...finished.map(contact => contact.status === 'failed' ? {
      id: `missed:${contact.id}`, state: 'missed' as const, title: `Couldn’t find ${contact.name}`,
      detail: 'Stanley searched more than once and found no public profile he could confirm.',
    } : {
      id: `found:${contact.id}`, state: 'found' as const, title: `Found ${contact.name}`,
      detail: [
        contact.profiles.length ? `On ${listed([...new Set(contact.profiles.map(profile => profile.platform))])}` : '',
        contact.place ? `Based in ${contact.place.name}` : '',
      ].filter(Boolean).join(' · ') || undefined,
    }),
  ];
}
