import { ArrowRight, CalendarDays, MapPin } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { activities, blankProfile, cleanProfile, interests, meetupLimits, profileError, profileLimits,
  type Activity, type Interest, type MeetupDraft, type Profile, type ProfileDraft } from '../model';
import { Button, Chip } from './Components';

export function getError(cause: unknown) {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  if (cause && typeof cause === 'object' && 'message' in cause && typeof cause.message === 'string') return cause.message;
  return 'Something went wrong. Try again.';
}

export function ProfileForm({ profile, demo, onSave }: {
  profile: Profile | null; demo: boolean; onSave: (profile: ProfileDraft) => Promise<void>;
}) {
  const [draft, setDraft] = useState<ProfileDraft>(profile ?? blankProfile);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function update(field: keyof typeof profileLimits, value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
  }

  function toggle(interest: Interest) {
    setDraft((previous) => ({
      ...previous,
      interests: previous.interests.includes(interest)
        ? previous.interests.filter((item) => item !== interest)
        : [...previous.interests, interest],
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const profile = cleanProfile(draft);
    const invalid = profileError(profile);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSave(profile);
    } catch (cause) {
      setError(getError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-title">
        <h1>Your profile</h1>
        <p>{demo ? 'Choose what you’re into to personalize your demo matches.' : 'Introduce yourself to creators in your city.'}</p>
      </div>
      <form className="form-panel" onSubmit={submit}>
        <label>Name<input value={draft.name} onChange={(e) => update('name', e.target.value)} placeholder="Your name" autoComplete="name" maxLength={profileLimits.name} required /></label>
        <label>What you create<input value={draft.role} onChange={(e) => update('role', e.target.value)} placeholder="e.g. Photographer & filmmaker" maxLength={profileLimits.role} required /></label>
        <label>City<input value={draft.city} onChange={(e) => update('city', e.target.value)} placeholder="e.g. Toronto" autoComplete="address-level2" maxLength={profileLimits.city} required /></label>
        <label>Neighborhood <span>(optional)</span><input value={draft.neighborhood} onChange={(e) => update('neighborhood', e.target.value)} placeholder="e.g. Parkdale" maxLength={profileLimits.neighborhood} /></label>
        <fieldset>
          <legend>Creative interests</legend>
          <div className="chip-wrap">
            {interests.map((interest) => <Chip key={interest} label={interest} selected={draft.interests.includes(interest)} onClick={() => toggle(interest)} />)}
          </div>
        </fieldset>
        <label>Bio <span>(optional)</span><textarea value={draft.bio} onChange={(e) => update('bio', e.target.value)} placeholder="What are you working on lately?" maxLength={profileLimits.bio} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <Button type="submit" icon={ArrowRight} disabled={busy}>{busy ? 'Saving…' : profile ? 'Save profile' : 'Create profile'}</Button>
      </form>
    </>
  );
}

function dateInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function nextDay() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return dateInput(date);
}

function newId() {
  const data = crypto.getRandomValues(new Uint8Array(16));
  data[6] = (data[6] & 0x0f) | 0x40;
  data[8] = (data[8] & 0x3f) | 0x80;
  const hex = Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function MeetupForm({ creator, demo, onSubmit }: {
  creator: Profile; demo: boolean; onSubmit: (draft: MeetupDraft) => Promise<void>;
}) {
  const [id] = useState(newId);
  const [activity, setActivity] = useState<Activity>('Coffee chat');
  const [date, setDate] = useState(nextDay);
  const [time, setTime] = useState('14:00');
  const [venue, setVenue] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const startsAt = new Date(`${date}T${time}`);
    if (!venue.trim() || !Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
      setError('Choose a public place and a time in the future.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      await onSubmit({ id, recipientId: creator.id, activity, venue: venue.trim(), note: note.trim(), startsAt: startsAt.toISOString() });
    } catch (cause) {
      setError(getError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="meetup-form" onSubmit={submit}>
      {demo && <div className="demo-note"><CalendarDays size={17} aria-hidden="true" /> This demo plan is saved on this device.</div>}
      <fieldset>
        <legend>Meet up for</legend>
        <div className="chip-wrap">
          {activities.map((item) => <Chip key={item} label={item} selected={item === activity} onClick={() => setActivity(item)} />)}
        </div>
      </fieldset>
      <label>Public meeting place
        <span className="field-icon">
          <MapPin size={17} aria-hidden="true" />
          <input value={venue} onChange={(e) => setVenue(e.target.value)}
            placeholder="e.g. a café or a public studio" maxLength={meetupLimits.venue} required />
        </span>
      </label>
      <div className="date-time">
        <label>Date<input type="date" min={dateInput(new Date())} value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <label>Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
      </div>
      <label>Note <span>(optional)</span><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Share what you’d like to do together." maxLength={meetupLimits.note} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit" icon={ArrowRight} disabled={busy}>{busy ? 'Saving…' : demo ? 'Save demo meetup' : 'Send meetup request'}</Button>
    </form>
  );
}
