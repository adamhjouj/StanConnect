import { ArrowRight, KeyRound, Mail } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Me, Membership } from '../../web/lib/contracts/member';
import { Button, Empty, Feedback, Field, Link, LinkButton, Loading, PageHeading, Panel, ReadError, Toggle, inputList, stringValue } from './Kit';
import { dateTime, isInvitePath, RequestError, useAction, useRead, useRuntime, unwrap } from './runtime';

function maskEmail(value: string) {
  const [name, domain] = value.split('@');
  return `${name.slice(0, 2)}•••@${domain}`;
}

export function SignIn({ configured, instagramHandle }: { configured: boolean; instagramHandle?: string }) {
  const { auth, request, returnPath, invitation, clearReturnPath, navigate, refresh, resumeInstagram, cancelInstagram } = useRuntime();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [otp, setOtp] = useState('');
  const [verified, setVerified] = useState(false);
  const action = useAction();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(seconds => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function send(to: string) {
    void action.run(async () => {
      await unwrap(auth(instagramHandle ? 'send-instagram-email' : 'send', to));
      setSentTo(to);
      setCooldown(60);
      setOtp('');
    }, sentTo ? 'A new code was sent.' : 'Check your inbox for the code.');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sentTo) {
      send(email.trim().toLowerCase());
      return;
    }
    void action.run(async () => {
      if (!verified) {
        await unwrap(auth('verify', sentTo, otp.trim()));
        setVerified(true);
      }
      if (instagramHandle) {
        await resumeInstagram();
        return;
      }
      const me = await request<Me>('/me');
      refresh();
      const next = returnPath() ?? invitation() ?? me.destination;
      clearReturnPath();
      navigate(next, true);
    });
  }

  return <div className="auth-layout">
    <PageHeading eyebrow={instagramHandle ? `Instagram verified · @${instagramHandle}` : 'Your account'}
      title={sentTo ? 'Check your inbox.' : instagramHandle ? 'Verify your email.' : 'Welcome to the circle.'}
      description={sentTo ? `Enter the one-time code sent to ${maskEmail(sentTo)}.` : instagramHandle
        ? 'Confirm your email address to connect Instagram and continue.' : 'Sign in with your email to pick up where you left off.'} />
    <Panel className="auth-panel">
      {!configured ? <div role="alert" className="feedback danger"><KeyRound size={19} aria-hidden /> Email sign-in is unavailable until Supabase Auth and the API are configured.</div> :
        <form className="form" onSubmit={submit}>
          {verified ? <p role="status">Your email is verified.</p> : sentTo ? <Field label="One-time code" hint="Enter the digits from your email.">
            <input inputMode="numeric" autoComplete="one-time-code" name="otp" pattern="[0-9]{6}" maxLength={6}
              value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))} required />
          </Field> : <Field label="Email address"><input name="email" type="email" autoComplete="email" value={email}
            onChange={event => setEmail(event.target.value)} placeholder="you@example.com" required maxLength={254} /></Field>}
          <Button type="submit" disabled={action.busy}>{verified ? 'Continue' : sentTo ? 'Verify and continue' : 'Send sign-in code'} <ArrowRight size={17} aria-hidden /></Button>
          <Feedback {...action} />
          {sentTo && !verified && <div className="actions">
            <Button tone="ghost" disabled={action.busy || cooldown > 0} onClick={() => send(sentTo)}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </Button>
            <Button tone="ghost" disabled={action.busy} onClick={() => { setSentTo(''); setOtp(''); }}>Use another email</Button>
          </div>}
        </form>}
    </Panel>
    <p className="auth-note"><Mail size={16} aria-hidden /> Use the address your invitation was sent to if you have one.</p>
    {instagramHandle ? <Button tone="ghost" disabled={action.busy} onClick={() => void action.run(async () => {
      await unwrap(cancelInstagram());
      navigate(invitation() ?? '/', true);
    })}>Cancel Instagram connection</Button> : <Link to="/">Back to Stan Connect</Link>}
  </div>;
}

export function InstagramReturn({ configured }: { configured: boolean }) {
  const { instagram, resumeInstagram, startInstagramFor, request, navigate, refresh, invitation, signInFor, clearReturnPath } = useRuntime();
  const [loadError, setLoadError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const destination = 'target' in instagram ? instagram.target ?? invitation() : invitation();

  useEffect(() => {
    if (instagram.phase !== 'complete') return;
    if (destination) {
      clearReturnPath();
      refresh();
      navigate(destination, true);
      return;
    }
    let active = true;
    request<Me>('/me').then(me => {
      if (!active) return;
      clearReturnPath();
      refresh();
      navigate(me.destination, true);
    }, error => { if (active) setLoadError(error); });
    return () => { active = false; };
  }, [attempt, clearReturnPath, destination, instagram, navigate, refresh, request]);

  if (instagram.phase === 'email') return <SignIn configured={configured} instagramHandle={instagram.handle} />;
  if (instagram.phase === 'error') return <div className="auth-layout">
    <PageHeading eyebrow="Your account" title="Connect your Instagram." />
    <Panel className="auth-panel">
      <Feedback error={instagram.message} />
      <div className="actions">
        {instagram.retry ? <Button onClick={() => void resumeInstagram()}>Try again</Button> :
          <Button onClick={() => startInstagramFor(destination)}>Continue with Instagram <ArrowRight size={17} aria-hidden /></Button>}
        {!instagram.retry && <Button tone="secondary" onClick={() => {
          if (destination) signInFor(destination);
          else navigate('/sign-in', true);
        }}>Sign in with email</Button>}
      </div>
    </Panel>
  </div>;
  if (loadError) return <ReadError error={loadError} retry={() => { setLoadError(undefined); setAttempt(value => value + 1); }} />;
  return <div className="auth-layout">
    <PageHeading eyebrow="Your account" title={instagram.phase === 'starting' ? 'Opening Instagram…' : 'Connecting Instagram…'} />
    <Loading />
  </div>;
}

export function SignOut({ onDone }: { onDone?: () => void }) {
  const { auth, refresh, navigate, rememberInvite, clearReturnPath } = useRuntime();
  const action = useAction();
  return <div>
    <Button tone="secondary" disabled={action.busy} onClick={() => void action.run(async () => {
      await unwrap(auth('sign-out'));
      clearReturnPath();
      rememberInvite(null);
      refresh();
      if (onDone) onDone();
      else navigate('/sign-in', true);
    })}>Sign out</Button>
    <Feedback {...action} />
  </div>;
}

type Inspection = {
  inviter: { userId: string; displayName: string };
  circle: NonNullable<Me['circle']>;
  expiresAt: string;
  profileComplete: boolean;
};

export function Invitation({ path, me, showAppLink }: { path: string; me: Me | undefined; showAppLink: boolean }) {
  const { request, signInFor, rememberInvite, navigate, refresh, instagram, startInstagramFor } = useRuntime();
  const action = useAction();
  const [inspection, setInspection] = useState<Inspection>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const [knows, setKnows] = useState(false);
  const [attributionConsent, setAttribution] = useState(false);
  const token = path.split('/')[2];
  const signedInUser = me?.userId;
  const valid = isInvitePath(path);
  useEffect(() => {
    if (!signedInUser || !valid) return;
    let active = true;
    request<Inspection>('/invites/inspect', 'POST', { token }).then(
      data => { if (active) { setInspection(data); setError(undefined); } },
      cause => { if (active) { setError(cause); setInspection(undefined); } },
    );
    return () => { active = false; };
  }, [request, signedInUser, token, valid, attempt]);
  const invalid = !valid || (error instanceof RequestError && ['invitation_invalid', 'forbidden', 'not_found'].includes(error.code));
  if (invalid) return <div className="auth-layout">
    <Empty title="This invitation is unavailable" description="Check that you’re signed in with the email that received the original link. You can also apply privately.">
      <div className="actions">{me ? <SignOut onDone={() => signInFor(path)} /> : <Button onClick={() => signInFor(path)}>Sign in</Button>}
        <Button tone="secondary" onClick={() => { rememberInvite(null); navigate('/apply'); }}>Apply to join</Button></div>
    </Empty>
  </div>;
  return <div className="auth-layout">
    <PageHeading eyebrow="Personal invitation" title="There’s room at the table."
      description={inspection ? `${inspection.inviter.displayName} invited you to ${inspection.circle.name}.` : 'Connect your Instagram to view your invitation to a private Toronto creator circle.'} />
    {!me && <Panel className="auth-panel">
      <div className="actions">
        <Button disabled={instagram.phase === 'starting'} onClick={() => startInstagramFor(path)}>
          {instagram.phase === 'starting' ? 'Opening Instagram…' : 'Continue with Instagram'} <ArrowRight size={17} aria-hidden />
        </Button>
        <Button tone="secondary" disabled={instagram.phase === 'starting'} onClick={() => signInFor(path)}>Sign in to view invitation</Button>
      </div>
      <Feedback error={instagram.phase === 'error' ? instagram.message : ''} />
    </Panel>}
    {me && error !== undefined && <ReadError error={error} retry={() => setAttempt(value => value + 1)} />}
    {me && !inspection && error === undefined && <Loading />}
    {me && inspection && <Panel className="auth-panel">
      <p className="muted">Link expires {dateTime(inspection.expiresAt, inspection.circle.timezone)}.</p>
      <div className="form">
        <Toggle checked={knows} onChange={event => setKnows(event.target.checked)}>I know {inspection.inviter.displayName} personally.</Toggle>
        <Toggle checked={attributionConsent} onChange={event => setAttribution(event.target.checked)}>
          Allow this connection to be named in introductions when we both agree.
        </Toggle>
        <Button disabled={action.busy || !knows} onClick={() => {
          if (!inspection.profileComplete) {
            rememberInvite(path);
            navigate('/onboarding');
            return;
          }
          void action.run(async () => {
            await request<Membership>('/invites/redeem', 'POST', { token, knows: true, attributionConsent });
            rememberInvite(null);
            refresh();
            navigate('/circle', true);
          });
        }}>{inspection.profileComplete ? 'Join circle' : 'Complete your profile'} <ArrowRight size={17} aria-hidden /></Button>
        {!inspection.profileComplete && <small>You’ll return here to confirm and join after finishing your profile.</small>}
        <Feedback {...action} />
      </div>
    </Panel>}
    {showAppLink && <a className="mobile-invite-link" href={`stanconnect://invite/${token}`} rel="noreferrer">
      Open invitation in the mobile app
    </a>}
  </div>;
}

type Application = { id: string; version: number; effortStatement: string; sourceLinks: string[]; submittedAt: string };
type ApplicationStatus = { membership: Membership | null; application: Application | null };
const statuses = {
  profile_pending: ['Profile pending', 'Complete your profile before you submit an application.'],
  waitlisted: ['On the waitlist', 'Your application is private. You can come back here for an update from the curators.'],
  under_review: ['Under review', 'The curators are reviewing the work and goals you shared.'],
  admitted: ['You’re in the circle', 'You can explore the member circle and join an open round.'],
  rejected: ['Application declined', 'You can update what you shared and submit a new application.'],
  withdrawn: ['Membership withdrawn', 'Your participation and any unused invitations have been closed.'],
  suspended: ['Membership suspended', 'Circle participation has been paused by a curator.'],
} as const;

export function ApplicationPage({ me, statusOnly }: { me: Me; statusOnly: boolean }) {
  const { navigate } = useRuntime();
  const read = useRead<ApplicationStatus>('/applications/me');
  if (read.error && !(read.error instanceof RequestError && read.error.status === 404)) return <ReadError error={read.error} retry={read.refresh} />;
  if (!read.data && !read.error) return <Loading />;
  const membership = read.data?.membership ?? me.membership;
  const application = read.data?.application;
  const status = membership?.status;
  const needsProfile = !me.settings?.profileComplete && (!status || status === 'profile_pending');
  const form = !needsProfile && (!status || status === 'profile_pending' || status === 'rejected' || status === 'withdrawn');
  return <div className="narrow">
    <PageHeading eyebrow="Private application" title={statusOnly ? 'Your application.' : 'Apply to the circle.'}
      description="Tell the Toronto curators a little about your work. Creators at every stage are welcome, with no follower minimum." />
    {status && <Panel title={statuses[status][0]} description={statuses[status][1]}>
      {membership?.publicReason && <p>{membership.publicReason}</p>}
      {application && !form && <p className="muted">Submitted {dateTime(application.submittedAt, me.profile?.timezone)}.</p>}
      {status === 'admitted' && <LinkButton to="/circle">Open the circle <ArrowRight size={17} aria-hidden /></LinkButton>}
    </Panel>}
    {needsProfile && <Panel title="Start with your profile"><p>Tell us what you make and what you’d like to meet people for.</p>
      <LinkButton to="/onboarding">Complete your profile <ArrowRight size={17} aria-hidden /></LinkButton></Panel>}
    {form && <ApplicationForm key={application?.version ?? 'new'} application={application} circleId={me.circle?.id ?? membership?.circleId}
      onDone={() => navigate('/application', true)} />}
    {membership && ['waitlisted', 'under_review', 'rejected'].includes(membership.status) && <WithdrawMembership membership={membership} />}
  </div>;
}

function ApplicationForm({ application, circleId, onDone }: { application?: Application | null; circleId?: string; onDone: () => void }) {
  const action = useAction();
  const [validation, setValidation] = useState('');
  if (!circleId) return <Empty title="Applications aren’t open yet" description="The founding curators are setting up their Toronto circle." />;
  return <Panel title={application ? 'Update your application' : 'Tell us what you’re working on'}>
    <form className="form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const effortStatement = stringValue(form, 'effortStatement');
      const sourceLinks = inputList(form.get('links'), '\n');
      setValidation('');
      if (sourceLinks.length > 3 || sourceLinks.some(url => !/^https?:\/\//i.test(url))) {
        setValidation('Add up to three full HTTP or HTTPS links.');
        return;
      }
      void action.mutate<ApplicationStatus>(application ? '/applications/me' : '/applications', application ? 'PUT' : 'POST',
        application ? { expectedVersion: application.version, effortStatement, sourceLinks } : { circleId, effortStatement, sourceLinks },
        'Application submitted to the curators.').then(result => { if (result) onDone(); });
    }}>
      <Field label="Effort statement" hint="What have you made or tried, and what are you looking for from the circle?">
        <textarea name="effortStatement" required maxLength={2000} rows={5} defaultValue={application?.effortStatement} />
      </Field>
      <Field label="Source links (optional)" hint="Up to three links, one per line. The curators can open them as references.">
        <textarea name="links" rows={3} maxLength={6200} defaultValue={application?.sourceLinks.join('\n')} />
      </Field>
      <Button type="submit" disabled={action.busy}>{application ? 'Resubmit application' : 'Submit private application'}</Button>
      <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
    </form>
  </Panel>;
}

function WithdrawMembership({ membership }: { membership: Membership }) {
  const action = useAction();
  return <details className="disclosure panel"><summary>Withdraw application</summary>
    <p>Withdrawing removes it from the review queue.</p>
    <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate('/memberships/withdraw', 'POST',
      { circleId: membership.circleId, expectedVersion: membership.version }, 'Application withdrawn.')}>Withdraw my application</Button>
    <Feedback {...action} />
  </details>;
}

