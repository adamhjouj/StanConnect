import type { SupabaseClient } from '@supabase/supabase-js';
import { groupXp, type GroupCheckin, type GroupLeaderboard } from '../web/lib/contracts/feed';
import { gatewayFailure } from '../web/lib/contracts/gateway';

const ZONE = 'America/Toronto';
const WEEK = 7 * 24 * 60 * 60_000;
const clock = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE });

/** Monday 00:00 Toronto time of the week holding `now`. */
// ponytail: subtracts elapsed wall-clock time, so the two weeks a year the clocks change start an hour off.
export function weekStart(now = Date.now()) {
  const part = Object.fromEntries(clock.formatToParts(now).map(item => [item.type, item.value]));
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(part.weekday);
  return now - now % 1000 - (((days * 24 + Number(part.hour)) * 60 + Number(part.minute)) * 60 + Number(part.second)) * 1000;
}

type Point = { lat: number; lng: number };

/** Great-circle distance in metres. */
export function metresApart(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

type XpRow = { user_id: string; name: string; kind: 'post' | 'meetup'; xp: number };

/** Sums the week's XP per member, highest first. `rows` are newest first, so each member shows their latest name. */
export function rank(rows: XpRow[]): GroupLeaderboard['entries'] {
  const entries = new Map<string, GroupLeaderboard['entries'][number]>();
  for (const row of rows) {
    const entry = entries.get(row.user_id) ?? { userId: row.user_id, name: row.name, xp: 0, posts: 0, meetups: 0 };
    entry.xp += row.xp;
    entry[row.kind === 'post' ? 'posts' : 'meetups'] += 1;
    entries.set(row.user_id, entry);
  }
  return [...entries.values()].sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
}

type Actor = { actor: string; circle: string; name: string };

/** The caller has already checked that the actor is an admitted member of the `handle` Inspo Group. */
export function createLeaderboard(admin: SupabaseClient) {
  const xp = () => admin.from('group_xp');
  const checkins = () => admin.from('group_checkins');
  const rows = <T>(result: { data: unknown; error: unknown }) => {
    if (result.error || !result.data) throw gatewayFailure(result.error);
    return result.data as T[];
  };

  /** Everyone the actor blocked or was blocked by. They never show up for each other. */
  async function blocked({ actor, circle }: Actor) {
    const pairs = rows<{ blocker_id: string; blocked_id: string }>(await admin.from('member_blocks').select('blocker_id,blocked_id')
      .eq('circle_id', circle).or(`blocker_id.eq.${actor},blocked_id.eq.${actor}`));
    return new Set(pairs.flatMap(pair => [pair.blocker_id, pair.blocked_id]));
  }

  async function read(ctx: Actor, handle: string): Promise<GroupLeaderboard> {
    const group = { circle_id: ctx.circle, handle };
    const since = weekStart();
    const [hidden, week, posts] = await Promise.all([
      blocked(ctx),
      // ponytail: sums the week's rows in memory, capped at 2000; make it a SQL aggregate if a group gets that busy.
      xp().select('user_id,name,kind,xp').match(group).gte('created_at', new Date(since).toISOString())
        .order('created_at', { ascending: false }).limit(2000),
      xp().select('id,user_id,name,text,xp,photo,created_at').match({ ...group, kind: 'post' })
        .order('created_at', { ascending: false }).limit(30),
    ]);
    const visible = <T extends { user_id: string }>(row: T) => row.user_id === ctx.actor || !hidden.has(row.user_id);
    const entries = rank(rows<XpRow>(week).filter(visible));
    const shown = rows<{ id: string; user_id: string; name: string; text: string; xp: number; photo: string | null; created_at: string }>(posts).filter(visible);
    // Faces load by Instagram handle. Without the handles the board still shows, with initials.
    const found = await admin.rpc('sc_member_handles', { p_users: [...new Set([...entries.map(entry => entry.userId), ...shown.map(row => row.user_id)])] });
    const handles = (found.data ?? {}) as Record<string, string>;
    return {
      me: ctx.actor,
      resetsAt: new Date(since + WEEK).toISOString(),
      entries: entries.map(entry => ({ ...entry, handle: handles[entry.userId] ?? null })),
      posts: shown.map(row => ({ id: row.id, userId: row.user_id, name: row.name, text: row.text, xp: row.xp, createdAt: row.created_at,
        photo: row.photo ? `/photos/${row.photo}` : null, authorHandle: handles[row.user_id] ?? null })),
    };
  }

  return {
    read,

    /** `id` is the request's idempotency key, so a retried post lands once. */
    async post(ctx: Actor, handle: string, text: string, id: string): Promise<GroupLeaderboard> {
      const group = { circle_id: ctx.circle, handle };
      // ponytail: count-then-insert, so two posts in the same instant can both earn XP past the daily cap.
      const earned = await xp().select('id', { count: 'exact', head: true }).match({ ...group, user_id: ctx.actor, kind: 'post' })
        .gt('xp', 0).gte('created_at', new Date(Date.now() - 24 * 60 * 60_000).toISOString());
      if (earned.error) throw gatewayFailure(earned.error);
      const saved = await xp().upsert({ id, ...group, user_id: ctx.actor, name: ctx.name, kind: 'post', text,
        xp: (earned.count ?? 0) < groupXp.dailyPosts ? groupXp.post : 0 }, { onConflict: 'id', ignoreDuplicates: true });
      if (saved.error) throw gatewayFailure(saved.error);
      return read(ctx, handle);
    },

    /** Saves where the actor is, then awards XP with every group member who checked in at the same place in the last few minutes. */
    // ponytail: the phone reports its own coordinates, so a spoofed GPS can fake a meetup. Fine for fun XP;
    // add device attestation or a rotating code both phones exchange before XP is worth anything.
    async checkin(ctx: Actor, handle: string, at: Point): Promise<GroupCheckin> {
      const group = { circle_id: ctx.circle, handle };
      const now = Date.now();
      const fresh = new Date(now - groupXp.minutes * 60_000).toISOString();
      // A location is kept only for as long as a meetup can still match it.
      await checkins().delete().match(group).lt('at', fresh);
      const saved = await checkins().upsert({ ...group, user_id: ctx.actor, name: ctx.name, lat: at.lat, lng: at.lng,
        at: new Date(now).toISOString() }, { onConflict: 'circle_id,handle,user_id' });
      if (saved.error) throw gatewayFailure(saved.error);
      const [hidden, others] = await Promise.all([blocked(ctx),
        checkins().select('user_id,name,lat,lng').match(group).neq('user_id', ctx.actor).gte('at', fresh)]);
      const nearby = rows<Point & { user_id: string; name: string }>(others)
        .filter(other => !hidden.has(other.user_id) && metresApart(at, other) <= groupXp.metres);
      const day = dayKey.format(now);
      const met: string[] = [];
      for (const other of nearby) {
        // The unique key on (group, member, partner, day) makes a repeat check-in, or two at once, award nothing more.
        const both = [[ctx.actor, ctx.name, other.user_id], [other.user_id, other.name, ctx.actor]]
          .map(([user_id, name, partner]) => ({ ...group, user_id, name, partner, day, kind: 'meetup', xp: groupXp.meetup }));
        const added = rows<{ user_id: string }>(await xp().upsert(both,
          { onConflict: 'circle_id,handle,user_id,partner,day', ignoreDuplicates: true }).select('user_id'));
        if (added.some(row => row.user_id === ctx.actor)) met.push(other.name);
      }
      return { met, nearby: nearby.length, xp: met.length * groupXp.meetup };
    },
  };
}
