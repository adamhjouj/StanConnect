import { ArrowRight, CalendarDays, Coffee, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { CuratorOverview, Me, Membership } from '../../web/lib/contracts/member';
import type { CuratorRoundDetail, MatchDetail, RoundPreview, RunKind, Venue } from '../../web/lib/contracts/round';
import { Avatar, Button, Chip, Empty, Feedback, Field, Link, LinkButton, Loading, NotFound, PageHeading, Panel, ReadError, SourceLink, Toggle, stringValue } from './Kit';
import { InviteRow } from './Member';
import { matchLabels, waitlistReasons } from './Rounds';
import { dateInputToInstant, dateOnly, dateTime, errorMessage, localDateInput, titleCase, useAction, useClock, useRead, useRuntime } from './runtime';

type OverviewMember = CuratorOverview['members'][number];
type ApplicationItem = CuratorOverview['applications'][number];
const uuid = /^[0-9a-f-]{36}$/i;

export function CuratorPage({ route, me }: { route: string; me: Me }) {
  const [, area, id, extra] = route.split('/').filter(Boolean);
  const detail = area === 'applications' && id && !extra && uuid.test(id);
  const read = useRead<CuratorOverview>(detail ? `/curator/overview?applicationId=${id}` : '/curator/overview');
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <Loading />;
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
    <div className="grid four">
      {[
        ['Admitted', data.counts.admitted], ['Waitlisted', data.counts.waitlisted],
        ['Under review', data.counts.underReview], ['Open reports', data.counts.openReports],
      ].map(([label, count]) => <div className="metric panel" key={label}><strong>{count}</strong><p>{label}</p></div>)}
    </div>
    <div className="grid two">
      <Panel title="Application queue" description="Personal invitation redemptions are admitted through the invitation flow.">
        {queue.length ? queue.map(item => <div className="list-row spread" key={item.application.id}>
          <Link to={`/curator/applications/${item.application.id}`}>{item.profile?.displayName || 'Applicant'}</Link>
          <Chip>{titleCase(item.membership.status)}</Chip>
        </div>) : <p className="muted">No applications are waiting for review.</p>}
        {data.applications.length > queue.length && <details className="disclosure"><summary>Past applications</summary>
          {data.applications.filter(item => !queue.includes(item)).map(item => <div className="list-row spread" key={item.application.id}>
            <Link to={`/curator/applications/${item.application.id}`}>{item.profile?.displayName || 'Applicant'}</Link>
            <Chip>{titleCase(item.membership.status)}</Chip>
          </div>)}
        </details>}
      </Panel>
      <Panel title="Round operations">
        {data.currentRound ? <><p>Current opt-in cutoff {dateTime(data.currentRound.optInCutoff, zone)}.</p>
          <LinkButton to={`/curator/rounds/${data.currentRound.id}`}>Manage current round <ArrowRight size={17} aria-hidden /></LinkButton></> :
          <CreateRound circle={data.circle} zone={zone} />}
        {data.rounds.filter(round => round.id !== data.currentRound?.id).length > 0 && <details className="disclosure">
          <summary>Previous rounds</summary>
          {data.rounds.filter(round => round.id !== data.currentRound?.id).map(round =>
            <div className="list-row spread" key={round.id}><Link to={`/curator/rounds/${round.id}`}>{dateTime(round.startsAt, zone)}</Link>
              <Chip>{titleCase(round.status)}</Chip></div>)}
        </details>}
      </Panel>
    </div>
    <div className="grid two">
      <Panel title="Toronto cafés" description={`${data.venues.filter(venue => venue.active).length} active café records`}>
        <LinkButton to="/curator/venues"><Coffee size={17} aria-hidden /> Manage cafés</LinkButton>
      </Panel>
      <Panel title="Private reports" description="Safety, corrections and deletion requests.">
        <LinkButton to="/curator/reports"><ShieldCheck size={17} aria-hidden /> Review reports</LinkButton>
      </Panel>
    </div>
    <Panel title="Founding admission" description="Review the work of a verified creator who has completed their profile before admitting them.">
      <FoundingAdmission members={data.members} />
    </Panel>
    <Panel title="Membership oversight">
      {data.members.length ? data.members.map(member => <MembershipControl key={member.membership.userId} member={member} />)
        : <p className="muted">No membership records yet.</p>}
    </Panel>
    <Panel title="Invitation oversight" description="Recipient details are private to the sponsor and scoped curators.">
      <CuratorInvites invites={data.invites} zone={zone} />
    </Panel>
  </>;
}

function FoundingAdmission({ members }: { members: OverviewMember[] }) {
  const action = useAction();
  return <details className="disclosure">
    <summary>Review a founding creator</summary>
    <form className="form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const id = stringValue(data, 'userId');
      if (!uuid.test(id)) { void action.run(async () => { throw new Error('Enter the verified creator’s complete user UUID.'); }); return; }
      const membership = members.find(member => member.membership.userId === id)?.membership;
      void action.mutate(`/curator/memberships/${id}/review`, 'POST', {
        expectedVersion: membership?.version ?? 0, path: 'founding', action: 'admit', publicReason: stringValue(data, 'publicReason'),
        privateNote: stringValue(data, 'privateNote') || null,
      }, 'Founding membership admitted.');
    }}>
      <Field label="Verified creator’s user ID"><input name="userId" required placeholder="User UUID" maxLength={36} /></Field>
      <Field label="Reason visible to the creator"><textarea name="publicReason" required rows={3} maxLength={1000} /></Field>
      <Field label="Private review note (optional)"><textarea name="privateNote" rows={2} maxLength={2000} /></Field>
      <div><Button type="submit" disabled={action.busy}>Admit founding creator</Button></div>
      <Feedback {...action} />
    </form>
  </details>;
}

function MembershipControl({ member }: { member: OverviewMember }) {
  const { membership } = member;
  const action = useAction();
  const path = `/curator/memberships/${membership.userId}`;
  const suspended = membership.status === 'suspended';
  return <details className="disclosure">
    <summary>{member.displayName || 'Creator'} · {titleCase(membership.status)}</summary>
    <div className="form">
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void action.mutate(`${path}/allowance`, 'PUT', { expectedVersion: membership.version, allowance: Number(data.get('allowance')) }, 'Invitation allowance updated.');
      }}>
        <Field label="Invitation allowance"><input key={membership.version} name="allowance" type="number" min={0} max={2147483647}
          step={1} defaultValue={membership.inviteAllowance} required /></Field>
        <div><Button type="submit" tone="secondary" disabled={action.busy}>Update allowance</Button></div>
      </form>
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const body = { expectedVersion: membership.version, reason: stringValue(data, 'reason') };
        if (!data.has('confirmed')) return;
        void action.mutate(`${path}/status`, 'POST', suspended ? { ...body, action: 'restore', status: stringValue(data, 'status') }
          : { ...body, action: 'suspend' }, suspended ? 'Membership restored.' : 'Membership suspended.');
      }}>
        <Field label={suspended ? 'Restoration reason' : 'Suspension reason'}><textarea name="reason" required rows={2} maxLength={1000} /></Field>
        {suspended && <Field label="Restore membership as"><select name="status"><option value="admitted">Admitted</option>
          <option value="waitlisted">Waitlisted</option></select></Field>}
        <Toggle name="confirmed" required>{suspended ? 'I reviewed the suspension and am restoring this person’s access.'
          : 'I understand this will cancel active matches and revoke unused sponsorship invitations.'}</Toggle>
        <div><Button type="submit" tone={suspended ? 'secondary' : 'danger'} disabled={action.busy}>{suspended ? 'Restore membership' : 'Suspend membership'}</Button></div>
      </form>
      <Feedback {...action} />
    </div>
  </details>;
}

function CuratorInvites({ invites, zone }: { invites: CuratorOverview['invites']; zone: string }) {
  const [link, setLink] = useState<string | null>(null);
  return <>
    {link && <Field label="New link · copy before leaving" hint="Share it only with the original sponsor or intended recipient.">
      <input value={link} readOnly onFocus={event => event.currentTarget.select()} />
    </Field>}
    {invites.length ? invites.map(invite => <InviteRow key={invite.id} invite={invite} zone={zone}
      onIssue={result => { if (result) setLink(result.link); }} onRevoke={() => setLink(null)} />)
      : <p className="muted">No invitations have been issued.</p>}
  </>;
}

function ApplicationDetail({ item, zone }: { item: ApplicationItem; zone: string }) {
  const { application, membership, profile, evidence, history } = item;
  const name = profile?.displayName || 'Applicant';
  return <div className="narrow">
    <PageHeading eyebrow="Private review" title={name} back="/curator" />
    <Panel>
      <div className="profile-intro"><Avatar name={name} large /><div>
        <Chip>{titleCase(membership.status)}</Chip><p className="muted">Submitted {dateTime(application.submittedAt, zone)}</p>
      </div></div>
      {profile?.bio && <p>{profile.bio}</p>}
      <h3>Effort statement</h3><p className="preserve">{application.effortStatement}</p>
      <div className="tags">{application.sourceLinks.map(url => <SourceLink key={url} url={url} />)}</div>
      {evidence.map(excerpt => <div className="list-row" key={excerpt.id}><h3>{titleCase(excerpt.kind)}</h3><blockquote>{excerpt.text}</blockquote>
        <SourceLink url={excerpt.sourceUrl}>Source reference</SourceLink></div>)}
    </Panel>
    {!['admitted', 'withdrawn', 'suspended'].includes(membership.status) && <Review membership={membership} privateNote={application.privateReviewNote} />}
    <Panel title="Review history">
      {history.length ? <ul className="plain-list">{history.map((event, index) => <li className="list-row spread" key={`${event.createdAt}:${index}`}>
        <span>{titleCase(event.action.replace(/^membership[._]/, ''))}</span><time dateTime={event.createdAt}>{dateTime(event.createdAt, zone)}</time></li>)}</ul>
        : <p className="muted">No review actions yet.</p>}
    </Panel>
  </div>;
}

function Review({ membership, privateNote }: { membership: Membership; privateNote: string | null }) {
  const action = useAction();
  return <Panel title="Review decision">
    <form className="form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void action.mutate(`/curator/memberships/${membership.userId}/review`, 'POST', {
        expectedVersion: membership.version, path: 'application', action: stringValue(form, 'action'),
        publicReason: stringValue(form, 'publicReason'), privateNote: stringValue(form, 'privateNote') || null,
      }, 'Decision saved.');
    }}>
      <Field label="Action"><select name="action" defaultValue={membership.status === 'under_review' ? 'admit' : 'start-review'}>
        <option value="start-review">Start review</option><option value="admit">Admit</option>
        <option value="waitlist">Return to waitlist</option><option value="reject">Decline application</option>
      </select></Field>
      <Field label="Reason visible to the applicant"><textarea name="publicReason" required maxLength={1000} rows={3} defaultValue={membership.publicReason ?? ''} /></Field>
      <Field label="Private review note (optional)"><textarea name="privateNote" maxLength={2000} rows={3} defaultValue={privateNote ?? ''} /></Field>
      <Button type="submit" disabled={action.busy}>Save decision</Button>
      <Feedback {...action} />
    </form>
  </Panel>;
}

function CreateRound({ circle, zone }: { circle: CuratorOverview['circle']; zone: string }) {
  const { navigate } = useRuntime();
  const action = useAction();
  const [validation, setValidation] = useState('');
  return <form className="form" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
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
    <p className="muted">Create an open round. Dates are entered in {zone}.</p>
    <Field label="Opt-in cutoff"><input name="optInCutoff" type="datetime-local" required /></Field>
    <Field label="Meeting window starts"><input name="startsAt" type="datetime-local" required /></Field>
    <Field label="Meeting window ends"><input name="endsAt" type="datetime-local" required /></Field>
    <Field label="Cadence"><select name="cadence" defaultValue={circle.cadenceDays}><option value={7}>Weekly</option><option value={14}>Every two weeks</option></select></Field>
    <details className="disclosure"><summary>Lead and deadline settings</summary><div className="form">
      <Field label="Minimum lead, in minutes"><input name="minLead" type="number" min={16} max={1440} defaultValue={30} required /></Field>
      <Field label="Response window, in minutes"><input name="response" type="number" min={1} max={10080} defaultValue={720} required /></Field>
      <Field label="Planning window, in minutes"><input name="planning" type="number" min={2} max={10080} defaultValue={1440} required /></Field>
    </div></details>
    <Button type="submit" disabled={action.busy}><CalendarDays size={16} aria-hidden /> Create round</Button>
    <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
  </form>;
}

function CuratorRound({ roundId, zone }: { roundId: string; zone: string }) {
  const path = `/curator/rounds/${roundId}`;
  const read = useRead<CuratorRoundDetail>(path);
  const { request } = useRuntime();
  const action = useAction();
  const [preview, setPreview] = useState<RoundPreview>();
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <Loading />;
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
      <div className="spread"><Chip>{titleCase(round.status)}</Chip><p>{entries.length} round {entries.length === 1 ? 'entry' : 'entries'}</p></div>
      <p className="muted">Meeting window {dateTime(round.startsAt, zone)} to {dateTime(round.endsAt, zone)}.</p>
      {anyRoundAction && <div className="actions">
        <Button disabled={action.busy} onClick={() => void action.run(async () => {
          setPreview(await request<RoundPreview>(`${path}/preview`, 'POST', {}));
        }, 'Preview loaded. No matches were allocated.')}>Preview matching</Button>
        {defaultInitial && <Button tone="secondary" disabled={action.busy} onClick={() => run('initial')}>Run initial matching</Button>}
        {round.status === 'matched' && <Button tone="secondary" disabled={action.busy} onClick={() => run('rematch')}>Run rematch</Button>}
      </div>}
      {round.status === 'matched' && <details className="disclosure"><summary>Expire overdue offers and plans</summary>
        <p>This releases pairs with overdue offers or unconfirmed plans. Scheduled meetings stay active.</p>
        <Button tone="danger" disabled={action.busy} onClick={() => run('expire')}>Expire overdue offers and plans</Button>
      </details>}
      {anyRoundAction && <details className="disclosure"><summary>Close round</summary>
        <p>Closing ends participation and applies unmatched priority once. Resolve any outstanding matches first.</p>
        <Button tone="danger" disabled={action.busy} onClick={() => run('close')}>Confirm round closure</Button>
      </details>}
      <Feedback {...action} />
    </Panel>
    {preview && <Panel title="Matching preview"
      description={`${preview.eligibleCount} eligible creators · evaluated ${dateTime(preview.evaluationAt, zone)}`}>
      <p className="muted">This preview does not allocate matches.</p>
      {preview.pairs.map(pair => <div className="list-row" key={`${pair.a}:${pair.b}`}>
        <h3>{name(pair.a)} and {name(pair.b)}</h3><p>{pair.context.label} · {dateTime(pair.slot.startAt, zone)}</p>
      </div>)}
      {preview.unmatched.map(person => <div className="list-row" key={person.userId}><h3>{name(person.userId)}</h3>
        <p>{waitlistReasons[person.reason] ?? titleCase(person.reason)}</p>
        {person.exclusions?.length > 0 && <div className="tags">{person.exclusions.map(exclusion => <Chip key={exclusion}>{titleCase(exclusion)}</Chip>)}</div>}
      </div>)}
      {!preview.pairs.length && !preview.unmatched.length && <p className="muted">No eligible participants in this preview.</p>}
    </Panel>}
    <Panel title="Round entries">
      {entries.length ? entries.map(row => <div className="list-row" key={row.userId}>
        <div className="spread"><strong>{name(row.userId)}</strong><Chip>{titleCase(row.entry.optState)} · {titleCase(row.entry.poolState)}</Chip></div>
        {row.entry.waitlistReason && <p>{waitlistReasons[row.entry.waitlistReason]}</p>}
      </div>) : <p className="muted">No one has opted in.</p>}
    </Panel>
    <Panel title="Introductions and unresolved meetings">
      {matches.length ? matches.map(match => <div className="list-row spread" key={match.id}>
        <Link to={`/curator/matches/${match.id}`}>{name(match.a)} and {name(match.b)}</Link><Chip>{matchLabels[match.status]}</Chip>
      </div>) : <p className="muted">No introductions have been allocated.</p>}
    </Panel>
    <Panel title="Frozen snapshot and run receipts">
      <p className="muted">Algorithm {round.algorithmVersion}</p>
      {snapshotHash && <p className="preserve"><code>{snapshotHash}</code></p>}
      {runs.length ? runs.map(run => <details className="disclosure" key={run.id}><summary>{titleCase(run.kind)} · {dateTime(run.createdAt, zone)}</summary>
        <div className="form"><p>Receipt <code>{run.id}</code></p>
          <p>Input hash <code>{run.inputHash}</code></p><p>{run.matchIds?.length ?? 0} allocated matches</p>
          {run.unmatched?.map(person => <p key={person.userId}>{name(person.userId)} · {waitlistReasons[person.reason]}</p>)}
        </div>
      </details>) : <p className="muted">No run receipts yet.</p>}
    </Panel>
  </>;
}

function CuratorMatch({ matchId, zone }: { matchId: string; zone: string }) {
  const read = useRead<MatchDetail>(`/curator/matches/${matchId}`);
  const action = useAction();
  const now = useClock();
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!read.data) return <Loading />;
  const match = read.data;
  const eligible = ['scheduled', 'completion_pending', 'completion_disputed'].includes(match.status) && match.proposal &&
    now >= Date.parse(match.proposal.endAt) + 48 * 60 * 60000;
  return <div className="narrow">
    <PageHeading eyebrow="Audited match troubleshooting" title="Introduction detail." back={`/curator/rounds/${match.roundId}`} />
    <Panel title={matchLabels[match.status]}>
      {match.participants.map(person => <div className="list-row spread" key={person.userId}>
        <strong>{person.card?.displayName || 'Creator details unavailable'}</strong><Chip>{titleCase(person.response)}</Chip>
      </div>)}
      {match.planNotice && <p>{match.planNotice}</p>}
      {match.proposal && <p>Plan v{match.proposal.version} · {match.proposal.venueSnapshot.name} · {dateTime(match.proposal.startAt, zone)}</p>}
      {eligible && <details className="disclosure"><summary>Close as unconfirmed</summary>
        <p>This closes the meeting without attendance credit.</p>
        <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate(`/curator/matches/${matchId}/close-unconfirmed`, 'POST',
          { expectedVersion: match.version }, 'Meeting closed as unconfirmed.')}>Confirm unconfirmed closure</Button>
      </details>}
      {['scheduled', 'completion_pending', 'completion_disputed'].includes(match.status) && !eligible &&
        <p className="muted">Unresolved meetings can be closed 48 hours after the planned end.</p>}
      <Feedback {...action} />
    </Panel>
  </div>;
}

function VenuePage({ data, zone }: { data: CuratorOverview; zone: string }) {
  return <div className="narrow">
    <PageHeading eyebrow="Curator console" title="Toronto cafés." description="Use a real address, direct source and the date your team checked the café." back="/curator" />
    <Panel title="Add a café"><VenueForm circleId={data.circle.id} zone={zone} /></Panel>
    <Panel title="Venue list">
      {data.venues.length ? data.venues.map(venue => <details key={venue.id} className="disclosure">
        <summary>{venue.name} · {venue.active ? 'Active' : 'Inactive'}</summary>
        <p>{venue.address} · {venue.city}</p><SourceLink url={venue.sourceUrl}>Café source</SourceLink>
        <p className="muted">Last checked {dateOnly(venue.checkedAt, zone)}.</p>
        <VenueForm key={venue.version} circleId={data.circle.id} zone={zone} venue={venue as Venue} />
      </details>) : <p className="muted">No cafés have been checked for the circle yet.</p>}
    </Panel>
  </div>;
}

function VenueForm({ circleId, zone, venue }: { circleId: string; zone: string; venue?: Venue }) {
  const action = useAction();
  const [validation, setValidation] = useState('');
  const [today] = useState(() => new Date().toISOString());
  return <form className="form" onSubmit={event => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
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
        .then(result => { if (result && !venue) element.reset(); });
    } catch (error) { setValidation(errorMessage(error)); }
  }}>
    <Field label="Café name"><input name="name" maxLength={100} required defaultValue={venue?.name} /></Field>
    <Field label="Toronto address"><input name="address" maxLength={240} required defaultValue={venue?.address} /></Field>
    <Field label="Source link"><input name="sourceUrl" type="url" maxLength={2048} required defaultValue={venue?.sourceUrl} /></Field>
    <Field label="Date checked" hint={zone}><input name="checkedAt" type="date" required
      max={localDateInput(today, zone).slice(0, 10)}
      defaultValue={venue ? localDateInput(venue.checkedAt, zone).slice(0, 10) : ''} /></Field>
    <Toggle name="active" defaultChecked={venue?.active ?? true}>Available for new plans</Toggle>
    {venue && <Toggle name="confirmed" required>I understand material changes can reset approvals or cancel affected plans.</Toggle>}
    <Button type="submit" disabled={action.busy}>{venue ? 'Save café changes' : 'Add café'}</Button>
    <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
  </form>;
}

function Reports({ data, zone }: { data: CuratorOverview; zone: string }) {
  const name = (id: string | null) => data.members.find(member => member.membership.userId === id)?.displayName ?? id ?? 'No member specified';
  return <div className="narrow">
    <PageHeading eyebrow="Curator console" title="Private reports." description="Review reports, current block records, and resolution notes." back="/curator" />
    {data.reports.length ? data.reports.map(report => <ReportItem key={report.id} report={report} name={name} zone={zone} />)
      : <Empty title="No reports to review" icon={ShieldCheck} />}
    {data.blocks.length > 0 && <Panel title="Recorded blocks">{data.blocks.map(block => <div className="list-row" key={`${block.blockerId}:${block.blockedId}`}>
      <p>{name(block.blockerId)} blocked {name(block.blockedId)}</p><p className="muted">{dateTime(block.createdAt, zone)}</p>
    </div>)}</Panel>}
    <Panel title="Membership moderation" description="Suspension is a separate scoped action."><LinkButton to="/curator" secondary>Open membership oversight</LinkButton></Panel>
  </div>;
}

function ReportItem({ report, name, zone }: { report: CuratorOverview['reports'][number]; name: (id: string | null) => string; zone: string }) {
  const action = useAction();
  return <Panel title={titleCase(report.category)}>
    <div className="spread"><Chip>{titleCase(report.status)}</Chip><time dateTime={report.createdAt}>{dateTime(report.createdAt, zone)}</time></div>
    <dl className="plan-facts"><div><dt>Reported by</dt><dd>{name(report.reporterId)}</dd></div>
      <div><dt>Subject</dt><dd>{name(report.subjectId)}{report.block ? ' · Block recorded' : ''}</dd></div></dl>
    <p className="preserve">{report.note}</p>
    {report.matchId && <Link to={`/curator/matches/${report.matchId}`}>Open audited match detail</Link>}
    {report.status === 'resolved' ? <p className="muted">Resolution · {report.resolutionNote}</p> :
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void action.mutate(`/curator/reports/${report.id}/resolve`, 'POST', {
          expectedStatus: report.status, resolution: stringValue(data, 'resolution'),
        }, 'Report resolved.');
      }}>
        <Field label="Private resolution note"><textarea name="resolution" required maxLength={2000} rows={3} /></Field>
        <div><Button type="submit" disabled={action.busy}>Resolve report</Button></div>
        <Feedback {...action} />
      </form>}
  </Panel>;
}

