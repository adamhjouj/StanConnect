import { ArrowRight, CalendarDays, Coffee, ShieldCheck } from '../ui/glyphs';
import { useState } from 'react';
import type { CuratorOverview, Me, Membership } from '../../web/lib/contracts/member';
import type { CuratorRoundDetail, MatchDetail, RoundPreview, RunKind, Venue } from '../../web/lib/contracts/round';
import { Avatar, Button, Chip, Empty, Feedback, Link, LinkButton, NotFound, PageHeading, Panel, PanelsPending, ReadError, SourceLink } from '../ui/Kit';
import { InviteRow } from './Member';
import { matchLabels, waitlistReasons } from './Rounds';
import { dateInputToInstant, dateOnly, dateTime, errorMessage, localDateInput, titleCase, useAction, useClock, useRead, useRuntime, stringValue } from './runtime';
import { Block, Copy, Disclosure } from '../ui/Content';
import { Field, Form, Input, Option, Select, Toggle } from '../ui/Form';

type OverviewMember = CuratorOverview['members'][number];
type ApplicationItem = CuratorOverview['applications'][number];
const uuid = /^[0-9a-f-]{36}$/i;

export function CuratorPage({ route, me }: { route: string; me: Me }) {
  const [, area, id, extra] = route.split('/').filter(Boolean);
  const detail = area === 'applications' && id && !extra && uuid.test(id);
  const read = useRead<CuratorOverview>(detail ? `/curator/overview?applicationId=${id}` : '/curator/overview');
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <PanelsPending panels={3} />;
  const data = read.data;
  const zone = me.profile?.timezone ?? data.circle.timezone;
  let content;
  if (!area) content = <Overview data={data} zone={zone} />;
  else if (area === 'venues' && !id) content = <VenuePage data={data} zone={zone} />;
  else if (area === 'reports' && !id) content = <Reports data={data} zone={zone} />;
  else if (detail) {
    const application = data.applications.find(item => item.application.id === id);
    content = application ? <ApplicationDetail item={application} zone={zone} /> : <NotFound />;
  } else if (area === 'rounds' && id && !extra && uuid.test(id)) content = <CuratorRound roundId={id} zone={zone} />;
  else if (area === 'matches' && id && !extra && uuid.test(id)) content = <CuratorMatch matchId={id} zone={zone} />;
  else content = <NotFound />;
  return content;
}

function Overview({ data, zone }: { data: CuratorOverview; zone: string }) {
  const queue = data.applications.filter(item => ['waitlisted', 'under_review'].includes(item.membership.status));
  return <>
    <PageHeading eyebrow={data.circle.name} title="Curator console." description="Review applications, open rounds, check venues, and resolve private reports." />
    <Block className="grid four">
      {[
        ['Admitted', data.counts.admitted], ['Waitlisted', data.counts.waitlisted],
        ['Under review', data.counts.underReview], ['Open reports', data.counts.openReports],
      ].map(([label, count]) => <Block className="metric panel" key={label}><Copy as="strong">{count}</Copy><Copy>{label}</Copy></Block>)}
    </Block>
    <Block className="grid two">
      <Panel title="Application queue" description="Personal invitation redemptions are admitted through the invitation flow.">
        {queue.length ? queue.map(item => <Block className="list-row spread" key={item.application.id}>
          <Link to={`/curator/applications/${item.application.id}`}>{item.profile?.displayName || 'Applicant'}</Link>
          <Chip>{titleCase(item.membership.status)}</Chip>
        </Block>) : <Copy className="muted">No applications are waiting for review.</Copy>}
        {data.applications.length > queue.length && <Disclosure className="disclosure" title="Past applications">
          {data.applications.filter(item => !queue.includes(item)).map(item => <Block className="list-row spread" key={item.application.id}>
            <Link to={`/curator/applications/${item.application.id}`}>{item.profile?.displayName || 'Applicant'}</Link>
            <Chip>{titleCase(item.membership.status)}</Chip>
          </Block>)}
        </Disclosure>}
      </Panel>
      <Panel title="Round operations">
        {data.currentRound ? <><Copy>Current opt-in cutoff {dateTime(data.currentRound.optInCutoff, zone)}.</Copy>
          <LinkButton to={`/curator/rounds/${data.currentRound.id}`}>Manage current round <ArrowRight size={17} aria-hidden /></LinkButton></> :
          <CreateRound circle={data.circle} zone={zone} />}
        {data.rounds.filter(round => round.id !== data.currentRound?.id).length > 0 && <Disclosure className="disclosure" title="Previous rounds">
          {data.rounds.filter(round => round.id !== data.currentRound?.id).map(round =>
            <Block className="list-row spread" key={round.id}><Link to={`/curator/rounds/${round.id}`}>{dateTime(round.startsAt, zone)}</Link>
              <Chip>{titleCase(round.status)}</Chip></Block>)}
        </Disclosure>}
      </Panel>
    </Block>
    <Block className="grid two">
      <Panel title="Toronto cafés" description={`${data.venues.filter(venue => venue.active).length} active café records`}>
        <LinkButton to="/curator/venues"><Coffee size={17} aria-hidden /> Manage cafés</LinkButton>
      </Panel>
      <Panel title="Private reports" description="Safety, corrections and deletion requests.">
        <LinkButton to="/curator/reports"><ShieldCheck size={17} aria-hidden /> Review reports</LinkButton>
      </Panel>
    </Block>
    <Panel title="Founding admission" description="Review the work of a verified creator who has completed their profile before admitting them.">
      <FoundingAdmission members={data.members} />
    </Panel>
    <Panel title="Membership oversight">
      {data.members.length ? data.members.map(member => <MembershipControl key={member.membership.userId} member={member} />)
        : <Copy className="muted">No membership records yet.</Copy>}
    </Panel>
    <Panel title="Invitation oversight" description="Recipient details are private to the sponsor and scoped curators.">
      <CuratorInvites invites={data.invites} zone={zone} />
    </Panel>
  </>;
}

function FoundingAdmission({ members }: { members: OverviewMember[] }) {
  const action = useAction();
  return <Disclosure className="disclosure" title="Review a founding creator">
    <Form className="form" onSubmit={data => {
      const id = stringValue(data, 'userId');
      if (!uuid.test(id)) { void action.run(async () => { throw new Error('Enter the verified creator’s complete user UUID.'); }); return; }
      const membership = members.find(member => member.membership.userId === id)?.membership;
      void action.mutate(`/curator/memberships/${id}/review`, 'POST', {
        expectedVersion: membership?.version ?? 0, path: 'founding', action: 'admit', publicReason: stringValue(data, 'publicReason'),
        privateNote: stringValue(data, 'privateNote') || null,
      }, 'Founding membership admitted.');
    }}>
      <Field label="Verified creator’s user ID"><Input name="userId" required placeholder="User UUID" maxLength={36} /></Field>
      <Field label="Reason visible to the creator"><Input name="publicReason" required rows={3} maxLength={1000} /></Field>
      <Field label="Private review note (optional)"><Input name="privateNote" rows={2} maxLength={2000} /></Field>
      <Block><Button type="submit" disabled={action.busy}>Admit founding creator</Button></Block>
      <Feedback {...action} />
    </Form>
  </Disclosure>;
}

function MembershipControl({ member }: { member: OverviewMember }) {
  const { membership } = member;
  const action = useAction();
  const path = `/curator/memberships/${membership.userId}`;
  const suspended = membership.status === 'suspended';
  return <Disclosure className="disclosure" title={<>{member.displayName || 'Creator'} · {titleCase(membership.status)}</>}>
    <Block className="form">
      <Form className="form" onSubmit={data => {
        void action.mutate(`${path}/allowance`, 'PUT', { expectedVersion: membership.version, allowance: Number(data.get('allowance')) }, 'Invitation allowance updated.');
      }}>
        <Field label="Invitation allowance"><Input key={membership.version} name="allowance" type="number" min={0} max={2147483647}
          step={1} defaultValue={membership.inviteAllowance} required /></Field>
        <Block><Button type="submit" tone="secondary" disabled={action.busy}>Update allowance</Button></Block>
      </Form>
      <Form className="form" onSubmit={data => {
        const body = { expectedVersion: membership.version, reason: stringValue(data, 'reason') };
        if (!data.has('confirmed')) return;
        void action.mutate(`${path}/status`, 'POST', suspended ? { ...body, action: 'restore', status: stringValue(data, 'status') }
          : { ...body, action: 'suspend' }, suspended ? 'Membership restored.' : 'Membership suspended.');
      }}>
        <Field label={suspended ? 'Restoration reason' : 'Suspension reason'}><Input name="reason" required rows={2} maxLength={1000} /></Field>
        {suspended && <Field label="Restore membership as"><Select name="status"><Option value="admitted">Admitted</Option>
          <Option value="waitlisted">Waitlisted</Option></Select></Field>}
        <Toggle name="confirmed" required>{suspended ? 'I reviewed the suspension and am restoring this person’s access.'
          : 'I understand this will cancel active matches and revoke unused sponsorship invitations.'}</Toggle>
        <Block><Button type="submit" tone={suspended ? 'secondary' : 'danger'} disabled={action.busy}>{suspended ? 'Restore membership' : 'Suspend membership'}</Button></Block>
      </Form>
      <Feedback {...action} />
    </Block>
  </Disclosure>;
}

function CuratorInvites({ invites, zone }: { invites: CuratorOverview['invites']; zone: string }) {
  const [link, setLink] = useState<string | null>(null);
  return <>
    {link && <Field label="New link · copy before leaving" hint="Share it only with the original sponsor or intended recipient.">
      <Input value={link} readOnly selectOnFocus />
    </Field>}
    {invites.length ? invites.map(invite => <InviteRow key={invite.id} invite={invite} zone={zone}
      onIssue={result => { if (result) setLink(result.link); }} onRevoke={() => setLink(null)} />)
      : <Copy className="muted">No invitations have been issued.</Copy>}
  </>;
}

function ApplicationDetail({ item, zone }: { item: ApplicationItem; zone: string }) {
  const { application, membership, profile, evidence, history } = item;
  const name = profile?.displayName || 'Applicant';
  return <Block className="narrow">
    <PageHeading eyebrow="Private review" title={name} back="/curator" />
    <Panel>
      <Block className="profile-intro"><Avatar name={name} large /><Block>
        <Chip>{titleCase(membership.status)}</Chip><Copy className="muted">Submitted {dateTime(application.submittedAt, zone)}</Copy>
      </Block></Block>
      {profile?.bio && <Copy>{profile.bio}</Copy>}
      <Copy as="h3">Effort statement</Copy><Copy className="preserve">{application.effortStatement}</Copy>
      <Block className="tags">{application.sourceLinks.map(url => <SourceLink key={url} url={url} />)}</Block>
      {evidence.map(excerpt => <Block className="list-row" key={excerpt.id}><Copy as="h3">{titleCase(excerpt.kind)}</Copy><Copy as="blockquote">{excerpt.text}</Copy>
        <SourceLink url={excerpt.sourceUrl}>Source reference</SourceLink></Block>)}
    </Panel>
    {!['admitted', 'withdrawn', 'suspended'].includes(membership.status) && <Review membership={membership} privateNote={application.privateReviewNote} />}
    <Panel title="Review history">
      {history.length ? <Block as="ul" className="plain-list">{history.map((event, index) => <Block as="li" className="list-row spread" key={`${event.createdAt}:${index}`}>
        <Copy as="span">{titleCase(event.action.replace(/^membership[._]/, ''))}</Copy><Copy as="time" dateTime={event.createdAt}>{dateTime(event.createdAt, zone)}</Copy></Block>)}</Block>
        : <Copy className="muted">No review actions yet.</Copy>}
    </Panel>
  </Block>;
}

function Review({ membership, privateNote }: { membership: Membership; privateNote: string | null }) {
  const action = useAction();
  return <Panel title="Review decision">
    <Form className="form" onSubmit={form => {
      void action.mutate(`/curator/memberships/${membership.userId}/review`, 'POST', {
        expectedVersion: membership.version, path: 'application', action: stringValue(form, 'action'),
        publicReason: stringValue(form, 'publicReason'), privateNote: stringValue(form, 'privateNote') || null,
      }, 'Decision saved.');
    }}>
      <Field label="Action"><Select name="action" defaultValue={membership.status === 'under_review' ? 'admit' : 'start-review'}>
        <Option value="start-review">Start review</Option><Option value="admit">Admit</Option>
        <Option value="waitlist">Return to waitlist</Option><Option value="reject">Decline application</Option>
      </Select></Field>
      <Field label="Reason visible to the applicant"><Input name="publicReason" required maxLength={1000} rows={3} defaultValue={membership.publicReason ?? ''} /></Field>
      <Field label="Private review note (optional)"><Input name="privateNote" maxLength={2000} rows={3} defaultValue={privateNote ?? ''} /></Field>
      <Button type="submit" disabled={action.busy}>Save decision</Button>
      <Feedback {...action} />
    </Form>
  </Panel>;
}

function CreateRound({ circle, zone }: { circle: CuratorOverview['circle']; zone: string }) {
  const { navigate } = useRuntime();
  const action = useAction();
  const [validation, setValidation] = useState('');
  return <Form className="form" onSubmit={form => {
    setValidation('');
    try {
      const startsAt = dateInputToInstant(stringValue(form, 'startsAt'), zone);
      const endsAt = dateInputToInstant(stringValue(form, 'endsAt'), zone);
      const optInCutoff = dateInputToInstant(stringValue(form, 'optInCutoff'), zone);
      if (optInCutoff > startsAt || startsAt >= endsAt) throw new Error('The cutoff must be at or before the start, and the end must be later than the start.');
      const body = {
        circleId: circle.id, startsAt, endsAt, optInCutoff, cadenceDays: Number(form.get('cadence')),
        minLeadMinutes: Number(form.get('minLead')), responseWindowMinutes: Number(form.get('response')),
        planningWindowMinutes: Number(form.get('planning')),
      };
      if (body.responseWindowMinutes >= body.planningWindowMinutes) throw new Error('The planning window must be longer than the response window.');
      void action.mutate<{ id: string }>('/curator/rounds', 'POST', body, 'Round created.')
        .then(result => { if (result?.id) navigate(`/curator/rounds/${result.id}`); });
    } catch (error) { setValidation(errorMessage(error)); }
  }}>
    <Copy className="muted">Create an open round. Dates are entered in {zone}.</Copy>
    <Field label="Opt-in cutoff"><Input name="optInCutoff" type="datetime-local" required /></Field>
    <Field label="Meeting window starts"><Input name="startsAt" type="datetime-local" required /></Field>
    <Field label="Meeting window ends"><Input name="endsAt" type="datetime-local" required /></Field>
    <Field label="Cadence"><Select name="cadence" defaultValue={circle.cadenceDays}><Option value={7}>Weekly</Option><Option value={14}>Every two weeks</Option></Select></Field>
    <Disclosure className="disclosure" title="Lead and deadline settings"><Block className="form">
      <Field label="Minimum lead, in minutes"><Input name="minLead" type="number" min={16} max={1440} defaultValue={30} required /></Field>
      <Field label="Response window, in minutes"><Input name="response" type="number" min={1} max={10080} defaultValue={720} required /></Field>
      <Field label="Planning window, in minutes"><Input name="planning" type="number" min={2} max={10080} defaultValue={1440} required /></Field>
    </Block></Disclosure>
    <Button type="submit" disabled={action.busy}><CalendarDays size={16} aria-hidden /> Create round</Button>
    <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
  </Form>;
}

function CuratorRound({ roundId, zone }: { roundId: string; zone: string }) {
  const path = `/curator/rounds/${roundId}`;
  const read = useRead<CuratorRoundDetail>(path);
  const { request } = useRuntime();
  const action = useAction();
  const [preview, setPreview] = useState<RoundPreview>();
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <PanelsPending />;
  const { round, snapshotHash, entries, matches, runs } = read.data;
  const defaultInitial = (round.status === 'open' || round.status === 'locked') && !runs.some(run => run.kind === 'initial');
  const anyRoundAction = round.status !== 'closed';
  const name = (id: string) => entries.find(entry => entry.userId === id)?.displayName || id;
  function run(kind: RunKind) {
    void action.mutate(`${path}/run`, 'POST', { kind }, `${titleCase(kind)} pass completed.`).then(result => { if (result) setPreview(undefined); });
  }
  return <>
    <PageHeading eyebrow="Round operations" title="Manage this round." description={`Opt-in cutoff ${dateTime(round.optInCutoff, zone)}`} back="/curator" />
    <Panel title="Matching and operations" className="feature-panel">
      <Block className="spread"><Chip>{titleCase(round.status)}</Chip><Copy>{entries.length} round {entries.length === 1 ? 'entry' : 'entries'}</Copy></Block>
      <Copy className="muted">Meeting window {dateTime(round.startsAt, zone)} to {dateTime(round.endsAt, zone)}.</Copy>
      {anyRoundAction && <Block className="actions">
        <Button disabled={action.busy} onClick={() => void action.run(async () => {
          setPreview(await request<RoundPreview>(`${path}/preview`, 'POST', {}));
        }, 'Preview loaded. No matches were allocated.')}>Preview matching</Button>
        {defaultInitial && <Button tone="secondary" disabled={action.busy} onClick={() => run('initial')}>Run initial matching</Button>}
        {round.status === 'matched' && <Button tone="secondary" disabled={action.busy} onClick={() => run('rematch')}>Run rematch</Button>}
      </Block>}
      {round.status === 'matched' && <Disclosure className="disclosure" title="Expire overdue offers and plans">
        <Copy>This releases pairs with overdue offers or unconfirmed plans. Scheduled meetings stay active.</Copy>
        <Button tone="danger" disabled={action.busy} onClick={() => run('expire')}>Expire overdue offers and plans</Button>
      </Disclosure>}
      {anyRoundAction && <Disclosure className="disclosure" title="Close round">
        <Copy>Closing ends participation and applies unmatched priority once. Resolve any outstanding matches first.</Copy>
        <Button tone="danger" disabled={action.busy} onClick={() => run('close')}>Confirm round closure</Button>
      </Disclosure>}
      <Feedback {...action} />
    </Panel>
    {preview && <Panel title="Matching preview"
      description={`${preview.eligibleCount} eligible creators · evaluated ${dateTime(preview.evaluationAt, zone)}`}>
      <Copy className="muted">This preview does not allocate matches.</Copy>
      {preview.pairs.map(pair => <Block className="list-row" key={`${pair.a}:${pair.b}`}>
        <Copy as="h3">{name(pair.a)} and {name(pair.b)}</Copy><Copy>{pair.context.label} · {dateTime(pair.slot.startAt, zone)}</Copy>
      </Block>)}
      {preview.unmatched.map(person => <Block className="list-row" key={person.userId}><Copy as="h3">{name(person.userId)}</Copy>
        <Copy>{waitlistReasons[person.reason] ?? titleCase(person.reason)}</Copy>
        {person.exclusions?.length > 0 && <Block className="tags">{person.exclusions.map(exclusion => <Chip key={exclusion}>{titleCase(exclusion)}</Chip>)}</Block>}
      </Block>)}
      {!preview.pairs.length && !preview.unmatched.length && <Copy className="muted">No eligible participants in this preview.</Copy>}
    </Panel>}
    <Panel title="Round entries">
      {entries.length ? entries.map(row => <Block className="list-row" key={row.userId}>
        <Block className="spread"><Copy as="strong">{name(row.userId)}</Copy><Chip>{titleCase(row.entry.optState)} · {titleCase(row.entry.poolState)}</Chip></Block>
        {row.entry.waitlistReason && <Copy>{waitlistReasons[row.entry.waitlistReason]}</Copy>}
      </Block>) : <Copy className="muted">No one has opted in.</Copy>}
    </Panel>
    <Panel title="Introductions and unresolved meetings">
      {matches.length ? matches.map(match => <Block className="list-row spread" key={match.id}>
        <Link to={`/curator/matches/${match.id}`}>{name(match.a)} and {name(match.b)}</Link><Chip>{matchLabels[match.status]}</Chip>
      </Block>) : <Copy className="muted">No introductions have been allocated.</Copy>}
    </Panel>
    <Panel title="Frozen snapshot and run receipts">
      <Copy className="muted">Algorithm {round.algorithmVersion}</Copy>
      {snapshotHash && <Copy className="preserve"><Copy as="code">{snapshotHash}</Copy></Copy>}
      {runs.length ? runs.map(run => <Disclosure className="disclosure" key={run.id} title={<>{titleCase(run.kind)} · {dateTime(run.createdAt, zone)}</>}>
        <Block className="form"><Copy>Receipt <Copy as="code">{run.id}</Copy></Copy>
          <Copy>Input hash <Copy as="code">{run.inputHash}</Copy></Copy><Copy>{run.matchIds?.length ?? 0} allocated matches</Copy>
          {run.unmatched?.map(person => <Copy key={person.userId}>{name(person.userId)} · {waitlistReasons[person.reason]}</Copy>)}
        </Block>
      </Disclosure>) : <Copy className="muted">No run receipts yet.</Copy>}
    </Panel>
  </>;
}

function CuratorMatch({ matchId, zone }: { matchId: string; zone: string }) {
  const read = useRead<MatchDetail>(`/curator/matches/${matchId}`);
  const action = useAction();
  const now = useClock();
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <PanelsPending panels={1} lead={false} />;
  const match = read.data;
  const eligible = ['scheduled', 'completion_pending', 'completion_disputed'].includes(match.status) && match.proposal &&
    now >= Date.parse(match.proposal.endAt) + 48 * 60 * 60000;
  return <Block className="narrow">
    <PageHeading eyebrow="Audited match troubleshooting" title="Introduction detail." back={`/curator/rounds/${match.roundId}`} />
    <Panel title={matchLabels[match.status]}>
      {match.participants.map(person => <Block className="list-row spread" key={person.userId}>
        <Copy as="strong">{person.card?.displayName || 'Creator details unavailable'}</Copy><Chip>{titleCase(person.response)}</Chip>
      </Block>)}
      {match.planNotice && <Copy>{match.planNotice}</Copy>}
      {match.proposal && <Copy>Plan v{match.proposal.version} · {match.proposal.venueSnapshot.name} · {dateTime(match.proposal.startAt, zone)}</Copy>}
      {eligible && <Disclosure className="disclosure" title="Close as unconfirmed">
        <Copy>This closes the meeting without attendance credit.</Copy>
        <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate(`/curator/matches/${matchId}/close-unconfirmed`, 'POST',
          { expectedVersion: match.version }, 'Meeting closed as unconfirmed.')}>Confirm unconfirmed closure</Button>
      </Disclosure>}
      {['scheduled', 'completion_pending', 'completion_disputed'].includes(match.status) && !eligible &&
        <Copy className="muted">Unresolved meetings can be closed 48 hours after the planned end.</Copy>}
      <Feedback {...action} />
    </Panel>
  </Block>;
}

function VenuePage({ data, zone }: { data: CuratorOverview; zone: string }) {
  return <Block className="narrow">
    <PageHeading eyebrow="Curator console" title="Toronto cafés." description="Use a real address, direct source and the date your team checked the café." back="/curator" />
    <Panel title="Add a café"><VenueForm circleId={data.circle.id} zone={zone} /></Panel>
    <Panel title="Venue list">
      {data.venues.length ? data.venues.map(venue => <Disclosure key={venue.id} className="disclosure" title={<>{venue.name} · {venue.active ? 'Active' : 'Inactive'}</>}>
        <Copy>{venue.address} · {venue.city}</Copy><SourceLink url={venue.sourceUrl}>Café source</SourceLink>
        <Copy className="muted">Last checked {dateOnly(venue.checkedAt, zone)}.</Copy>
        <VenueForm key={venue.version} circleId={data.circle.id} zone={zone} venue={venue as Venue} />
      </Disclosure>) : <Copy className="muted">No cafés have been checked for the circle yet.</Copy>}
    </Panel>
  </Block>;
}

function VenueForm({ circleId, zone, venue }: { circleId: string; zone: string; venue?: Venue }) {
  const action = useAction();
  const [validation, setValidation] = useState('');
  const [today] = useState(() => new Date().toISOString());
  return <Form className="form" onSubmit={(form, _submitter, reset) => {
    setValidation('');
    const day = stringValue(form, 'checkedAt');
    try {
      const checkedAt = venue && day === localDateInput(venue.checkedAt, zone).slice(0, 10)
        ? venue.checkedAt : dateInputToInstant(`${day}T00:00`, zone);
      const body = {
        name: stringValue(form, 'name'), address: stringValue(form, 'address'), city: 'Toronto',
        sourceUrl: stringValue(form, 'sourceUrl'), checkedAt, active: form.has('active'),
      };
      void action.mutate(venue ? `/curator/venues/${venue.id}` : '/curator/venues', venue ? 'PUT' : 'POST',
        venue ? { ...body, expectedVersion: venue.version } : { ...body, circleId }, venue ? 'Café updated.' : 'Café added.')
        .then(result => { if (result && !venue) reset(); });
    } catch (error) { setValidation(errorMessage(error)); }
  }}>
    <Field label="Café name"><Input name="name" maxLength={100} required defaultValue={venue?.name} /></Field>
    <Field label="Toronto address"><Input name="address" maxLength={240} required defaultValue={venue?.address} /></Field>
    <Field label="Source link"><Input name="sourceUrl" type="url" maxLength={2048} required defaultValue={venue?.sourceUrl} /></Field>
    <Field label="Date checked" hint={zone}><Input name="checkedAt" type="date" required
      max={localDateInput(today, zone).slice(0, 10)}
      defaultValue={venue ? localDateInput(venue.checkedAt, zone).slice(0, 10) : ''} /></Field>
    <Toggle name="active" defaultChecked={venue?.active ?? true}>Available for new plans</Toggle>
    {venue && <Toggle name="confirmed" required>I understand material changes can reset approvals or cancel affected plans.</Toggle>}
    <Button type="submit" disabled={action.busy}>{venue ? 'Save café changes' : 'Add café'}</Button>
    <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
  </Form>;
}

function Reports({ data, zone }: { data: CuratorOverview; zone: string }) {
  const name = (id: string | null) => data.members.find(member => member.membership.userId === id)?.displayName ?? id ?? 'No member specified';
  return <Block className="narrow">
    <PageHeading eyebrow="Curator console" title="Private reports." description="Review reports, current block records, and resolution notes." back="/curator" />
    {data.reports.length ? data.reports.map(report => <ReportItem key={report.id} report={report} name={name} zone={zone} />)
      : <Empty title="No reports to review" icon={ShieldCheck} />}
    {data.blocks.length > 0 && <Panel title="Recorded blocks">{data.blocks.map(block => <Block className="list-row" key={`${block.blockerId}:${block.blockedId}`}>
      <Copy>{name(block.blockerId)} blocked {name(block.blockedId)}</Copy><Copy className="muted">{dateTime(block.createdAt, zone)}</Copy>
    </Block>)}</Panel>}
    <Panel title="Membership moderation" description="Suspension is a separate scoped action."><LinkButton to="/curator" secondary>Open membership oversight</LinkButton></Panel>
  </Block>;
}

function ReportItem({ report, name, zone }: { report: CuratorOverview['reports'][number]; name: (id: string | null) => string; zone: string }) {
  const action = useAction();
  return <Panel title={titleCase(report.category)}>
    <Block className="spread"><Chip>{titleCase(report.status)}</Chip><Copy as="time" dateTime={report.createdAt}>{dateTime(report.createdAt, zone)}</Copy></Block>
    <Block as="dl" className="plan-facts"><Block><Copy as="dt">Reported by</Copy><Block as="dd">{name(report.reporterId)}</Block></Block>
      <Block><Copy as="dt">Subject</Copy><Block as="dd">{name(report.subjectId)}{report.block ? ' · Block recorded' : ''}</Block></Block></Block>
    <Copy className="preserve">{report.note}</Copy>
    {report.matchId && <Link to={`/curator/matches/${report.matchId}`}>Open audited match detail</Link>}
    {report.status === 'resolved' ? <Copy className="muted">Resolution · {report.resolutionNote}</Copy> :
      <Form className="form" onSubmit={data => {
        void action.mutate(`/curator/reports/${report.id}/resolve`, 'POST', {
          expectedStatus: report.status, resolution: stringValue(data, 'resolution'),
        }, 'Report resolved.');
      }}>
        <Field label="Private resolution note"><Input name="resolution" required maxLength={2000} rows={3} /></Field>
        <Block><Button type="submit" disabled={action.busy}>Resolve report</Button></Block>
        <Feedback {...action} />
      </Form>}
  </Panel>;
}

