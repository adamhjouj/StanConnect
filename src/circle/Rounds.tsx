import { ArrowRight, Award, CalendarDays, Clock3, Coffee, GitBranch, MapPin, MessageCircle, Send } from '../ui/glyphs';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import type { CreatorStage, MatchDetail, MatchState, MessagePage, RoundDetail, RoundIntent, RoundMessage, WaitlistReason } from '../../web/lib/contracts/round';
import { Avatar, Button, Chip, Empty, EvidenceChips, Feedback, Link, LinkButton, PageHeading, Panel, PanelsPending, ReadError, SourceLink, Tags } from '../ui/Kit';
import { ReportForm } from './Member';
import { memberProfile, useProfile } from './Profile';
import { Press } from '../ui/StanKit';
import { dateInputToInstant, dateOnly, dateTime, errorMessage, RequestError, requestUuid, titleCase, useAction, useClock, useRead, useRuntime, stringValue } from './runtime';
import { Block, Copy, Disclosure } from '../ui/Content';
import { Field, FieldGroup, Form, Input, Option, RadioOptions, Select, Toggle } from '../ui/Form';
import { confirmAction, onPageVisibilityChange, pageVisible } from '../ui/environment';
import { MessageComposer, MessageThread } from '../ui/MessageThread';
import type { FormValues } from '../ui/primitives.types';

const intents: RoundIntent[] = ['conversation', 'friendship', 'advice', 'motivation', 'filming'];
const stages: CreatorStage[] = ['emerging', 'building', 'established'];
export const waitlistReasons: Record<WaitlistReason, string> = {
  no_compatible_partner: 'No one currently shares your group and round preferences.',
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
  if (!read.data) return <PanelsPending />;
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
      <Block className="spread"><Copy><CalendarDays size={17} aria-hidden /> {dateTime(round.startsAt, zone)} to {dateTime(round.endsAt, zone)}</Copy>
        <Chip>{titleCase(round.status)}</Chip></Block>
      <Copy className="muted">Times shown in {zone}. Each meeting is 45 minutes.</Copy>
      {activeMatchId && <LinkButton to={`/matches/${activeMatchId}`}>Open your introduction <ArrowRight size={16} aria-hidden /></LinkButton>}
    </Panel>
    {!activeMatchId && joined && entry?.poolState === 'paused' && round.status !== 'closed' &&
      <Panel title="You’re paused" description="If you’d like another introduction, rejoin this round with your original choices.">
        <Button disabled={action.busy} onClick={() => void action.mutate(`${path}/rejoin`, 'POST', { expectedVersion: entry.version },
          'You rejoined the eligible pool.')}>Rejoin this round</Button><Feedback {...action} />
      </Panel>}
    {!activeMatchId && entry?.waitlistReason && <Empty title="You’re waiting for a match"
      description={waitlistReasons[entry.waitlistReason] ?? 'No eligible introduction is available at the moment.'}>
      <Copy>If you finish the round unmatched, your next eligible round gets priority.</Copy>
    </Empty>}
    {canEnter && (!activeMatchId && entry?.poolState !== 'paused') &&
      <EntryForm key={entry?.version ?? 0} detail={read.data} zone={zone} allowSharing={me.settings?.pairEvidenceConsent === true} />}
    {(!canEnter || activeMatchId) && !joined && !activeMatchId && <Empty title={round.status === 'closed' ? 'This round is closed' : 'Opt-in is closed'}
      description="Check the circle when you’re ready for a future round." />}
    {joined && !activeMatchId && !entry?.waitlistReason && !canEnter && entry.poolState === 'eligible' &&
      <Panel title="You opted in" description="Come back here after curators run matching to see your status." />}
    {joined && entry.poolState !== 'finished' && round.status !== 'closed' && <Disclosure className="disclosure panel" title="Withdraw from this round"><Copy>Withdrawing will cancel any active match or plan for this round.</Copy>
      <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate(`${path}/withdraw`, 'POST',
        { expectedVersion: entry.version }, 'You withdrew from the round.')}>Withdraw from this round</Button><Feedback {...action} />
    </Disclosure>}
    {matches.filter(match => match.id !== activeMatchId).length > 0 && <Panel title="Previous introductions">
      {matches.filter(match => match.id !== activeMatchId).map(match => <Block className="list-row" key={match.id}>
        <Link to={`/matches/${match.id}`}>{matchLabels[match.status]}</Link>
      </Block>)}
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
  async function submit(form: FormValues) {
    setValidation('');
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
    <Form className="form" onSubmit={submit}>
      <FieldGroup title="What would you like to get out of it?">
        <Block className="checkbox-grid">{intents.map(intent => <Toggle key={intent} name="intent" value={intent}
          defaultChecked={entry?.intents.includes(intent)}>{titleCase(intent)}</Toggle>)}</Block>
      </FieldGroup>
      <FieldGroup title="Available 45-minute slots">
        <Block className="time-input">
          <Field label="Local start time" hint={zone}><Input type="datetime-local" value={candidate} onValueChange={value => setCandidate(value)} step={900} /></Field>
          <Button tone="secondary" onClick={addSlot} disabled={!candidate || slots.length >= 96}>Add time</Button>
        </Block>
        {slots.length > 0 && <Block as="ul" className="plain-list slot-list">{slots.map(slot => <Block as="li" key={slot} className="spread">
          <Copy as="span">{dateTime(slot, zone)}</Copy><Button tone="ghost" aria-label={`Remove ${dateTime(slot, zone)}`}
            onClick={() => setSlots(current => current.filter(value => value !== slot))}>Remove</Button>
        </Block>)}</Block>}
      </FieldGroup>
      <FieldGroup title="Cafés you can get to">
        {venues.map(venue => <Block key={venue.id} className="venue-choice"><Toggle name="venue" value={venue.id} defaultChecked={entry?.venueIds.includes(venue.id)}>
          <Copy as="strong">{venue.name}</Copy><Copy as="small">{venue.address}</Copy></Toggle>
          <SourceLink url={venue.sourceUrl}>Café information</SourceLink></Block>)}
      </FieldGroup>
      <Disclosure className="disclosure" title="Creator stage preferences">
        <FieldGroup title="Acceptable stages (optional)"><Block className="checkbox-grid">
          {stages.map(stage => <Toggle key={stage} name="stage" value={stage} defaultChecked={entry?.stageLimits?.includes(stage)}>{titleCase(stage)}</Toggle>)}
        </Block></FieldGroup>
        <Field label="Preferred stage (optional)"><Select name="stagePreference" defaultValue={entry?.stagePreference ?? ''}>
          <Option value="">No preference</Option>{stages.map(stage => <Option key={stage} value={stage}>{titleCase(stage)}</Option>)}
        </Select></Field>
      </Disclosure>
      <Toggle required name="shareConsent" defaultChecked={entry?.shareConsent}>Share the selected pair evidence for this round if I’m matched.</Toggle>
      {!allowSharing && <Copy className="feedback">Turn on pair evidence sharing in <Link to="/profile">your profile</Link> to opt in.</Copy>}
      <Block><Button type="submit" disabled={action.busy || !allowSharing}>{entry?.optState === 'joined' ? 'Save round choices' : 'Join this round'}
        <ArrowRight size={16} color="#fff" aria-hidden /></Button></Block>
      <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
    </Form>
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
  return <Block className="match-context">
    <GitBranch size={19} aria-hidden />
    <Block><Copy as="strong">{context.label}</Copy>
      {context.kind === 'invitation_path' && <Block as="ul" className="plain-list context-path">{context.arrows.map(({ fromUserId, toUserId }) =>
        <Block as="li" key={`${fromUserId}:${toUserId}`}>
          {context.people.find(person => person.userId === fromUserId)?.displayName}
          <ArrowRight size={14} aria-hidden />
          {context.people.find(person => person.userId === toUserId)?.displayName}
        </Block>)}</Block>}
    </Block>
  </Block>;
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
    const timer = setInterval(() => {
      if (pageVisible()) { setRequestStatus(undefined); refresh(); }
    }, 5000);
    return () => clearInterval(timer);
  }, [current.status, refresh, requestStatus]);
  if (current.status === 'redacted') return <Panel title="Introduction evidence is unavailable"
    description="Some sharing permissions changed after this introduction was made." />;
  const reasons = brief?.reasons?.length === 3 ? brief.reasons : [
    { status: 'unknown', title: 'Conversation intent', explanation: 'No shareable reason is available yet.', evidence: [] },
    { status: 'unknown', title: 'Creative overlap', explanation: 'No supplied source supports a comparison yet.', evidence: [] },
    { status: 'unknown', title: 'Complementary strengths', explanation: 'No demonstrated complement is available yet.', evidence: [] },
  ];
  return <Block as="section" className="stack" aria-labelledby="reasons-title">
    <Block className="spread"><Copy as="h2" id="reasons-title">Why you might meet</Copy>
      <Chip>{current.origin === 'ai' ? 'AI-assisted' : 'From shared profile evidence'}</Chip></Block>
    <Block className="grid three reason-grid">
      {reasons.map(reason => <Panel key={reason.title} className="reason-card">
        <Copy as="span" className="eyebrow">{reason.status === 'unknown' ? 'Unknown' : 'Supported by sources'}</Copy>
        <Copy as="h3">{reason.title}</Copy><Copy>{reason.explanation}</Copy><EvidenceChips evidence={reason.evidence} sources={current.sources} />
      </Panel>)}
    </Block>
    {brief?.conversationStarters?.length ? <Panel title="Conversation starters"><Block as="ul">{brief.conversationStarters.map(idea => <Block as="li" key={idea}>{idea}</Block>)}</Block></Panel> : null}
    {brief?.optionalVideoIdeas?.length ? <Panel title="Optional video ideas" description="Coffee is enough. Use these if you both feel like filming.">
      {brief.optionalVideoIdeas.map(idea => <Block className="list-row" key={idea.text}><Copy>{idea.text}</Copy><EvidenceChips evidence={idea.evidence} sources={current.sources} /></Block>)}
    </Panel> : null}
    {current.status === 'generating' && <Copy className="muted" role="status">Updating the introduction. You can respond now.</Copy>}
    {retryError && <Block className="actions"><Feedback error={retryError} /><Button tone="secondary" onClick={() => setRetry(value => value + 1)}>Retry introduction reasons</Button></Block>}
    {current.status === 'fallback' && !retryError && <Block><Button tone="ghost" disabled={requestStatus === 'generating'}
      onClick={() => setRetry(value => value + 1)}>Refresh introduction reasons</Button></Block>}
    {detail.partner && <ReportForm circleId={detail.circleId} subjectId={detail.partner.userId} matchId={detail.id} category="incorrect_evidence" label="This reason is inaccurate" />}
  </Block>;
}

export function MatchPage({ matchId, me }: { matchId: string; me: Me }) {
  const { data: detail, error, refresh: refreshMatch } = useRead<MatchDetail>(`/matches/${matchId}`);
  const status = detail?.status;
  const now = useClock();
  useEffect(() => {
    if (!status || !['offered', 'planning', 'scheduled', 'completion_pending'].includes(status)) return;
    const timer = setInterval(() => { if (pageVisible()) refreshMatch(); }, 12000);
    return () => clearInterval(timer);
  }, [status, refreshMatch]);
  const openProfile = useProfile();
  if (error) return <ReadError error={error} retry={refreshMatch} publicMissing />;
  if (!detail) return <PanelsPending lead={false} bare face />;
  const partner = detail.partner;
  const zone = me.profile?.timezone ?? detail.timezone;
  const terminal = detail.status.startsWith('closed_') || detail.status === 'completed' || detail.status === 'completion_disputed';
  const planning = Boolean(detail.proposal && !['closed_declined', 'closed_expired', 'closed_cancelled'].includes(detail.status));
  const hasThread = detail.canMessage || Boolean(detail.proposal);
  return <>
    <PageHeading back={`/rounds/${detail.roundId}`} eyebrow="Your introduction"
      title={partner ? `Meet ${partner.displayName}.` : 'Your introduction.'} />
    {partner && <Panel className="partner-panel">
      <Block className="profile-intro"><Press label={`${partner.displayName}’s profile`} sink={0.94}
        onPress={event => openProfile(memberProfile({ userId: partner.userId, name: partner.displayName }, me.userId, {
          knownFor: partner.bio || null, tags: [...new Set([...partner.nicheTags, ...partner.formatTags])] }), event.nativeEvent)}>
        <Avatar name={partner.displayName} large /></Press><Block>
        <Chip>{matchLabels[detail.status]}</Chip>
        <Copy>{partner.bio}</Copy>
        <Tags values={[...new Set([...partner.nicheTags, ...partner.formatTags])]} />
        <Block className="tags">{partner.links.map((url, index) => <SourceLink key={index} url={url} />)}</Block>
      </Block></Block>
      <Context context={detail.context} />
    </Panel>}
    {!partner && <Panel title={matchLabels[detail.status]} description="This creator’s details are unavailable." />}
    {detail.planNotice && <Copy className="feedback" role="status">{detail.planNotice}</Copy>}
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
  async function respond(response: 'accept' | 'decline') {
    if (response === 'decline' && !(await confirmAction('Decline this introduction? Both participants will be released from the match.'))) return;
    void action.mutate(`/matches/${detail.id}/respond`, 'POST', {
      expectedVersion: detail.version, expectedStatus: 'offered', response,
    }, response === 'accept' ? 'Introduction accepted.' : 'Introduction declined.');
  }
  return <Panel title="Would you like to meet?" description={`Respond by ${dateTime(detail.responseDeadline, zone)}. If you both accept, agree on a plan by ${dateTime(detail.planningDeadline, zone)}.`}>
    {expired ? <Copy className="feedback">The response deadline has passed. Check the round for the latest status.</Copy>
      : <><Copy><Clock3 size={16} aria-hidden /> Suggested start {dateTime(detail.suggestedSlot.startAt, zone)}</Copy>
        <Block className="actions">
          {detail.ownResponse === 'accepted' ? <Chip>You accepted · waiting for their response</Chip>
            : <Button disabled={action.busy} onClick={() => respond('accept')}>Accept introduction</Button>}
          <Button tone="secondary" disabled={action.busy} onClick={() => respond('decline')}>Decline</Button>
        </Block></>}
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
    <Block className="spread"><Block className="plan-place"><Coffee size={23} aria-hidden /><Copy as="h3">{plan.venueSnapshot.name}</Copy></Block><Chip>Plan v{plan.version}</Chip></Block>
    <Block as="dl" className="plan-facts"><Block><Copy as="dt"><MapPin size={17} aria-hidden /> Café address</Copy><Block as="dd">{plan.venueSnapshot.address}</Block></Block>
      <Block><Copy as="dt"><CalendarDays size={17} aria-hidden /> Date and time</Copy><Block as="dd">{dateTime(plan.startAt, zone)} · 45 minutes</Block></Block>
      <Block><Copy as="dt">Venue source</Copy><Block as="dd"><SourceLink url={plan.venueSnapshot.sourceUrl}>Café information</SourceLink>
        <Copy as="small">Checked {dateOnly(plan.venueSnapshot.checkedAt, zone)}. Check hours before you go.</Copy></Block></Block>
    </Block>
    {detail.status === 'planning' && <>
      <Copy>{detail.approvalCount} of 2 approved this version. Approve by {dateTime(detail.planningDeadline, zone)}.</Copy>
      <Copy className="muted">Both people must approve the exact same café and time. Editing clears both approvals.</Copy>
      {!responseOpen && <Copy className="feedback">This plan’s approval deadline has passed.</Copy>}
      {responseOpen && (detail.ownApproved ? <Copy className="feedback success">You approved this version. Waiting for the other creator.</Copy>
        : <Button disabled={action.busy} onClick={() => void action.mutate(`/matches/${detail.id}/approve`, 'POST',
          { expectedVersion: plan.version }, 'Current plan approved.')}>Approve plan v{plan.version}</Button>)}
    </>}
    {detail.status === 'scheduled' && <Copy className="feedback success">You both approved this version. Your coffee date is confirmed between you.</Copy>}
    {canEdit && detail.sharedSlots.length > 0 && detail.sharedVenues.length > 0 && <Disclosure key={plan.version} className="disclosure" title="Suggest a different time or café">
      <Form className="form" onSubmit={data => {
        void action.mutate(`/matches/${detail.id}/proposals`, 'POST', {
          expectedVersion: plan.version, venueId: stringValue(data, 'venueId'), slotStart: stringValue(data, 'slotStart'),
        }, 'Plan saved. Both creators can review the current version.');
      }}>
        <Field label="Shared café"><Select name="venueId" defaultValue={plan.venueId} required>{detail.sharedVenues.map(venue =>
          <Option key={venue.id} value={venue.id}>{venue.name}</Option>)}</Select></Field>
        <Field label="Shared time"><Select name="slotStart" defaultValue={plan.startAt} required>{detail.sharedSlots.map(slot =>
          <Option key={slot.startAt} value={slot.startAt}>{dateTime(slot.startAt, zone)}</Option>)}</Select></Field>
        <Copy className="muted">Changing the plan requires two new approvals.</Copy>
        <Block><Button type="submit" disabled={action.busy}>Save proposed plan</Button></Block>
      </Form>
    </Disclosure>}
    {cancellable && <Disclosure className="disclosure" title="Cancel this meeting"><Copy>Cancel the coffee plan for both of you and release the match.</Copy>
      <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate(`/matches/${detail.id}/cancel`, 'POST',
        { expectedVersion: detail.version, expectedProposalVersion: plan.version }, 'Meeting cancelled.')}>Cancel meeting for both</Button>
    </Disclosure>}
    <Feedback {...action} />
  </Panel>;
}

function Attendance({ detail, zone, now }: { detail: MatchDetail; zone: string; now: number }) {
  const action = useAction();
  const finalVersion = detail.scheduledVersion;
  if (!detail.proposal || !finalVersion) return null;
  if (detail.status === 'completed') return <Panel title="You both reported meeting" className="feature-panel">
    <Copy className="badge-row"><Award size={20} aria-hidden /> Mutually reported meeting</Copy>
  </Panel>;
  if (detail.status === 'completion_disputed' || detail.status === 'closed_unconfirmed') return <Panel
    title={matchLabels[detail.status]} description={detail.status === 'completion_disputed' ? 'The reports didn’t establish a mutually reported meeting.' : 'The reporting window closed without a mutually reported meeting.'}>
    <ReportForm circleId={detail.circleId} matchId={detail.id} subjectId={detail.partner?.userId} category="attendance_correction" label="Request attendance correction" />
  </Panel>;
  if (!['scheduled', 'completion_pending'].includes(detail.status)) return null;
  const ended = Date.parse(detail.proposal.endAt) <= now;
  return <Panel title="Did you meet?" description="Each person submits their own answer after the scheduled end.">
    {!ended && <Copy className="muted">Reporting opens after {dateTime(detail.proposal.endAt, zone)}.</Copy>}
    {ended && (detail.ownReport ? <>
      <Chip>{detail.ownReport.answer === 'met' ? 'You reported that you met' : 'You reported that you didn’t meet'}</Chip>
      <Copy className="muted">{detail.counterpartReported ? 'The other creator has submitted their report.' : 'The other creator hasn’t submitted a report yet.'}</Copy>
      <ReportForm circleId={detail.circleId} subjectId={detail.partner?.userId} matchId={detail.id}
        category="attendance_correction" label="Request attendance correction" />
    </> : <Form className="form" onSubmit={form => {
      const answer = form.get('answer');
      if (answer === 'met' || answer === 'did_not_meet') void action.mutate(`/matches/${detail.id}/completion`, 'POST',
        { expectedVersion: finalVersion, answer }, 'Your report was saved.');
    }}>
      <FieldGroup title="Your attendance report">
        <RadioOptions name="answer" options={[{ value: 'met', children: 'Yes, we met' }, { value: 'did_not_meet', children: 'We didn’t meet' }]} />
      </FieldGroup>
      <Block><Button type="submit" disabled={action.busy}>Submit my report</Button></Block>
    </Form>)}
    <Feedback {...action} />
  </Panel>;
}

/** Polls a match thread: the latest page first, then newer messages. */
export function useMatchMessages(matchId: string, canMessage: boolean) {
  const { request } = useRuntime();
  const [messages, setMessages] = useState<RoundMessage[]>([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [permission, setPermission] = useState(canMessage);
  const [retry, setRetry] = useState(0);
  const action = useAction();
  const cursor = useRef<string | null>(null);
  const messageId = useRef<{ text: string; id: string } | null>(null);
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (!active || !pageVisible() || inFlight) return;
      inFlight = true;
      if (timer !== undefined) clearTimeout(timer);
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
      if (active && pageVisible()) timer = setTimeout(poll, Math.min(30000, 5000 * 2 ** failureCount));
    };
    const visibility = () => {
      if (!pageVisible() && timer !== undefined) clearTimeout(timer);
      else if (pageVisible()) void poll();
    };
    const stopWatching = onPageVisibilityChange(visibility);
    void poll();
    return () => { active = false; stopWatching(); if (timer !== undefined) clearTimeout(timer); };
  }, [request, path, retry, canMessage, merge]);
  const send = (text: string) => action.run(async () => {
    if (messageId.current?.text !== text) messageId.current = { text, id: requestUuid() };
    const id = messageId.current.id;
    merge([await request<RoundMessage>(path, 'POST', { text, clientMessageId: id }, id)]);
    messageId.current = null;
    return true;
  });
  return { messages, error, loaded, canSend: permission && canMessage, retry: () => setRetry(value => value + 1), send, action };
}

function Messages({ matchId, me, partnerName, canMessage, zone }: {
  matchId: string; me: string; partnerName?: string; canMessage: boolean; zone: string;
}) {
  const { messages, error, loaded, canSend, retry, send, action } = useMatchMessages(matchId, canMessage);
  const [draft, setDraft] = useState('');
  return <Panel title="Private messages" description="Only the pair and curators with audited troubleshooting access can read this thread.">
    {error && <Block className="actions"><Feedback error={error} /><Button tone="secondary" onClick={retry}>Retry messages</Button></Block>}
    <MessageThread count={messages.length}>
      {!loaded && !error && <Copy role="status">Loading messages…</Copy>}
      {loaded && !messages.length && <Copy className="muted"><MessageCircle size={17} aria-hidden /> No messages yet.</Copy>}
      {messages.map(message => <Block key={message.id} className={`message ${message.authorId === me ? 'own' : ''}`}>
        <Copy as="span">{message.authorId === me ? 'You' : partnerName ?? 'Other creator'}</Copy>
        <Copy>{message.text}</Copy><Copy as="time" dateTime={message.createdAt}>{dateTime(message.createdAt, zone)}</Copy>
      </Block>)}
    </MessageThread>
    {canSend ? <MessageComposer><Form className="composer" onSubmit={async () => {
      const text = draft.trim();
      if (text && await send(text)) setDraft(current => current.trim() === text ? '' : current);
    }}>
      <Field label="Message"><Input name="message" rows={2} value={draft} maxLength={1000}
        placeholder="Say hello or share a detail about the plan" onValueChange={value => setDraft(value)} /></Field>
      <Button type="submit" disabled={action.busy || !draft.trim()}><Send size={16} aria-hidden />Send</Button>
    </Form></MessageComposer> : <Copy className="muted">Sending messages is unavailable for this introduction.</Copy>}
    <Feedback {...action} />
  </Panel>;
}

