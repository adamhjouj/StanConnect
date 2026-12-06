// Sets a run-through up and takes it back: `bun server/demo.ts status|reset|enrich|precut …`, on the machine the API
// runs on, so it reads the same .env.local. Nothing here makes data up. It clears what a member did, has Stanley
// research real contacts ahead of time, or asks Studio for the real Montage Pitch two creators would send each other.
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { montageStyles, type MontageStyle } from '../web/lib/contracts/meet';
import { contactMemoryKey, researchLimit } from '../web/lib/contracts/contacts';
import { apiConfig } from './api';
import { createConnections } from './connections';
import { resetDemo } from './demoReset';
import { createInstagramAvatarLookup } from './instagramAvatar';
import { createMeet, type PrecutPerson } from './meet';
import { openAiNarrator } from './stanley/narrator';

const usage = `Usage:
  bun server/demo.ts status --handle <instagram handle>
  bun server/demo.ts reset  --handle <instagram handle> [--live <contact name> | --live -]
  bun server/demo.ts enrich --handle <instagram handle> --contacts "Full Name; Another Name @ Their City https://instagram.com/theirs"
                            (names as saved in their address book; a city or profile link is what the member knows beyond the card)
  bun server/demo.ts precut --from <handle> --to <handle> [--style ${montageStyles.join('|')}] [--shared <inspo handle>] [--wait]
  bun server/demo.ts export --handle <instagram handle> > prepared.json     (what Stanley and Studio made for them, to carry to another backend)
  bun server/demo.ts import --handle <instagram handle> < prepared.json`;

type Person = PrecutPerson & { style: MontageStyle | null; circle: string | null };

async function main() {
  for (const file of ['.env.stanley.local', '.env.montage.local']) if (existsSync(file)) loadEnvFile(file);
  const { positionals: [command], values } = parseArgs({ allowPositionals: true, options: {
    handle: { type: 'string' }, live: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
    style: { type: 'string' }, shared: { type: 'string' }, wait: { type: 'boolean', default: false }, contacts: { type: 'string' },
  } });
  const config = apiConfig(Bun.env);
  if (!config.secretKey) throw new Error('Set SUPABASE_SECRET_KEY.');
  const admin = createClient(config.supabaseUrl, config.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const person = async (handle: string | undefined) => {
    if (!handle) throw new Error(usage);
    const { data, error } = await admin.rpc('sc_operator_meet_person', { p_handle: handle });
    if (error) throw new Error(`Could not read @${handle}: ${error.message}`);
    if (!data) throw new Error(`@${handle} has no account and no setup waiting. Run provision:members first.`);
    return data as Person;
  };

  /** The account an Instagram handle is linked to, whether or not its profile is filled in yet. */
  // ponytail: reads every account to find one. Give the database a lookup by handle if there are ever thousands.
  const accountOf = async (handle: string | undefined) => {
    if (!handle) throw new Error(usage);
    const wanted = handle.toLowerCase().replace(/^@/, '');
    const listed = await admin.auth.admin.listUsers({ perPage: 1000 });
    if (listed.error) throw new Error(`Could not list accounts: ${listed.error.message}`);
    const { data, error } = await admin.rpc('sc_member_handles', { p_users: listed.data.users.map(user => user.id) });
    if (error) throw new Error(`Could not read handles: ${error.message}`);
    const found = Object.entries((data ?? {}) as Record<string, string>).find(([, value]) => value === wanted)?.[0];
    if (!found) throw new Error(`No account here has @${wanted} linked. They sign in and connect Instagram first.`);
    return { user: found, handle: wanted };
  };

  if (command === 'export') {
    const { user, handle } = await accountOf(values.handle);
    const [memory, pitches] = await Promise.all([
      admin.from('contact_memory').select('key,name,result,again,researched_at').eq('user_id', user).order('name'),
      admin.from('meet_montages').select('from_handle,to_handle,style,pitch,updated_at').or(`from_handle.eq."${handle}",to_handle.eq."${handle}"`),
    ]);
    if (memory.error || pitches.error) throw new Error(`Could not read what was prepared: ${(memory.error ?? pitches.error)!.message}`);
    console.log(JSON.stringify({ handle, memory: memory.data, pitches: pitches.data }));
  } else if (command === 'import') {
    // Stanley's research belongs to an account, and an account is a different one on every backend. The pitches are
    // kept by handle, so they carry over as they are.
    const { user, handle } = await accountOf(values.handle);
    const prepared = JSON.parse(await Bun.stdin.text()) as { handle: string; memory: Record<string, unknown>[]; pitches: Record<string, unknown>[] };
    if (prepared.handle !== handle) throw new Error(`That file was prepared for @${prepared.handle}, not @${handle}.`);
    const memory = prepared.memory.length ? await admin.from('contact_memory')
      .upsert(prepared.memory.map(row => ({ ...row, user_id: user })), { onConflict: 'user_id,key' }) : { error: null };
    const pitches = prepared.pitches.length ? await admin.from('meet_montages')
      .upsert(prepared.pitches, { onConflict: 'from_handle,to_handle,style' }) : { error: null };
    if (memory.error || pitches.error) throw new Error(`Could not save what was prepared: ${(memory.error ?? pitches.error)!.message}`);
    console.log(JSON.stringify({ handle, contacts: prepared.memory.length, pitches: prepared.pitches.length }));
  } else if (command === 'status') {
    const who = await person(values.handle);
    const [memory, pitches] = await Promise.all([
      who.userId ? admin.from('contact_memory').select('name,result,again').eq('user_id', who.userId).order('name') : { data: [] },
      admin.from('meet_montages').select('from_handle,to_handle,style,pitch,updated_at').or(`from_handle.eq.${who.handle},to_handle.eq.${who.handle}`),
    ]);
    console.log(JSON.stringify({ ...who, card: undefined,
      remembered: (memory.data ?? []).map(row => `${row.name}${row.result ? ` → ${row.result.place?.name ?? 'no city'}, @${row.result.handle ?? '?'}` : ''}${row.again || !row.result ? ' (Stanley researches them again next time)' : ''}`),
      pitches: (pitches.data ?? []).map(row => ({ from: row.from_handle, to: row.to_handle, style: row.style, video: row.pitch.video, url: row.pitch.videoUrl, at: row.updated_at })),
    }, null, 2));
  } else if (command === 'reset') {
    console.log(JSON.stringify(await resetDemo(admin, (await accountOf(values.handle)).user, values.live), null, 2));
  } else if (command === 'enrich') {
    // Stanley researches these people as this member's contacts, the way linking them in the app does, and remembers
    // what he finds under each name. When the member links them from their phone, they come back at once.
    const who = await person(values.handle);
    if (!who.userId) throw new Error(`@${who.handle} has not signed in yet. Stanley researches contacts for an account.`);
    const stanley = config.stanley;
    if (!stanley) throw new Error('Set STANLEY_API_KEY so Stanley can be asked.');
    // "Name @ City link" adds what the member knows beyond the name on the card: where they are based, and a profile
    // that is theirs. Stanley starts from a link the way he does from one saved on the card.
    const names = [...new Map((values.contacts ?? '').split(/[;\n]/).map(entry => {
      const urls = entry.match(/https?:\/\/\S+/g) ?? [];
      const [name, city] = entry.replace(/https?:\/\/\S+/g, ' ').split(' @ ').map(part => part.trim().replace(/\s+/g, ' '));
      return { name, ...(city && { city }), ...(urls.length && { urls }) };
    }).filter(contact => contact.name).map(contact => [contact.name, contact])).values()];
    if (!names.length) throw new Error(usage);
    // Each of Stanley's answers is printed as it is checked, so a contact he could not confirm shows why.
    const tell = openAiNarrator(config.openAiKey, config.contactSearchModel, false);
    const connections = createConnections({ admin, lookup: createInstagramAvatarLookup(config.discovery), braveKey: config.braveKey,
      narrate: (subject, event, steps) => {
        if (event.type === 'answered') {
          console.error(`[${subject.name}] answer ${event.attempt + 1}: ${event.answer ?? 'no reply'}${event.problems.length ? `\n  not accepted: ${event.problems.join(' ')}` : ''}`);
        }
        return tell(subject, event, steps);
      } });
    const via = { connection: stanley, owner: { handle: who.handle, city: (who.card as { city?: string } | undefined)?.city } };
    // Stanley takes a few at a time for one member, so they go in rounds.
    for (let start = 0; start < names.length; start += researchLimit) {
      const round = names.slice(start, start + researchLimit).map(contact => ({ id: `enrich:${contactMemoryKey(contact)}`.slice(0, 120), ...contact }));
      let state = await connections.link(who.userId, round, via, true);
      const mine = () => state.contacts.filter(contact => round.some(item => item.id === contact.id));
      while (mine().some(contact => contact.status === 'researching')) {
        await Bun.sleep(10_000);
        state = await connections.read(who.userId, via);
        console.error(mine().map(contact => `${contact.name}: ${contact.status}`).join(' · '));
      }
      for (const contact of mine()) {
        console.log(JSON.stringify({ name: contact.name, status: contact.status, handle: contact.handle, place: contact.place?.name ?? null,
          profiles: contact.profiles.map(profile => profile.url), byName: contact.byName ?? false }));
        // The edge was only a way to run the research. What Stanley found stays in his memory.
        await connections.unlink(who.userId, contact.id, via);
        // His memory is kept under the card as he was given it. The card on the member's phone holds only the name, so
        // what he found from a link given here is kept under the name alone.
        const given = round.find(item => item.id === contact.id)!;
        if (given.urls && contact.status === 'ready') {
          const key = { user_id: who.userId, key: contactMemoryKey(given) };
          await admin.from('contact_memory').delete().match({ user_id: who.userId, key: contactMemoryKey({ name: given.name }) });
          const moved = await admin.from('contact_memory').update({ key: contactMemoryKey({ name: given.name }) }).match(key);
          if (moved.error) throw new Error(`Could not keep ${given.name} under their name: ${moved.error.message}`);
        }
      }
    }
  } else if (command === 'precut') {
    const [from, to] = [await person(values.from), await person(values.to)];
    const style = (values.style ?? from.style ?? 'clean') as MontageStyle;
    if (!montageStyles.includes(style)) throw new Error(usage);
    if (!config.montage) throw new Error('Set MONTAGE_API_KEY (and MONTAGE_API_URL) so Studio can cut the montage.');
    if (!config.discovery) throw new Error('Set INSTAGRAM_DISCOVERY_ACCOUNT_ID and INSTAGRAM_DISCOVERY_ACCESS_TOKEN: the montage is cut from their latest reels.');
    // The Inspo Group they will both be in once the newcomer joins it.
    const shared = values.shared?.toLowerCase().replace(/^@/, '');
    const withShared = (who: Person) => ({ ...who, groups: [...new Set([...(shared ? [shared] : []), ...who.groups ?? []])] });
    const meet = createMeet({ admin, openAiKey: config.openAiKey, model: config.model, discovery: config.discovery, montage: config.montage });
    const circle = from.circle ?? to.circle ?? '';
    for (;;) {
      const pitch = await meet.precut(withShared(from), withShared(to), style, circle);
      console.log(JSON.stringify({ from: from.handle, to: to.handle, style, ...pitch }));
      if (!values.wait || pitch.video !== 'pending') break;
      await Bun.sleep(20_000);
    }
  } else throw new Error(usage);
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
