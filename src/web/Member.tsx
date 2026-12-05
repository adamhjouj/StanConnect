import { ArrowRight, Award, Copy, Link2, MapPin, ShieldCheck, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { CircleDirectory, Connections, Evidence, Me, MemberDetail, ProfileInput } from '../../web/lib/contracts/member';
import { Avatar, Button, Chip, Empty, EvidenceChips, Feedback, Field, Link, LinkButton, Loading, PageHeading, Panel, ReadError, SourceLink, Tags, Toggle, inputList, stringValue } from './Kit';
import { SignOut } from './Admission';
import { dateTime, titleCase, TORONTO, useAction, useRead, useRuntime } from './runtime';

type Reference = { evidenceId: string; quote: string };
type Summary = {
  status?: string;
  origin?: 'ai' | 'template';
  result?: { claims: { text: string; evidence: Reference[] }[]; limitations: string[] };
  inputHash?: string;
  approvedAt?: string | null;
  version?: number;
  sources?: { id: string; kind: string; sourceUrl: string | null }[];
};

function SummaryText({ value }: { value: Summary }) {
  const summary = value.result ?? (('claims' in value ? value : null) as Summary['result']);
  if (!summary) return <p className="muted">A summary is not available yet.</p>;
  return <div className="stack">
    {value.origin && <Chip>{value.origin === 'ai' ? 'AI-assisted summary' : 'From your profile'}</Chip>}
    {summary.claims?.map(claim => <div key={claim.text}><p>{claim.text}</p><EvidenceChips evidence={claim.evidence ?? []} sources={value.sources} /></div>)}
    {summary.limitations?.map(note => <p key={note} className="muted">{note}</p>)}
  </div>;
}

export function ProfilePage({ me, onboarding = false }: { me: Me; onboarding?: boolean }) {
  const [savedNotice, setSavedNotice] = useState('');
  return <div className="narrow">
    <PageHeading eyebrow={onboarding ? 'Creator profile' : 'Your profile'}
      title={onboarding ? 'Tell us what you make.' : 'Make it yours.'}
      description={onboarding ? 'A few details help your circle find a good reason to meet you.' : 'Ordinary profile edits apply to future rounds. Changing sharing permissions can affect current participation.'} />
    {me.instagramHandle && <p className="badge-row"><ShieldCheck size={17} aria-hidden /> Instagram connected · @{me.instagramHandle}</p>}
    {onboarding && <Panel className="info-panel" description={<><ShieldCheck size={17} aria-hidden /> Your sharing choices</>}>
      <p>Circle members can see the card you share. Pair-only excerpts stay with your match. Curators can review material for moderation and audited troubleshooting.</p>
      <p>Pilot retention is 30 days for raw messages and evidence snapshots and 90 days for minimal match and safety records.</p>
    </Panel>}
    <Feedback success={savedNotice} />
    <ProfileForm key={me.profile?.version ?? 0} me={me} onboarding={onboarding} onSaved={setSavedNotice} />
    <Panel title="Supplied excerpts" description="Optional. Add up to three captions, transcript excerpts or notes you wrote. These are the sources that can support introductions.">
      {me.evidence.map(evidence => <EvidenceEditor key={`${evidence.id}:${evidence.revision}`} evidence={evidence} />)}
      {me.evidence.length < 3 && <EvidenceEditor key={me.evidence.map(evidence => evidence.id).join(':')} />}
    </Panel>
    {!onboarding && <>
      <CreatorSummary value={me.summary as Summary | null} />
      <Panel title="Account and privacy">
        <details className="disclosure"><summary>Your account ID</summary><p>Share this ID privately with a curator for a founding admission.</p>
          <code>{me.userId}</code></details>
        {me.circle && <ReportForm circleId={me.circle.id} category="deletion" label="Request account deletion" />}
        <SignOut />
      </Panel>
    </>}
  </div>;
}

function ProfileForm({ me, onboarding, onSaved }: { me: Me; onboarding: boolean; onSaved: (notice: string) => void }) {
  const { invitation, navigate } = useRuntime();
  const action = useAction();
  const [notice, setNotice] = useState('');
  const { profile, settings } = me;
  const currentZone = profile?.timezone ?? TORONTO;
  const zones = [TORONTO, 'America/Halifax', 'America/Winnipeg', 'America/Edmonton', 'America/Vancouver', 'UTC'];
  if (!zones.includes(currentZone)) zones.push(currentZone);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    setNotice('');
    onSaved('');
    const stages = ['emerging', 'building', 'established'];
    const tags = (key: string) => [...new Set(inputList(data.get(key)).map(tag => tag.toLowerCase()))];
    const stage = stringValue(data, 'stage');
    const field = (key: string) => stringValue(data, key);
    const followerCount = field('followerCount') ? Number(field('followerCount')) : null;
    const body: ProfileInput = {
      expectedVersion: profile?.version ?? 0,
      displayName: field('displayName'), bio: field('bio'), city: 'Toronto',
      timezone: field('timezone'), links: inputList(data.get('links'), '\n'),
      nicheTags: tags('nicheTags'), formatTags: tags('formatTags'),
      stage: stages.includes(stage) ? stage as ProfileInput['stage'] : null,
      strengthTags: tags('strengthTags'), needTags: tags('needTags'),
      cardShare: data.has('cardShare'), aiConsent: data.has('aiConsent'), pairEvidenceConsent: data.has('pairEvidenceConsent'),
      followerCount, followerReportedAt: followerCount === null ? null :
        followerCount === settings?.followerCount && settings?.followerReportedAt ? settings.followerReportedAt : new Date().toISOString(),
      travelNote: field('travelNote') || null,
    };
    const tagLists = [body.nicheTags, body.formatTags, body.strengthTags, body.needTags];
    if (tagLists.some(items => items.length > 5 || items.some(item => item.length > 40))) {
      setNotice('Enter at most five tags per field, up to 40 characters each.');
      return;
    }
    if (body.links.length > 3 || body.links.some(url => !/^https?:\/\//i.test(url))) {
      setNotice('Enter up to three complete HTTP or HTTPS links.');
      return;
    }
    if (onboarding && next === 'complete' && (!body.displayName || !body.bio || !body.stage ||
      !(body.nicheTags.length || body.formatTags.length) || !body.strengthTags.length || !body.needTags.length || !body.cardShare)) {
      setNotice('Add your name, bio, stage, at least one niche or format, a strength and a need. Choose to share your card with the circle.');
      return;
    }
    const saved = await action.mutate<Me>('/me/profile', 'PUT', body);
    if (saved) onSaved(onboarding && next === 'draft' ? 'Draft saved.' : 'Profile saved.');
    if (saved && onboarding && next === 'complete') {
      if (saved.settings?.profileComplete) navigate(invitation() ?? saved.destination);
      else setNotice('Your draft is saved. Complete the profile fields and circle sharing to continue.');
    }
  }
  return <Panel title="Profile essentials" description="Your bio and tags help people decide what to talk about.">
    <form className="form" onSubmit={event => void submit(event)}>
      <div className="grid two">
        <Field label="Display name"><input name="displayName" autoComplete="name" placeholder="Your name" maxLength={80} defaultValue={profile?.displayName} /></Field>
        <Field label="Creator stage"><select name="stage" defaultValue={profile?.stage ?? ''}><option value="">Choose your stage</option>
          {['emerging', 'building', 'established'].map(stage => <option key={stage} value={stage}>{titleCase(stage)}</option>)}
        </select></Field>
      </div>
      <Field label="Short bio"><textarea name="bio" placeholder="What do you make, and what do you care about?" rows={4} maxLength={500} defaultValue={profile?.bio} /></Field>
      <div className="grid two">
        <Field label="City"><input name="city" readOnly value="Toronto" /></Field>
        <Field label="Timezone"><select name="timezone" defaultValue={currentZone}>{zones.map(zone => <option key={zone}>{zone}</option>)}</select></Field>
      </div>
      <div className="grid two">
        <Field label="Niches" hint="Comma-separated, up to five"><input name="nicheTags" placeholder="Design, food" defaultValue={profile?.nicheTags.join(', ')} /></Field>
        <Field label="Formats" hint="Comma-separated, up to five"><input name="formatTags" placeholder="Short video, newsletter" defaultValue={profile?.formatTags.join(', ')} /></Field>
        <Field label="Strengths" hint="What could you share with someone?"><input name="strengthTags" placeholder="Editing, lighting" defaultValue={profile?.strengthTags.join(', ')} /></Field>
        <Field label="Needs and interests" hint="What would you like help with or make next?"><input name="needTags" placeholder="Storytelling, interviewing" defaultValue={profile?.needTags.join(', ')} /></Field>
      </div>
      <Field label="Creator links (optional)" hint="Up to three links, one per line. Include your work, creator inspirations or references for what you want to make. Links aren’t analyzed.">
        <textarea name="links" rows={3} maxLength={6200} defaultValue={profile?.links.join('\n')} placeholder="https://" />
      </Field>
      <details className="disclosure">
        <summary>Optional private details</summary>
        <div className="form">
          <Field label="Self-reported follower count"><input name="followerCount" type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1"
            defaultValue={settings?.followerCount ?? ''} /></Field>
          <Field label="Travel note"><textarea name="travelNote" maxLength={500} rows={2} defaultValue={settings?.travelNote ?? ''} /></Field>
        </div>
      </details>
      <fieldset className="consent-stack"><legend>Sharing choices</legend>
        <Toggle name="cardShare" defaultChecked={profile?.cardShare}>Share my profile card with admitted members of the circle.</Toggle>
        <Toggle name="pairEvidenceConsent" defaultChecked={settings?.pairEvidenceConsent}>Allow selected work excerpts to be shared with my match.</Toggle>
        <Toggle name="aiConsent" defaultChecked={settings?.aiConsent}>Allow AI to use my shared text for summaries and introduction reasons.</Toggle>
        <small>Withdrawing a sharing permission can end current participation. AI is optional.</small>
      </fieldset>
      <div className="actions">
        <Button type="submit" value="complete" disabled={action.busy}>{onboarding ? 'Complete profile' : 'Save profile'} <ArrowRight size={16} aria-hidden /></Button>
        {onboarding && <Button type="submit" value="draft" tone="secondary" disabled={action.busy}>Save draft</Button>}
      </div>
      <Feedback busy={action.busy} success={action.success} error={notice || action.error} />
    </form>
  </Panel>;
}

function EvidenceEditor({ evidence }: { evidence?: Evidence }) {
  const action = useAction();
  return <details className="disclosure">
    <summary>{evidence ? `${titleCase(evidence.kind)} · ${evidence.text.slice(0, 38)}${evidence.text.length > 38 ? '…' : ''}` : 'Add an excerpt'}</summary>
    <form className="form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const body = {
        kind: stringValue(data, 'kind'), text: stringValue(data, 'text'), sourceUrl: stringValue(data, 'sourceUrl') || null,
        pairShare: data.has('pairShare'), circleShare: data.has('circleShare'),
      };
      void action.mutate(evidence ? `/me/evidence/${evidence.id}` : '/me/evidence', evidence ? 'PUT' : 'POST',
        evidence ? { ...body, expectedRevision: evidence.revision } : body, 'Excerpt saved.');
    }}>
      <Field label="Type"><select name="kind" defaultValue={evidence?.kind ?? 'caption'}>
        <option value="caption">Caption</option><option value="transcript">Transcript excerpt</option><option value="profile_note">Creator note</option>
      </select></Field>
      <Field label="Excerpt"><textarea name="text" rows={4} maxLength={2000} defaultValue={evidence?.text} required /></Field>
      <Field label="Source link (optional)"><input name="sourceUrl" type="url" maxLength={2048} defaultValue={evidence?.sourceUrl ?? ''} /></Field>
      <Toggle name="pairShare" defaultChecked={evidence?.pairShare ?? true}>Share with a matched creator when pair sharing is enabled.</Toggle>
      <Toggle name="circleShare" defaultChecked={evidence?.circleShare}>Also display this excerpt on my circle profile.</Toggle>
      <div className="actions"><Button type="submit" disabled={action.busy}>Save excerpt</Button>
        {evidence && <Button tone="danger" disabled={action.busy} onClick={() => {
          if (window.confirm('Remove this excerpt and withdraw its sharing permissions?')) {
            void action.mutate(`/me/evidence/${evidence.id}`, 'DELETE', { expectedRevision: evidence.revision }, 'Excerpt removed.');
          }
        }}>Remove excerpt</Button>}</div>
      <Feedback {...action} />
    </form>
  </details>;
}

function CreatorSummary({ value }: { value: Summary | null }) {
  const action = useAction();
  const { refresh } = useRuntime();
  const generating = value?.status === 'generating';
  useEffect(() => {
    if (!generating) return;
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [generating, refresh]);
  return <Panel title="Profile summary" description="Review your summary before sharing it on your circle card.">
    {value && <SummaryText value={value} />}
    {value?.approvedAt && <p className="muted">Approved for your circle card.</p>}
    {generating && <p role="status" className="muted">Preparing your summary.</p>}
    <div className="actions">
      {!generating && !value?.approvedAt && value?.inputHash && value.version && <Button disabled={action.busy}
        onClick={() => void action.mutate('/me/summary/approve', 'POST', { inputHash: value.inputHash, expectedVersion: value.version },
          'Summary approved.')}>Approve summary</Button>}
      <Button tone="secondary" disabled={action.busy || generating} onClick={() => void action.mutate('/me/summary', 'POST', value ? { retry: true } : {},
        'Summary requested.')}>{value ? 'Refresh summary' : 'Prepare summary'}</Button>
    </div>
    <Feedback {...action} />
  </Panel>;
}

export function CirclePage({ me, roundOnly = false }: { me: Me; roundOnly?: boolean }) {
  const read = useRead<CircleDirectory>('/circle');
  if (read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!read.data) return <Loading />;
  const { circle, currentRound, members } = read.data;
  const zone = me.profile?.timezone ?? circle.timezone;
  const showPeople = members.some(member => member.userId !== me.userId);
  return <>
    <PageHeading eyebrow={roundOnly ? 'Creator circle' : `Creator circle · ${circle.city}`}
      title={roundOnly ? 'This round.' : circle.name}
      description={roundOnly ? 'Make time for a new introduction when it works for you.'
        : `A private circle for Toronto creators with ${circle.cadenceDays === 14 ? 'biweekly' : 'weekly'} rounds.`} />
    <Panel title={currentRound ? 'Current round' : 'No round is open'} className="feature-panel"
      description={currentRound ? `Opt-in cutoff ${dateTime(currentRound.optInCutoff, zone)}` : 'Curators open each round when the circle is ready.'}>
      {currentRound && <div className="actions"><LinkButton to={`/rounds/${currentRound.id}`}>Open this round <ArrowRight size={17} aria-hidden /></LinkButton></div>}
    </Panel>
    {!roundOnly && (showPeople ? <section className="stack"><h2>Creators in your circle</h2><div className="grid three">
      {members.map(member => <Link key={member.userId} to={member.userId === me.userId ? '/profile' : `/circle/members/${member.userId}`} className="member-card panel">
        <Avatar name={member.displayName} />
        <h3>{member.displayName}</h3>
        <p className="muted">{member.provenance.label}</p>
        <Tags values={[...new Set([...member.nicheTags, ...member.formatTags])]} />
        {member.completedMeeting && <p className="badge-row"><Award size={16} aria-hidden /> Mutually reported meeting</p>}
      </Link>)}
    </div></section> : <Empty icon={UsersRound} title="Your founding circle is being formed"
      description="Member profiles will appear here when they join and choose to share their card.">
      {me.membership?.status === 'admitted' && <LinkButton to="/connections" secondary>View connections & invites</LinkButton>}
    </Empty>)}
  </>;
}

export function MemberPage({ me, memberId }: { me: Me; memberId: string }) {
  const read = useRead<MemberDetail>(`/circle/members/${memberId}`);
  const data = read.data;
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!data) return <Loading />;
  return <div className="narrow">
    <PageHeading back="/circle" eyebrow="Creator circle" title={data.displayName} />
    <Panel className="stack">
      <div className="profile-intro"><Avatar name={data.displayName} large /><div>
        <p className="badge-row"><MapPin size={16} aria-hidden /> {data.city}</p>
        {data.stage && <Chip>{titleCase(data.stage)}</Chip>}
        <p className="muted">{data.provenance.label}</p>
        {data.completedMeeting && <p className="badge-row"><Award size={16} aria-hidden /> Mutually reported meeting</p>}</div></div>
      <p>{data.bio}</p>
      <Tags values={[...new Set([...data.nicheTags, ...data.formatTags])]} />
      <div className="grid two"><div><h3>Can share</h3><Tags values={data.strengthTags} /></div><div><h3>Interested in</h3><Tags values={data.needTags} /></div></div>
      {data.links.length > 0 && <div><h3>Creator references</h3><div className="tags">{data.links.map(url => <SourceLink key={url} url={url} />)}</div></div>}
    </Panel>
    {data.summary !== null && <Panel title="Approved summary"><SummaryText value={data.summary as Summary} /></Panel>}
    {data.evidence.length > 0 && <Panel title="Circle-shared excerpts">
      {data.evidence.map(excerpt => <div key={excerpt.id}><h3>{titleCase(excerpt.kind)}</h3><blockquote>{excerpt.text}</blockquote>
        <SourceLink url={excerpt.sourceUrl}>Source reference</SourceLink></div>)}
    </Panel>}
    {data.userId !== me.userId && me.circle && <Panel title="Existing connection">
      {data.connection?.status === 'active' || data.connection?.status === 'pending'
        ? <><p>{data.connection.status === 'active' ? 'You’ve both acknowledged this connection.' : 'An acknowledgement is pending.'}</p><LinkButton to="/connections" secondary>Manage connections</LinkButton></>
        : <AssertConnection member={data} />}
      <ReportForm circleId={me.circle.id} subjectId={data.userId} />
    </Panel>}
  </div>;
}

function AssertConnection({ member }: { member: MemberDetail }) {
  const action = useAction();
  const [knows, setKnows] = useState(false);
  const [attributionConsent, setAttribution] = useState(false);
  return <div className="form">
    <Toggle checked={knows} onChange={event => setKnows(event.target.checked)}>I already know {member.displayName} personally.</Toggle>
    <Toggle checked={attributionConsent} onChange={event => setAttribution(event.target.checked)}>Allow attribution if we both agree.</Toggle>
    <div><Button disabled={!knows || action.busy} onClick={() => void action.mutate('/connections', 'POST',
      { memberId: member.userId, knows: true, attributionConsent }, 'Acknowledgement requested.')}>Request acknowledgement</Button></div>
    <Feedback {...action} />
  </div>;
}

type ReportCategory = 'safety' | 'incorrect_evidence' | 'attendance_correction' | 'deletion' | 'other';

export function ReportForm({ circleId, subjectId, matchId, category, label }: {
  circleId: string; subjectId?: string; matchId?: string; category?: ReportCategory; label?: string;
}) {
  const action = useAction();
  const [sent, setSent] = useState(false);
  return <details className="disclosure">
    <summary>{label ?? 'Report or block privately'}</summary>
    {sent ? <p role="status" className="feedback success">Your report was sent privately to the curators.</p> : <form className="form" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      void action.mutate('/reports', 'POST', {
        circleId, subjectId: subjectId ?? null, matchId: matchId ?? null, category: category ?? stringValue(data, 'category'),
        note: stringValue(data, 'note'), block: data.has('block'),
      }, 'Report submitted.').then(result => { if (result) setSent(true); });
    }}>
      {!category && <Field label="Category"><select name="category">
        <option value="safety">Safety</option><option value="incorrect_evidence">Incorrect introduction reason</option>
        {matchId && <option value="attendance_correction">Attendance correction</option>}<option value="other">Other</option>
      </select></Field>}
      <Field label={category === 'deletion' ? 'Deletion request' : 'Private note'} hint="Only the curators can see what you write here.">
        <textarea name="note" rows={3} required maxLength={2000} />
      </Field>
      {(subjectId || matchId) && (!category || category === 'safety') && <Toggle name="block">Also block this person and cancel any active match with them.</Toggle>}
      <div><Button type="submit" tone="secondary" disabled={action.busy}>Send private request</Button></div>
      <Feedback {...action} />
    </form>}
  </details>;
}

type Invite = Connections['invites'][number];
type IssuedInvite = { link: string | null; linkReissueRequired: boolean };

export function ConnectionsPage({ me }: { me: Me }) {
  const read = useRead<Connections>('/connections');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const data = read.data;
  if (read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!data) return <Loading />;
  const { allowance } = data;
  const circleId = me.membership?.circleId ?? me.circle?.id;
  function issued(result?: IssuedInvite) {
    if (!result) return;
    setLink(result.link);
    setCopied(false);
    setLinkError(result.linkReissueRequired && !result.link);
  }
  return <>
    <PageHeading eyebrow="Your circle" title="Connections & invites." description="Record people you already know or invite a creator you know personally." />
    <div className="columns">
      <div className="stack">
        <Panel title="Personal invitations" description="Redeemed invitations use an allowance slot. Unused links reserve one until expiry or revocation.">
          <dl className="metrics"><div><dt>Used</dt><dd>{allowance.used}</dd></div><div><dt>Reserved</dt><dd>{allowance.reserved}</dd></div>
            <div><dt>Available</dt><dd>{allowance.available}</dd></div></dl>
          {circleId && (allowance.available > 0 ? <InviteForm circleId={circleId} onIssue={issued} />
            : <p className="muted">There’s no available invitation capacity right now.</p>)}
          {linkError && <p role="status" className="feedback">This link was already issued. Reissue it below if you need a fresh copy.</p>}
          {link && <div className="link-box"><Field label="Copy the invitation link now" hint="This link is only shown here. Share it personally with the intended recipient.">
            <input value={link} readOnly onFocus={event => event.currentTarget.select()} />
          </Field><Button tone="secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(link); setCopied(true); }
            catch { setCopied(false); setLinkError(false); const field = document.querySelector<HTMLInputElement>('.link-box input'); field?.focus(); field?.select(); }
          }}><Copy size={16} aria-hidden /> {copied ? 'Link copied' : 'Copy invitation link'}</Button></div>}
        </Panel>
        <Panel title="Your sent invitations">
          {data.invites.length > 0 ? data.invites.map(invite =>
            <InviteRow key={invite.id} invite={invite} onIssue={issued} zone={me.profile?.timezone} onRevoke={() => setLink(null)} />)
            : <p className="muted">You haven’t sent any invitations yet.</p>}
        </Panel>
      </div>
      <Panel title="Known connections" description="Attribution is possible only after two people acknowledge the relationship and agree to share it.">
        {data.connections.length ? data.connections.map(connection => <ConnectionRow key={connection.id} connection={connection} />)
          : <p className="muted">No connections to review. You can request an acknowledgement on a member’s profile.</p>}
      </Panel>
    </div>
  </>;
}

function InviteForm({ circleId, onIssue }: { circleId: string; onIssue: (result?: IssuedInvite) => void }) {
  const action = useAction();
  return <form className="form" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void action.mutate<IssuedInvite>('/invites', 'POST', {
      circleId, recipientEmail: stringValue(data, 'recipientEmail'), knows: true, attributionConsent: data.has('attributionConsent'),
    }, 'Invitation prepared.').then(onIssue);
  }}>
    <Field label="Recipient’s email"><input required type="email" name="recipientEmail" placeholder="creator@example.com" maxLength={254} /></Field>
    <Toggle required name="knows">I know this person personally.</Toggle>
    <Toggle name="attributionConsent">Allow this connection to be named when we both agree.</Toggle>
    <Button type="submit" disabled={action.busy}><Link2 size={17} aria-hidden /> Create invitation link</Button>
    <Feedback {...action} />
  </form>;
}

export function InviteRow({ invite, onIssue, onRevoke, zone }: {
  invite: Invite; onIssue: (result?: IssuedInvite) => void; onRevoke?: () => void; zone?: string;
}) {
  const action = useAction();
  return <div className="list-row">
    <div className="spread"><strong>{invite.recipientEmail}</strong><Chip>{titleCase(invite.status)}</Chip></div>
    <p className="muted">{invite.status === 'redeemed' && invite.redeemedAt ? 'Redeemed ' + dateTime(invite.redeemedAt, zone)
      : 'Expires ' + dateTime(invite.expiresAt, zone)}</p>
    {['issued', 'expired', 'revoked'].includes(invite.status) && <div className="actions">
      <Button tone="secondary" disabled={action.busy} onClick={() => {
        if (window.confirm('Issue a new link for this recipient? The previous link will stop working.')) {
          void action.mutate<IssuedInvite>(`/invites/${invite.id}/reissue`, 'POST',
            { expectedStatus: invite.status }, 'New invitation link created.').then(onIssue);
        }
      }}>Reissue link</Button>
      {invite.status === 'issued' && <Button tone="ghost" disabled={action.busy} onClick={() => {
        if (window.confirm('Revoke this unused invitation?')) void action.mutate(`/invites/${invite.id}/revoke`, 'POST',
          { expectedStatus: invite.status }, 'Invitation revoked.').then(result => { if (result) onRevoke?.(); });
      }}>Revoke</Button>}
    </div>}
    <Feedback {...action} />
  </div>;
}

function ConnectionRow({ connection }: { connection: Connections['connections'][number] }) {
  const action = useAction();
  const [checked, setChecked] = useState(false);
  const path = `/connections/${connection.id}`;
  const expectedVersion = connection.version;
  return <div className="list-row">
    <div className="spread"><Link to={`/circle/members/${connection.member.userId}`}>{connection.member.displayName}</Link>
      <Chip>{titleCase(connection.status)}</Chip></div>
    {connection.status === 'pending' && !connection.acknowledged && <div className="form">
      <p>Do you already know each other?</p>
      <Toggle checked={checked} onChange={event => setChecked(event.target.checked)}>Allow attribution if we both agree.</Toggle>
      <div className="actions"><Button disabled={action.busy} onClick={() => void action.mutate(`${path}/respond`, 'POST',
        { expectedVersion, action: 'acknowledge', attributionConsent: checked }, 'Connection acknowledged.')}>I know this person</Button>
        <Button tone="secondary" disabled={action.busy} onClick={() => void action.mutate(`${path}/respond`, 'POST',
          { expectedVersion, action: 'decline', attributionConsent: false }, 'Request declined.')}>Decline</Button></div>
    </div>}
    {connection.status === 'pending' && connection.acknowledged && <p className="muted">Waiting for their acknowledgement.</p>}
    {connection.status === 'active' && <Toggle checked={connection.attributionConsent} disabled={action.busy}
      onChange={event => void action.mutate(path, 'PUT', { expectedVersion, action: 'set_attribution', attributionConsent: event.target.checked },
        'Attribution preference updated.')}>Allow my connection to be named.</Toggle>}
    {['pending', 'active'].includes(connection.status) && connection.acknowledged &&
      <Button tone="ghost" disabled={action.busy} onClick={() => {
        if (window.confirm('Withdraw your acknowledgement for this connection?')) {
          void action.mutate(path, 'PUT', { expectedVersion, action: 'withdraw' }, 'Connection withdrawn.');
        }
      }}>Withdraw acknowledgement</Button>}
    <Feedback {...action} />
  </div>;
}

