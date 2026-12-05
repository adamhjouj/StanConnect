import { ArrowRight, Award, CalendarDays, Clock3, Coffee, GitBranch, MapPin, MessageCircle, Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import type { CreatorStage, MatchDetail, MatchState, MessagePage, RoundDetail, RoundIntent, RoundMessage, WaitlistReason } from '../../web/lib/contracts/round';
import { Avatar, Button, Chip, Empty, EvidenceChips, Feedback, Field, Link, LinkButton, Loading, PageHeading, Panel, ReadError, SourceLink, Tags, Toggle, stringValue } from './Kit';
import { ReportForm } from './Member';
import { dateInputToInstant, dateOnly, dateTime, errorMessage, RequestError, requestUuid, titleCase, useAction, useClock, useRead, useRuntime } from './runtime';

const intents: RoundIntent[] = ['conversation', 'friendship', 'advice', 'motivation', 'filming'];
const stages: CreatorStage[] = ['emerging', 'building', 'established'];
export const waitlistReasons: Record<WaitlistReason, string> = {
  no_compatible_partner: 'No one currently shares the right mix of intent, availability, and café preferences.',
  odd_count: 'There was an odd number of eligible creators, and you weren’t paired this time.',
  pool_exhausted: 'The eligible pool has no other new introduction for you right now.',
};
export const matchLabels: Record<MatchState, string> = {
  offered: 'Introduction offered', planning: 'Planning coffee', scheduled: 'Coffee confirmed',
  completion_pending: 'Waiting for both reports', completed: 'Meeting mutually reported',
  completion_disputed: 'Attendance unresolved', closed_declined: 'Introduction declined',
  closed_expired: 'Introduction expired', closed_cancelled: 'Meeting cancelled', closed_unconfirmed: 'Meeting unconfirmed',
};

export function RoundPage({ roundId, me }: { roundId: string; me: Me }) {
  const read = useRead<RoundDetail>(`/rounds/${roundId}`);
  const action = useAction();
  const now = useClock();
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <Loading />;
  const { round, entry, activeMatchId, matches } = read.data;
  const zone = me.profile?.timezone ?? round.timezone;
  const joined = entry?.optState === 'joined';
  const beforeCutoff = Date.parse(round.optInCutoff) > now;
  const canEnter = round.status === 'open' && beforeCutoff && me.membership?.status === 'admitted';
  const path = `/rounds/${roundId}`;
  return <>
    <PageHeading eyebrow={round.cadenceDays === 14 ? 'Biweekly creator round' : 'Weekly creator round'} title="This round."
      description={`Opt in by ${dateTime(round.optInCutoff, zone)}.`} back="/circle" />
    <Panel title="Meeting window" className="feature-panel">
      <div className="spread"><p><CalendarDays size={17} aria-hidden /> {dateTime(round.startsAt, zone)} to {dateTime(round.endsAt, zone)}</p>
        <Chip>{titleCase(round.status)}</Chip></div>
      <p className="muted">Times shown in {zone}. Each meeting is 45 minutes.</p>
      {activeMatchId && <LinkButton to={`/matches/${activeMatchId}`}>Open your introduction <ArrowRight size={16} aria-hidden /></LinkButton>}
    </Panel>
    {!activeMatchId && joined && entry?.poolState === 'paused' && round.status !== 'closed' &&
      <Panel title="You’re paused" description="If you’d like another introduction, rejoin this round with your original choices.">
        <Button disabled={action.busy} onClick={() => void action.mutate(`${path}/rejoin`, 'POST', { expectedVersion: entry.version },
          'You rejoined the eligible pool.')}>Rejoin this round</Button><Feedback {...action} />
      </Panel>}
    {!activeMatchId && entry?.waitlistReason && <Empty title="You’re waiting for a match"
      description={waitlistReasons[entry.waitlistReason] ?? 'No eligible introduction is available at the moment.'}>
      <p>If you finish the round unmatched, your next eligible round gets priority.</p>
    </Empty>}
    {canEnter && (!activeMatchId && entry?.poolState !== 'paused') &&
      <EntryForm key={entry?.version ?? 0} detail={read.data} zone={zone} allowSharing={me.settings?.pairEvidenceConsent === true} />}
    {(!canEnter || activeMatchId) && !joined && !activeMatchId && <Empty title={round.status === 'closed' ? 'This round is closed' : 'Opt-in is closed'}
      description="Check the circle when you’re ready for a future round." />}
    {joined && !activeMatchId && !entry?.waitlistReason && !canEnter && entry.poolState === 'eligible' &&
      <Panel title="You opted in" description="Come back here after curators run matching to see your status." />}
    {joined && entry.poolState !== 'finished' && round.status !== 'closed' && <details className="disclosure panel">
      <summary>Withdraw from this round</summary><p>Withdrawing will cancel any active match or plan for this round.</p>
      <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate(`${path}/withdraw`, 'POST',
        { expectedVersion: entry.version }, 'You withdrew from the round.')}>Withdraw from this round</Button><Feedback {...action} />
    </details>}
    {matches.filter(match => match.id !== activeMatchId).length > 0 && <Panel title="Previous introductions">
      {matches.filter(match => match.id !== activeMatchId).map(match => <div className="list-row" key={match.id}>
        <Link to={`/matches/${match.id}`}>{matchLabels[match.status]}</Link>
      </div>)}
    </Panel>}
  </>;
}

function EntryForm({ detail, allowSharing, zone }: { detail: RoundDetail; allowSharing: boolean; zone: string }) {
  const { entry, round } = detail;
  const action = useAction();
  const [slots, setSlots] = useState<string[]>(entry?.slots.map(slot => slot.startAt) ?? []);
  const [candidate, setCandidate] = useState('');
  const [validation, setValidation] = useState('');
  const venues = detail.venues.filter(venue => venue.active);
  const addSlot = () => {
    setValidation('');
    try {
      const instant = dateInputToInstant(candidate, zone);
      const time = Date.parse(instant);
      if (![0, 15, 30, 45].includes(Number(candidate.slice(-2)))) throw new Error('Choose a start time on a 15-minute boundary.');
      if (time < Date.parse(round.startsAt) || time + 45 * 60000 > Date.parse(round.endsAt) || time <= Date.now()) {
        throw new Error('Choose a future start time with 45 minutes available inside the meeting window.');
      }
      if (slots.includes(instant) || slots.some(value => Date.parse(value) === time)) throw new Error('That time is already on your list.');
      setSlots(current => [...current, instant].sort());
      setCandidate('');
    } catch (error) { setValidation(errorMessage(error)); }
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidation('');
    const form = new FormData(event.currentTarget);
    if (!slots.length || !form.getAll('venue').length || !form.getAll('intent').length) {
      setValidation('Choose at least one intent, one dated time and one café.');
      return;
    }
    await action.mutate(`/rounds/${round.id}/entry`, 'PUT', {
      expectedVersion: entry?.version ?? 0, intents: form.getAll('intent'), slots,
      venueIds: form.getAll('venue'), stageLimits: form.getAll('stage').length ? form.getAll('stage') : null,
      stagePreference: stringValue(form, 'stagePreference') || null, shareConsent: true,
    }, 'Your round choices were saved.');
  }
  if (!venues.length) return <Empty title="Cafés are being checked" description="Opt-in opens when curators have listed at least one café for the circle." />;
  return <Panel title={entry?.optState === 'joined' ? 'Update your choices' : 'Opt into this round'}
    description="Choose what you’re open to and where you can realistically meet.">
    {entry?.optState === 'joined' && <Chip>Opted in</Chip>}
    <form className="form" onSubmit={event => void submit(event)}>
      <fieldset><legend>What would you like to get out of it?</legend>
        <div className="checkbox-grid">{intents.map(intent => <Toggle key={intent} name="intent" value={intent}
          defaultChecked={entry?.intents.includes(intent)}>{titleCase(intent)}</Toggle>)}</div>
      </fieldset>
      <fieldset><legend>Available 45-minute slots</legend>
        <div className="time-input">
          <Field label="Local start time" hint={zone}><input type="datetime-local" value={candidate} onChange={event => setCandidate(event.target.value)} step={900} /></Field>
          <Button tone="secondary" onClick={addSlot} disabled={!candidate || slots.length >= 96}>Add time</Button>
        </div>
        {slots.length > 0 && <ul className="plain-list slot-list">{slots.map(slot => <li key={slot} className="spread">
          <span>{dateTime(slot, zone)}</span><Button tone="ghost" aria-label={`Remove ${dateTime(slot, zone)}`}
            onClick={() => setSlots(current => current.filter(value => value !== slot))}>Remove</Button>
        </li>)}</ul>}
      </fieldset>
      <fieldset><legend>Cafés you can get to</legend>
        {venues.map(venue => <div key={venue.id} className="venue-choice"><Toggle name="venue" value={venue.id} defaultChecked={entry?.venueIds.includes(venue.id)}>
          <strong>{venue.name}</strong><small>{venue.address}</small></Toggle>
          <SourceLink url={venue.sourceUrl}>Café information</SourceLink></div>)}
      </fieldset>
      <details className="disclosure"><summary>Creator stage preferences</summary>
        <fieldset><legend>Acceptable stages (optional)</legend><div className="checkbox-grid">
          {stages.map(stage => <Toggle key={stage} name="stage" value={stage} defaultChecked={entry?.stageLimits?.includes(stage)}>{titleCase(stage)}</Toggle>)}
        </div></fieldset>
        <Field label="Preferred stage (optional)"><select name="stagePreference" defaultValue={entry?.stagePreference ?? ''}>
          <option value="">No preference</option>{stages.map(stage => <option key={stage} value={stage}>{titleCase(stage)}</option>)}
        </select></Field>
      </details>
      <Toggle required name="shareConsent" defaultChecked={entry?.shareConsent}>Share the selected pair evidence for this round if I’m matched.</Toggle>
      {!allowSharing && <p className="feedback">Turn on pair evidence sharing in <Link to="/profile">your profile</Link> to opt in.</p>}
      <div><Button type="submit" disabled={action.busy || !allowSharing}>{entry?.optState === 'joined' ? 'Save round choices' : 'Join this round'}
        <ArrowRight size={16} aria-hidden /></Button></div>
      <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
    </form>
  </Panel>;
}

type Reason = {
  status: 'supported' | 'unknown';
  title: string;
  explanation: string;
  evidence: { evidenceId: string; quote: string }[];
};
type Brief = {
  reasons: Reason[];
  conversationStarters: string[];
  optionalVideoIdeas: { text: string; evidence: Reason['evidence'] }[];
  limitations: string[];
};

function Context({ context }: { context: MatchDetail['context'] }) {
  if (!context) return null;
  return <div className="match-context">
    <GitBranch size={19} aria-hidden />
    <div><strong>{context.label}</strong>
      {context.kind === 'invitation_path' && <ul className="plain-list context-path">{context.arrows.map(({ fromUserId, toUserId }) =>
        <li key={`${fromUserId}:${toUserId}`}>
          {context.people.find(person => person.userId === fromUserId)?.displayName}
          <ArrowRight size={14} aria-hidden />
          {context.people.find(person => person.userId === toUserId)?.displayName}
        </li>)}</ul>}
    </div>
  </div>;
}

function Reasons({ detail }: { detail: MatchDetail }) {
  const { request, refresh } = useRuntime();
  const [retry, setRetry] = useState(0);
  const [retryError, setRetryError] = useState('');
  const [requestStatus, setRequestStatus] = useState<MatchDetail['brief']['status']>();
  const current = detail.brief;
  const brief = current.result as Brief | null;
  const attempted = useRef('');
  useEffect(() => {
    const key = `${detail.id}:${retry}`;
    if (attempted.current === key) return;
    if (current.status === 'redacted' || current.status === 'ready' || current.status === 'generating') return;
    attempted.current = key;
    let active = true;
    // Let the authorized template stay on screen while the provider runs.
    void request<MatchDetail['brief']>(`/matches/${detail.id}/brief`, 'POST', retry > 0 ? { retry: true } : {}).then(result => {
      if (active) { setRequestStatus(result.status); setRetryError(''); refresh(); }
    }, error => { if (active) setRetryError(errorMessage(error)); });
    return () => { active = false; };
  }, [current.status, detail.id, request, retry, refresh]);
  useEffect(() => {
    if (current.status !== 'generating' && requestStatus !== 'generating') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) { setRequestStatus(undefined); refresh(); }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [current.status, refresh, requestStatus]);
  if (current.status === 'redacted') return <Panel title="Introduction evidence is unavailable"
    description="Some sharing permissions changed after this introduction was made." />;
  const reasons = brief?.reasons?.length === 3 ? brief.reasons : [
    { status: 'unknown', title: 'Conversation intent', explanation: 'No shareable reason is available yet.', evidence: [] },
    { status: 'unknown', title: 'Creative overlap', explanation: 'No supplied source supports a comparison yet.', evidence: [] },
    { status: 'unknown', title: 'Complementary strengths', explanation: 'No demonstrated complement is available yet.', evidence: [] },
  ];
  return <section className="stack" aria-labelledby="reasons-title">
    <div className="spread"><h2 id="reasons-title">Why you might meet</h2>
      <Chip>{current.origin === 'ai' ? 'AI-assisted' : 'From shared profile evidence'}</Chip></div>
    <div className="grid three reason-grid">
      {reasons.map(reason => <Panel key={reason.title} className="reason-card">
        <span className="eyebrow">{reason.status === 'unknown' ? 'Unknown' : 'Supported by sources'}</span>
        <h3>{reason.title}</h3><p>{reason.explanation}</p><EvidenceChips evidence={reason.evidence} sources={current.sources} />
      </Panel>)}
    </div>
    {brief?.conversationStarters?.length ? <Panel title="Conversation starters"><ul>{brief.conversationStarters.map(idea => <li key={idea}>{idea}</li>)}</ul></Panel> : null}
    {brief?.optionalVideoIdeas?.length ? <Panel title="Optional video ideas" description="Coffee is enough. Use these if you both feel like filming.">
      {brief.optionalVideoIdeas.map(idea => <div className="list-row" key={idea.text}><p>{idea.text}</p><EvidenceChips evidence={idea.evidence} sources={current.sources} /></div>)}
    </Panel> : null}
    {current.status === 'generating' && <p className="muted" role="status">Updating the introduction. You can respond now.</p>}
    {retryError && <div className="actions"><Feedback error={retryError} /><Button tone="secondary" onClick={() => setRetry(value => value + 1)}>Retry introduction reasons</Button></div>}
    {current.status === 'fallback' && !retryError && <div><Button tone="ghost" disabled={requestStatus === 'generating'}
      onClick={() => setRetry(value => value + 1)}>Refresh introduction reasons</Button></div>}
    {detail.partner && <ReportForm circleId={detail.circleId} subjectId={detail.partner.userId} matchId={detail.id} category="incorrect_evidence" label="This reason is inaccurate" />}
  </section>;
}

export function MatchPage({ matchId, me }: { matchId: string; me: Me }) {
  const { data: detail, error, refresh: refreshMatch } = useRead<MatchDetail>(`/matches/${matchId}`);
  const status = detail?.status;
  const now = useClock();
  useEffect(() => {
    if (!status || !['offered', 'planning', 'scheduled', 'completion_pending'].includes(status)) return;
    const timer = setInterval(() => { if (!document.hidden) refreshMatch(); }, 12000);
    return () => clearInterval(timer);
  }, [status, refreshMatch]);
  if (error) return <ReadError error={error} retry={refreshMatch} publicMissing />;
  if (!detail) return <Loading />;
  const partner = detail.partner;
  const zone = me.profile?.timezone ?? detail.timezone;
  const terminal = detail.status.startsWith('closed_') || detail.status === 'completed' || detail.status === 'completion_disputed';
  const planning = Boolean(detail.proposal && !['closed_declined', 'closed_expired', 'closed_cancelled'].includes(detail.status));
  const hasThread = detail.canMessage || Boolean(detail.proposal);
  return <>
    <PageHeading back={`/rounds/${detail.roundId}`} eyebrow="Your introduction"
      title={partner ? `Meet ${partner.displayName}.` : 'Your introduction.'} />
    {partner && <Panel className="partner-panel">
      <div className="profile-intro"><Avatar name={partner.displayName} large /><div>
        <Chip>{matchLabels[detail.status]}</Chip>
        <p>{partner.bio}</p>
        <Tags values={[...new Set([...partner.nicheTags, ...partner.formatTags])]} />
        <div className="tags">{partner.links.map((url, index) => <SourceLink key={index} url={url} />)}</div>
      </div></div>
      <Context context={detail.context} />
    </Panel>}
    {!partner && <Panel title={matchLabels[detail.status]} description="This creator’s details are unavailable." />}
    {detail.planNotice && <p className="feedback" role="status">{detail.planNotice}</p>}
    {detail.status === 'offered' && partner && <Reasons detail={detail} />}
    {detail.status === 'offered' && <Rsvp detail={detail} zone={zone} now={now} />}
    {planning && <Plan detail={detail} zone={zone} now={now} />}
    {planning && <Attendance detail={detail} zone={zone} now={now} />}
    {terminal && ['closed_declined', 'closed_expired', 'closed_cancelled'].includes(detail.status) && <Empty title={matchLabels[detail.status]}
      description="If you’re eligible to rejoin, you can do that deliberately from the round page.">
      <LinkButton to={`/rounds/${detail.roundId}`} secondary>Open this round</LinkButton></Empty>}
    {hasThread && <Messages matchId={detail.id} me={me.userId}
      partnerName={partner?.displayName} canMessage={detail.canMessage} zone={zone} />}
    {detail.status !== 'offered' && partner && <Reasons detail={detail} />}
    <ReportForm circleId={detail.circleId} subjectId={partner?.userId} matchId={detail.id} />
  </>;
}

function Rsvp({ detail, zone, now }: { detail: MatchDetail; zone: string; now: number }) {
  const action = useAction();
  const expired = Date.parse(detail.responseDeadline) <= now;
  function respond(response: 'accept' | 'decline') {
    if (response === 'decline' && !window.confirm('Decline this introduction? Both participants will be released from the match.')) return;
    void action.mutate(`/matches/${detail.id}/respond`, 'POST', {
      expectedVersion: detail.version, expectedStatus: 'offered', response,
    }, response === 'accept' ? 'Introduction accepted.' : 'Introduction declined.');
  }
  return <Panel title="Would you like to meet?" description={`Respond by ${dateTime(detail.responseDeadline, zone)}. If you both accept, agree on a plan by ${dateTime(detail.planningDeadline, zone)}.`}>
    {expired ? <p className="feedback">The response deadline has passed. Check the round for the latest status.</p>
      : <><p><Clock3 size={16} aria-hidden /> Suggested start {dateTime(detail.suggestedSlot.startAt, zone)}</p>
        <div className="actions">
          {detail.ownResponse === 'accepted' ? <Chip>You accepted · waiting for their response</Chip>
            : <Button disabled={action.busy} onClick={() => respond('accept')}>Accept introduction</Button>}
          <Button tone="secondary" disabled={action.busy} onClick={() => respond('decline')}>Decline</Button>
        </div></>}
    <Feedback {...action} />
  </Panel>;
}

function Plan({ detail, zone, now }: { detail: MatchDetail; zone: string; now: number }) {
  const action = useAction();
  const plan = detail.proposal;
  if (!plan) return null;
  const start = Date.parse(plan.startAt);
  const responseOpen = detail.status === 'planning' && Date.parse(detail.planningDeadline) > now && start > now;
  const canEdit = start > now && (responseOpen || detail.status === 'scheduled');
  const cancellable = detail.status === 'planning' || (detail.status === 'scheduled' && Date.parse(plan.endAt) > now);
  return <Panel title={detail.status === 'planning' ? 'Agree on your coffee plan' : matchLabels[detail.status]} className="plan-panel">
    <div className="spread"><div className="plan-place"><Coffee size={23} aria-hidden /><h3>{plan.venueSnapshot.name}</h3></div><Chip>Plan v{plan.version}</Chip></div>
    <dl className="plan-facts"><div><dt><MapPin size={17} aria-hidden /> Café address</dt><dd>{plan.venueSnapshot.address}</dd></div>
      <div><dt><CalendarDays size={17} aria-hidden /> Date and time</dt><dd>{dateTime(plan.startAt, zone)} · 45 minutes</dd></div>
      <div><dt>Venue source</dt><dd><SourceLink url={plan.venueSnapshot.sourceUrl}>Café information</SourceLink>
        <small>Checked {dateOnly(plan.venueSnapshot.checkedAt, zone)}. Check hours before you go.</small></dd></div>
    </dl>
    {detail.status === 'planning' && <>
      <p>{detail.approvalCount} of 2 approved this version. Approve by {dateTime(detail.planningDeadline, zone)}.</p>
      <p className="muted">Both people must approve the exact same café and time. Editing clears both approvals.</p>
      {!responseOpen && <p className="feedback">This plan’s approval deadline has passed.</p>}
      {responseOpen && (detail.ownApproved ? <p className="feedback success">You approved this version. Waiting for the other creator.</p>
        : <Button disabled={action.busy} onClick={() => void action.mutate(`/matches/${detail.id}/approve`, 'POST',
          { expectedVersion: plan.version }, 'Current plan approved.')}>Approve plan v{plan.version}</Button>)}
    </>}
    {detail.status === 'scheduled' && <p className="feedback success">You both approved this version. Your coffee date is confirmed between you.</p>}
    {canEdit && detail.sharedSlots.length > 0 && detail.sharedVenues.length > 0 && <details key={plan.version} className="disclosure">
      <summary>Suggest a different time or café</summary>
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void action.mutate(`/matches/${detail.id}/proposals`, 'POST', {
          expectedVersion: plan.version, venueId: stringValue(data, 'venueId'), slotStart: stringValue(data, 'slotStart'),
        }, 'Plan saved. Both creators can review the current version.');
      }}>
        <Field label="Shared café"><select name="venueId" defaultValue={plan.venueId} required>{detail.sharedVenues.map(venue =>
          <option key={venue.id} value={venue.id}>{venue.name}</option>)}</select></Field>
        <Field label="Shared time"><select name="slotStart" defaultValue={plan.startAt} required>{detail.sharedSlots.map(slot =>
          <option key={slot.startAt} value={slot.startAt}>{dateTime(slot.startAt, zone)}</option>)}</select></Field>
        <p className="muted">Changing the plan requires two new approvals.</p>
        <div><Button type="submit" disabled={action.busy}>Save proposed plan</Button></div>
      </form>
    </details>}
    {cancellable && <details className="disclosure">
      <summary>Cancel this meeting</summary><p>Cancel the coffee plan for both of you and release the match.</p>
      <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate(`/matches/${detail.id}/cancel`, 'POST',
        { expectedVersion: detail.version, expectedProposalVersion: plan.version }, 'Meeting cancelled.')}>Cancel meeting for both</Button>
    </details>}
    <Feedback {...action} />
  </Panel>;
}

function Attendance({ detail, zone, now }: { detail: MatchDetail; zone: string; now: number }) {
  const action = useAction();
  const finalVersion = detail.scheduledVersion;
  if (!detail.proposal || !finalVersion) return null;
  if (detail.status === 'completed') return <Panel title="You both reported meeting" className="feature-panel">
    <p className="badge-row"><Award size={20} aria-hidden /> Mutually reported meeting</p>
  </Panel>;
  if (detail.status === 'completion_disputed' || detail.status === 'closed_unconfirmed') return <Panel
    title={matchLabels[detail.status]} description={detail.status === 'completion_disputed' ? 'The reports didn’t establish a mutually reported meeting.' : 'The reporting window closed without a mutually reported meeting.'}>
    <ReportForm circleId={detail.circleId} matchId={detail.id} subjectId={detail.partner?.userId} category="attendance_correction" label="Request attendance correction" />
  </Panel>;
  if (!['scheduled', 'completion_pending'].includes(detail.status)) return null;
  const ended = Date.parse(detail.proposal.endAt) <= now;
  return <Panel title="Did you meet?" description="Each person submits their own answer after the scheduled end.">
    {!ended && <p className="muted">Reporting opens after {dateTime(detail.proposal.endAt, zone)}.</p>}
    {ended && (detail.ownReport ? <>
      <Chip>{detail.ownReport.answer === 'met' ? 'You reported that you met' : 'You reported that you didn’t meet'}</Chip>
      <p className="muted">{detail.counterpartReported ? 'The other creator has submitted their report.' : 'The other creator hasn’t submitted a report yet.'}</p>
      <ReportForm circleId={detail.circleId} subjectId={detail.partner?.userId} matchId={detail.id}
        category="attendance_correction" label="Request attendance correction" />
    </> : <form className="form" onSubmit={event => {
      event.preventDefault();
      const answer = new FormData(event.currentTarget).get('answer');
      if (answer === 'met' || answer === 'did_not_meet') void action.mutate(`/matches/${detail.id}/completion`, 'POST',
        { expectedVersion: finalVersion, answer }, 'Your report was saved.');
    }}>
      <fieldset><legend>Your attendance report</legend>
        <label className="toggle"><input type="radio" required name="answer" value="met" /> <span>Yes, we met</span></label>
        <label className="toggle"><input type="radio" required name="answer" value="did_not_meet" /> <span>We didn’t meet</span></label>
      </fieldset>
      <div><Button type="submit" disabled={action.busy}>Submit my report</Button></div>
    </form>)}
    <Feedback {...action} />
  </Panel>;
}

function Messages({ matchId, me, partnerName, canMessage, zone }: {
  matchId: string; me: string; partnerName?: string; canMessage: boolean; zone: string;
}) {
  const { request } = useRuntime();
  const [messages, setMessages] = useState<RoundMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [permission, setPermission] = useState(canMessage);
  const [retry, setRetry] = useState(0);
  const action = useAction();
  const cursor = useRef<string | null>(null);
  const messageId = useRef<{ text: string; id: string } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const path = `/matches/${matchId}/messages`;
  const merge = useCallback((incoming: RoundMessage[]) => {
    if (!incoming.length) return;
    setMessages(previous => {
      const merged = new Map(previous.map(message => [message.id, message]));
      for (const message of incoming) merged.set(message.id, message);
      return [...merged.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    });
  }, []);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let failureCount = 0;
    let timer: number | undefined;
    const poll = async () => {
      if (!active || document.hidden || inFlight) return;
      inFlight = true;
      if (timer !== undefined) window.clearTimeout(timer);
      try {
        const query = cursor.current ? `&cursor=${encodeURIComponent(cursor.current)}` : '';
        const result = await request<MessagePage>(`${path}?limit=50${query}`);
        if (!active) return;
        cursor.current = result.nextCursor ?? cursor.current;
        merge(result.messages);
        setPermission(result.canMessage ?? canMessage);
        setLoaded(true);
        setError('');
        failureCount = 0;
      } catch (cause) {
        if (!active) return;
        setError(errorMessage(cause));
        if (cause instanceof RequestError && [401, 403, 404].includes(cause.status ?? 0)) {
          setMessages([]);
          setPermission(false);
          return;
        }
        failureCount++;
      } finally {
        inFlight = false;
      }
      if (active && !document.hidden) timer = window.setTimeout(poll, Math.min(30000, 5000 * 2 ** failureCount));
    };
    const visibility = () => {
      if (document.hidden && timer !== undefined) window.clearTimeout(timer);
      else if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', visibility);
    void poll();
    return () => { active = false; document.removeEventListener('visibilitychange', visibility); if (timer !== undefined) window.clearTimeout(timer); };
  }, [request, path, retry, canMessage, merge]);
  useEffect(() => {
    if (!list.current) return;
    list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const fitComposer = () => {
      const form = composer.current;
      if (form?.contains(document.activeElement) && viewport && form.getBoundingClientRect().bottom > viewport.height + viewport.offsetTop - 10) {
        form.scrollIntoView({ block: 'end' });
      }
    };
    viewport?.addEventListener('resize', fitComposer);
    return () => viewport?.removeEventListener('resize', fitComposer);
  }, []);
  return <Panel title="Private messages" description="Only the pair and curators with audited troubleshooting access can read this thread.">
    {error && <div className="actions"><Feedback error={error} /><Button tone="secondary" onClick={() => setRetry(value => value + 1)}>Retry messages</Button></div>}
    <div className="thread" role="log" aria-label="Match messages" ref={list} tabIndex={0}>
      {!loaded && !error && <p role="status">Loading messages…</p>}
      {loaded && !messages.length && <p className="muted"><MessageCircle size={17} aria-hidden /> No messages yet.</p>}
      {messages.map(message => <div key={message.id} className={`message ${message.authorId === me ? 'own' : ''}`}>
        <span>{message.authorId === me ? 'You' : partnerName ?? 'Other creator'}</span>
        <p>{message.text}</p><time dateTime={message.createdAt}>{dateTime(message.createdAt, zone)}</time>
      </div>)}
    </div>
    {permission && canMessage ? <form className="composer" ref={composer} onSubmit={event => {
      event.preventDefault();
      const text = draft.trim();
      if (!text) return;
      void action.run(async () => {
        if (messageId.current?.text !== text) messageId.current = { text, id: requestUuid() };
        const id = messageId.current.id;
        const message = await request<RoundMessage>(path, 'POST', { text, clientMessageId: id }, id);
        merge([message]);
        setDraft(current => current.trim() === text ? '' : current);
        messageId.current = null;
      });
    }}>
      <Field label="Message"><textarea name="message" rows={2} value={draft} maxLength={1000}
        placeholder="Say hello or share a detail about the plan" onChange={event => setDraft(event.target.value)} /></Field>
      <Button type="submit" disabled={action.busy || !draft.trim()}><Send size={16} aria-hidden />Send</Button>
    </form> : <p className="muted">Sending messages is unavailable for this introduction.</p>}
    <Feedback {...action} />
  </Panel>;
}

