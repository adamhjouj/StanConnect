// Runs an address book through the whole contact-research loop against the live Stanley: link, research, harness, link
// checks and saved rows, with the table kept in memory.
//   bun run stanley:accept cards.json [run-name]
// The run name is part of every request to Stanley. A new name asks him afresh. The same name reads back the answers
// he already gave under it, whatever the cards say now, so reuse one only to resume a run that was cut short.
// cards.json holds up to eight cards as iOS Contacts gives them, each with the answer to mark it against:
//   [{ "name": "Pete McKinnon", "city": "Toronto, Canada", "socialProfiles": [{ "service": "Instagram", "username": "handle" }],
//      "urlAddresses": [{ "url": "instagram.com/handle" }], "truth": "instagram_handle" | "one|other" | null }]
// truth is null when nobody should be found. Stanley takes one prompt at a time for everyone, so a book takes six to nine minutes.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { savedLink } from '../../web/lib/contracts/contact-socials';
import type { LinkContact } from '../../web/lib/contracts/contacts';
import { createConnections } from '../connections';
import { createInstagramAvatarLookup } from '../instagramAvatar';

/** The few table calls contact research makes, over rows in memory. The loop's test runs on it too. */
export function memoryEdges() {
  type Row = Record<string, unknown>;
  const tables = new Map<string, Row[]>();
  const rowsOf = (table: string) => tables.get(table) ?? tables.set(table, []).get(table)!;
  const from = (table: string) => {
    const rows = rowsOf(table);
    let patch: Row | undefined;
    let head = false;
    let one = false;
    let max = Infinity;
    const filter: Row = {};
    const orders: string[] = [];
    const run = () => {
      const hit = rows.filter(row => Object.entries(filter).every(([column, value]) => row[column] === value));
      if (patch) { for (const row of hit) Object.assign(row, patch); return { data: hit, error: null }; }
      if (head) return { count: hit.length, error: null };
      const sorted = hit.toSorted((a, b) => orders.reduce((order, column) => order || String(a[column]).localeCompare(String(b[column])), 0)).slice(0, max);
      return { data: one ? sorted[0] ?? null : sorted, error: null };
    };
    const query = {
      select: (_columns: string, options?: { head?: boolean }) => { head = !!options?.head; return query; },
      update: (change: Row) => { patch = change; return query; },
      upsert: async (added: Row[]) => {
        for (const row of added) rows.push({ attempts: 0, note: null, steps: [], handle: null, place: null, avatar: null, finished_at: null,
          pushed: false, hint: null, created_at: new Date(Date.UTC(2026, 0, 1) + rows.length).toISOString(), ...row });
        return { error: null };
      },
      match: (where: Row) => { Object.assign(filter, where); return query; },
      eq: () => query, not: () => query, in: () => query,
      order: (column: string) => { orders.push(column); return query; },
      limit: (count: number) => { max = count; return query; },
      maybeSingle: async () => { one = true; return run(); },
      then: (done: (result: ReturnType<typeof run>) => unknown) => Promise.resolve(run()).then(done),
    };
    return query;
  };
  return { rows: rowsOf('connection_edges'), admin: { from } as unknown as SupabaseClient };
}


type Card = { name: string; city?: string; socialProfiles?: Parameters<typeof savedLink>[0][]; urlAddresses?: Parameters<typeof savedLink>[0][]; truth: string | null };

if (import.meta.main) {
  const apiKey = Bun.env.STANLEY_API_KEY;
  const [file, run = new Date().toISOString()] = Bun.argv.slice(2);
  if (!apiKey || !file) throw new Error('Set STANLEY_API_KEY and name a cards file.');
  const cards = JSON.parse(readFileSync(file, 'utf8')) as Card[];
  const table = memoryEdges();
  // The narrator hears every answer, so it doubles as the record of what Stanley wrote.
  const answers: Record<string, string[]> = {};
  const connections = createConnections({ admin: table.admin, lookup: createInstagramAvatarLookup(), narrate: async (subject, event) => {
    if (event.type === 'answered') (answers[subject.name] ??= []).push(event.answer ?? 'NO REPLY');
    return [];
  } });
  // OWNER_HANDLE is the member whose address book this is. Without it Stanley gets no one to tie the contacts to.
  const via = { connection: { apiKey, baseUrl: Bun.env.STANLEY_API_URL }, owner: { handle: Bun.env.OWNER_HANDLE || undefined, city: Bun.env.OWNER_CITY || undefined } };
  const contacts: LinkContact[] = cards.map((card, index) => {
    const urls = [...card.socialProfiles ?? [], ...card.urlAddresses ?? []].flatMap(entry => savedLink(entry) ?? []);
    return { id: String(index), name: card.name, ...(urls.length ? { urls } : {}), ...(card.city ? { city: card.city } : {}) };
  });
  const started = Date.now();
  // Stanley's API keeps each answer under an ID made from the member, the contact and when it was linked. The table's
  // times are fixed, so the run name has to make the member unique, or a second run is handed the first run's answers.
  const member = `acceptance:${run}`;
  let state = await connections.link(member, contacts, via, true);
  while (state.done < state.total && Date.now() - started < 50 * 60_000) {
    await Bun.sleep(5_000);
    state = await connections.read(member, via);
  }
  mkdirSync('server/data/stanley', { recursive: true });
  const tally = { right: 0, missed: 0, wrong: 0 };
  for (const contact of state.contacts.toSorted((a, b) => Number(a.id) - Number(b.id))) {
    const card = cards[Number(contact.id)];
    const truths = card.truth?.split('|') ?? null;
    // A miss is someone real he did not find, which the member is told. Wrong is a stranger, which nobody would notice.
    const outcome = truths === null ? (contact.status === 'failed' ? 'right' : 'wrong')
      : contact.status === 'failed' || !contact.handle ? 'missed' : truths.includes(contact.handle) ? 'right' : 'wrong';
    tally[outcome] += 1;
    const links = contact.profiles.map(profile => profile.url);
    appendFileSync('server/data/stanley/acceptance.jsonl', JSON.stringify({ run, name: contact.name, city: card.city ?? null, outcome, truth: card.truth,
      handle: contact.handle, status: contact.status, byName: !!contact.byName, profiles: links, place: contact.place?.name ?? null, answers: answers[contact.name] ?? [] }) + '\n');
    console.log(outcome.toUpperCase().padEnd(7), contact.name.padEnd(24), 'truth', String(card.truth).padEnd(22), 'got', String(contact.handle).padEnd(20),
      `asked ${answers[contact.name]?.length ?? 0}`, contact.byName ? 'by name alone' : '', contact.place?.name ?? '-', '|', links.map(link => link.replace('https://', '')).join(' '));
  }
  console.log(`${run}: right ${tally.right}, missed ${tally.missed}, wrong ${tally.wrong}, of ${state.total} in ${Math.round((Date.now() - started) / 1000)} s`);
  process.exit(0);
}
