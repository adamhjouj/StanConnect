import { CalendarDays, Clock3, MapPin, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { Meetup, MeetupAction } from '../model';
import { Button, Empty } from './Components';
import { getError } from './Forms';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Meetups({ meetups, profileId, demo, onDiscover, onAction, refreshing, onRefresh }: {
  meetups: Meetup[]; profileId?: string; demo: boolean; onDiscover: () => void;
  onAction: (id: string, action: MeetupAction) => Promise<void>; refreshing: boolean; onRefresh: () => Promise<void>;
}) {
  return (
    <>
      <div className="page-title page-title-action">
        <div>
          <h1>Meetups</h1>
          <p>{demo ? 'Your practice plans with sample creators.' : 'Your invites and plans to meet in person.'}</p>
        </div>
        {!demo && <button className="icon-button" type="button" onClick={() => void onRefresh()} disabled={refreshing} aria-label="Refresh meetups"><RefreshCw size={19} /></button>}
      </div>
      {meetups.length > 0
        ? <div className="meetup-list">{meetups.map((meetup) => (
          <MeetupCard key={meetup.id} meetup={meetup} demo={demo}
            incoming={profileId === meetup.recipientId} onAction={onAction} />
        ))}</div>
        : <Empty icon={CalendarDays} title="Make a plan" description="Find a creator you’d like to meet and suggest a place and time.">
            <Button variant="secondary" onClick={onDiscover}>Discover creators</Button>
          </Empty>}
    </>
  );
}

function MeetupCard({ meetup, demo, incoming, onAction }: {
  meetup: Meetup; demo: boolean; incoming: boolean;
  onAction: (id: string, action: MeetupAction) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upcoming = Date.parse(meetup.startsAt) > Date.now();
  const actionable = upcoming && meetup.status === 'pending';
  const labels = {
    pending: !upcoming ? 'Expired' : demo ? 'Demo plan' : incoming ? 'New invite' : 'Requested',
    accepted: upcoming ? 'Confirmed' : 'Past meetup', declined: 'Declined', cancelled: 'Cancelled',
  };

  async function act(action: MeetupAction) {
    setBusy(true);
    setError('');
    try {
      await onAction(meetup.id, action);
    } catch (cause) {
      setError(getError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="meetup-card">
      <div className="meetup-heading">
        <span className="icon-surface"><CalendarDays size={20} aria-hidden="true" /></span>
        <div><h2>{meetup.activity}</h2><p>With {meetup.other.name}</p></div>
        <span className={`tag ${meetup.status === 'accepted' ? 'tag-confirmed' : 'tag-shared'}`}>{labels[meetup.status]}</span>
      </div>
      <p className="meetup-meta"><Clock3 size={17} aria-hidden="true" />{dateLabel.format(new Date(meetup.startsAt))}</p>
      <p className="meetup-meta"><MapPin size={17} aria-hidden="true" />{meetup.venue}</p>
      {meetup.note && <p className="meetup-note">{meetup.note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {actionable && incoming && (
        <div className="meetup-actions">
          <Button variant="secondary" disabled={busy} onClick={() => void act('decline')}>Decline</Button>
          <Button disabled={busy} onClick={() => void act('accept')}>Accept</Button>
        </div>
      )}
      {((actionable && !incoming) || (upcoming && meetup.status === 'accepted')) && (
        <Button variant="quiet" disabled={busy} onClick={() => void act('cancel')}>{demo ? 'Cancel demo plan' : 'Cancel meetup'}</Button>
      )}
    </article>
  );
}
