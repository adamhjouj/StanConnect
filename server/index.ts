import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import { Database } from 'bun:sqlite';
import {
  activities, cityKey, cleanProfile, interests, meetupLimits, profileError, profileLimits,
  type Activity, type Interest, type Meetup, type MeetupAction, type MeetupDraft,
  type Network, type Profile,
} from '../src/model.ts';

const databasePath = process.env.STANCONNECT_DATABASE ?? resolve('server/data/stanconnect.sqlite');
if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });
const db = new Database(databasePath, { strict: true });
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    credential TEXT UNIQUE NOT NULL,
    city TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS profiles_city ON profiles(city);
  CREATE TABLE IF NOT EXISTS meetups (
    id TEXT PRIMARY KEY,
    sender TEXT NOT NULL REFERENCES profiles(id),
    recipient TEXT NOT NULL REFERENCES profiles(id),
    starts_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS meetups_sender ON meetups(sender, starts_at);
  CREATE INDEX IF NOT EXISTS meetups_recipient ON meetups(recipient, starts_at);
`);

type Json = Record<string, unknown>;
type ProfileRow = { data: string };
type MeetupRow = {
  sender: string;
  recipient: string;
  status: Meetup['status'];
  starts_at: string;
  data: string;
};

class HttpError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

function respond(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req: IncomingMessage): Promise<Json> {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'Send a JSON request.');
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) {
      req.resume();
      throw new HttpError(413, 'This request is too large.');
    }
    chunks.push(chunk);
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Send valid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'Send a JSON object.');
  }
  return data as Json;
}

function getText(data: Json, field: string, max: number, required = false) {
  const value = data[field];
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new HttpError(400, `Check the ${field} field.`);
  }
  return value.trim();
}

function credentialHash(req: IncomingMessage) {
  const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) throw new HttpError(401, 'A StanConnect session is required.');
  return createHash('sha256').update(token).digest('hex');
}

function parseProfile(data: string) {
  return JSON.parse(data) as Profile;
}

function profileById(id: string) {
  const row = db.prepare<ProfileRow, [string]>('SELECT data FROM profiles WHERE id = ?').get(id);
  return row ? parseProfile(row.data) : null;
}

function profileByCredential(hash: string) {
  const row = db.prepare<ProfileRow, [string]>('SELECT data FROM profiles WHERE credential = ?').get(hash);
  return row ? parseProfile(row.data) : null;
}

function saveProfile(hash: string, data: Json) {
  const selected = data.interests;
  if (!Array.isArray(selected) || selected.length > interests.length ||
    selected.some((interest) => !interests.includes(interest))) {
    throw new HttpError(400, 'Choose creative interests from the list.');
  }
  const draft = cleanProfile({
    name: getText(data, 'name', profileLimits.name), role: getText(data, 'role', profileLimits.role),
    city: getText(data, 'city', profileLimits.city), neighborhood: getText(data, 'neighborhood', profileLimits.neighborhood),
    bio: getText(data, 'bio', profileLimits.bio), interests: selected as Interest[],
  });
  const error = profileError(draft);
  if (error) throw new HttpError(400, error);
  const profile = { ...draft, id: profileByCredential(hash)?.id ?? randomUUID() };
  db.prepare(`
    INSERT INTO profiles (id, credential, city, data) VALUES (?, ?, ?, ?)
    ON CONFLICT(credential) DO UPDATE SET city = excluded.city, data = excluded.data
  `).run(profile.id, hash, cityKey(profile.city), JSON.stringify(profile));
  return profile;
}

function createMeetup(sender: Profile, data: Json) {
  const id = getText(data, 'id', 36, true);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    throw new HttpError(400, 'Invalid meetup ID.');
  }
  const recipientId = getText(data, 'recipientId', 36, true);
  const existing = db.prepare<Pick<MeetupRow, 'sender' | 'recipient'>, [string]>(
    'SELECT sender, recipient FROM meetups WHERE id = ?',
  ).get(id);
  if (existing) {
    if (existing.sender === sender.id && existing.recipient === recipientId) return;
    throw new HttpError(409, 'This meetup ID is already in use.');
  }
  const recipient = profileById(recipientId);
  if (!recipient || recipient.id === sender.id || cityKey(recipient.city) !== cityKey(sender.city)) {
    throw new HttpError(404, 'This creator is no longer available in your city.');
  }
  const activity = getText(data, 'activity', 32, true) as Activity;
  if (!activities.includes(activity)) throw new HttpError(400, 'Choose a meetup activity from the list.');
  const start = new Date(getText(data, 'startsAt', 40, true));
  if (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
    throw new HttpError(400, 'Choose a time in the future.');
  }
  const draft: MeetupDraft = {
    id, recipientId, activity, startsAt: start.toISOString(),
    venue: getText(data, 'venue', meetupLimits.venue, true), note: getText(data, 'note', meetupLimits.note),
  };

  db.prepare(`
    INSERT INTO meetups (id, sender, recipient, starts_at, status, data)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `).run(id, sender.id, recipientId, draft.startsAt, JSON.stringify(draft));
}

const nextStatus = { accept: 'accepted', decline: 'declined', cancel: 'cancelled' } as const;

function changeMeetup(profile: Profile, id: string, data: Json) {
  const action = data.action as MeetupAction;
  if (typeof action !== 'string' || !Object.hasOwn(nextStatus, action)) {
    throw new HttpError(400, 'Choose a valid meetup action.');
  }
  const meetup = db.prepare<Omit<MeetupRow, 'data'>, [string]>(
    'SELECT sender, recipient, status, starts_at FROM meetups WHERE id = ?',
  ).get(id);
  if (!meetup || (meetup.sender !== profile.id && meetup.recipient !== profile.id)) {
    throw new HttpError(404, 'This meetup was not found.');
  }

  const recipient = meetup.recipient === profile.id;
  const target = nextStatus[action];
  if (action !== 'cancel' && !recipient) {
    throw new HttpError(403, 'Only the invited creator can respond.');
  }
  if (meetup.status === target) return;

  const canCancel = action === 'cancel' && (
    meetup.status === 'accepted' || (meetup.status === 'pending' && !recipient)
  );
  const canRespond = action !== 'cancel' && meetup.status === 'pending';
  if (meetup.starts_at <= new Date().toISOString() || (!canCancel && !canRespond)) {
    throw new HttpError(409, 'This meetup can no longer be updated.');
  }
  db.prepare('UPDATE meetups SET status = ? WHERE id = ?').run(target, id);
}

function network(profile: Profile | null): Network {
  if (!profile) return { profile: null, creators: [], meetups: [] };
  const creators = db.prepare<ProfileRow, [string, string]>('SELECT data FROM profiles WHERE city = ? AND id != ?')
    .all(cityKey(profile.city), profile.id)
    .map((row) => parseProfile(row.data));

  const cutoff = new Date().toISOString();
  const meetups = db.prepare<
    Pick<MeetupRow, 'data' | 'sender' | 'status'> & { other: string },
    [string, string, string, string, string]
  >(`
    SELECT m.data, m.sender, m.status, p.data AS other
    FROM meetups AS m
    JOIN profiles AS p ON p.id = CASE WHEN m.sender = ? THEN m.recipient ELSE m.sender END
    WHERE m.sender = ? OR m.recipient = ?
    ORDER BY
      CASE WHEN m.starts_at >= ? THEN 0 ELSE 1 END,
      CASE WHEN m.starts_at >= ? THEN m.starts_at END ASC,
      m.starts_at DESC
  `).all(profile.id, profile.id, profile.id, cutoff, cutoff).map((row): Meetup => {
    const { id, name, role } = parseProfile(row.other);
    return {
      ...JSON.parse(row.data) as MeetupDraft,
      senderId: row.sender,
      status: row.status,
      other: { id, name, role },
    };
  });
  return { profile, creators, meetups };
}

const server = createServer({ headersTimeout: 15_000, requestTimeout: 20_000 }, async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') {
      respond(res, 200, { status: 'ok' });
      return;
    }
    const credential = credentialHash(req);
    if (req.method === 'PUT' && req.url === '/v1/profile') {
      respond(res, 200, network(saveProfile(credential, await readJson(req))));
      return;
    }
    const profile = profileByCredential(credential);
    if (req.method === 'GET' && req.url === '/v1/network') {
      respond(res, 200, network(profile));
      return;
    }
    if (!profile) throw new HttpError(403, 'Create a profile first.');

    if (req.method === 'POST' && req.url === '/v1/meetups') {
      createMeetup(profile, await readJson(req));
      respond(res, 201, network(profile));
      return;
    }
    const meetupId = req.url?.match(/^\/v1\/meetups\/([a-f0-9-]{36})$/i)?.[1];
    if (req.method === 'PATCH' && meetupId) {
      changeMeetup(profile, meetupId, await readJson(req));
      respond(res, 200, network(profile));
      return;
    }
    throw new HttpError(404, 'This endpoint was not found.');
  } catch (cause) {
    if (cause instanceof HttpError) {
      respond(res, cause.code, { error: cause.message });
    } else {
      console.error('StanConnect request failed', cause);
      respond(res, 500, { error: 'The StanConnect server couldn’t complete the request.' });
    }
  }
});

const host = process.env.STANCONNECT_HOST ?? '127.0.0.1';
const port = Number(process.env.STANCONNECT_PORT ?? 4317);
server.listen(port, host, () => console.log(`StanConnect API listening on http://${host}:${port}`));
