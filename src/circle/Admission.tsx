import { ArrowRight, KeyRound } from '../ui/glyphs';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import type { Me, Membership } from '../../web/lib/contracts/member';
import { Button, Empty, Feedback, Link, LinkButton, PageHeading, Panel, PanelsPending, ReadError, Waiting } from '../ui/Kit';
import { dateTime, isInvitePath, RequestError, useAction, useRead, useRuntime, unwrap, inputList, stringValue } from './runtime';
import { Block, Copy, Disclosure } from '../ui/Content';
import { Field, Form, Input, Toggle } from '../ui/Form';
import { confirmAction } from '../ui/environment';
import { setStanleyChannel, signsInWithFacebook } from '../auth';
import { ConnectInstagram } from './ConnectInstagram';
import { nativeHome } from './onboardingProgress';

function maskEmail(value: string) {
  const [name, domain] = value.split('@');
  return `${name.slice(0, 2)}•••@${domain}`;
}

/** Adds a recovery email to the account signed in now, with a six-digit code. */
function EmailCodeForm({ onVerified }: { onVerified: () => void | Promise<void> }) {
  const { auth } = useRuntime();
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
      await unwrap(auth('send-account-email', to));
      setSentTo(to);
      setCooldown(60);
      setOtp('');
    }, sentTo ? 'A new code was sent.' : 'Check your inbox for the code.');
  }

  function submit() {
    if (!sentTo) {
      send(email.trim().toLowerCase());
      return;
    }
    void action.run(async () => {
      if (!verified) {
        await unwrap(auth('verify-account-email', sentTo, otp.trim()));
        setVerified(true);
      }
      await onVerified();
    });
  }

  return <Form className="form" onSubmit={submit}>
    {verified ? <Copy role="status">Your email is verified.</Copy> : sentTo ? <Field label="One-time code" hint={`Enter the code sent to ${maskEmail(sentTo)}.`}>
      <Input inputMode="numeric" autoComplete="one-time-code" name="otp" pattern="[0-9]{6}" maxLength={6}
        value={otp} onValueChange={value => setOtp(value.replace(/\D/g, ''))} required />
    </Field> : <Field label="Email address"><Input name="email" type="email" autoComplete="email" value={email}
      onValueChange={value => setEmail(value)} placeholder="you@example.com" required maxLength={254} /></Field>}
    <Button type="submit" disabled={action.busy}>
      {verified ? 'Continue' : sentTo ? 'Verify and continue' : 'Send verification code'} <ArrowRight size={17} color="#fff" aria-hidden />
    </Button>
    <Feedback {...action} />
    {sentTo !== '' && !verified && <Block className="actions">
      <Button tone="ghost" disabled={action.busy || cooldown > 0} onClick={() => send(sentTo)}>
        {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
      </Button>
      <Button tone="ghost" disabled={action.busy} onClick={() => { setSentTo(''); setOtp(''); }}>Use another email</Button>
    </Block>}
  </Form>;
}

/**
 * Emails a Supabase magic link. Opening it comes back through the auth callback, which signs in and moves on to where
 * the person was headed, as Continue with Instagram does.
 */
function EmailLinkForm() {
  const { auth, callback } = useRuntime();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [cooldown, setCooldown] = useState(0);
  // A link reports here only if it fails while this form is open. Earlier errors were shown where they happened.
  const [opened] = useState(callback);
  const action = useAction();
  const signingIn = (callback.phase === 'starting' || callback.phase === 'complete') && callback.via === 'email';
  const linkError = callback !== opened && callback.phase === 'error' ? callback.message : '';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(seconds => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function send(to: string) {
    void action.run(async () => {
      await unwrap(auth('send', to));
      setSentTo(to);
      setCooldown(60);
    }, sentTo ? 'A new link was sent.' : undefined);
  }

  return <Form className="form" onSubmit={() => { if (!sentTo) send(email.trim().toLowerCase()); }}>
    {sentTo ? <Copy role="status">{`We emailed a sign-in link to ${maskEmail(sentTo)}. Open it on this device to sign in.`}</Copy>
      : <Field label="Email address"><Input name="email" type="email" autoComplete="email" value={email}
        onValueChange={value => setEmail(value)} placeholder="you@example.com" required maxLength={254} /></Field>}
    {!sentTo && <Button type="submit" disabled={action.busy || signingIn}>
      Send sign-in link <ArrowRight size={17} color="#fff" aria-hidden />
    </Button>}
    <Feedback busy={action.busy || signingIn} error={action.error || linkError} success={action.success} />
    {sentTo !== '' && <Block className="actions">
      <Button tone="ghost" disabled={action.busy || signingIn || cooldown > 0} onClick={() => send(sentTo)}>
        {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend link'}
      </Button>
      <Button tone="ghost" disabled={action.busy || signingIn} onClick={() => setSentTo('')}>Use another email</Button>
    </Block>}
  </Form>;
}

export function SignIn({ configured, compact = false }: { configured: boolean; compact?: boolean }) {
  const Container = compact ? Block : Panel;
  return <Block className="auth-layout">
    <PageHeading title="Welcome to the circle." description="Sign in with the email your invite went to, if you have one." />
    <Container className="auth-panel">
      {!configured ? <Block role="alert" className="feedback danger"><KeyRound size={19} aria-hidden /> Email sign-in is unavailable until Supabase Auth and the API are configured.</Block> :
        <EmailLinkForm />}
    </Container>
    {!compact && <Link to="/">Back to Stan CONNECT</Link>}
  </Block>;
}

export function nativeSignInTarget(home: string, target: string | null) {
  return target && (home !== '/onboarding' || isInvitePath(target)) ? target : home;
}

export function InstagramReturn({ me }: { me?: Me }) {
  const { instagram, resumeInstagram, startInstagramFor, request, navigate, refresh, invitation, clearReturnPath } = useRuntime();
  const { action: leaving, logOut } = useLogOut(me);
  const onLogOut = me && (() => void logOut());
  const [loadError, setLoadError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const destination = 'target' in instagram ? instagram.target ?? invitation() : invitation();

  useEffect(() => {
    if (instagram.phase !== 'complete') return;
    let active = true;
    request<Me>('/me').then(me => {
      if (!active) return;
      refresh();
      clearReturnPath();
      navigate(nativeSignInTarget(nativeHome(me), destination), true);
    }, error => { if (active) setLoadError(error); });
    return () => { active = false; };
  }, [attempt, clearReturnPath, destination, instagram, navigate, refresh, request]);

  // Skip goes home: on to their account for someone signed in, back to Welcome for anyone else.
  if (instagram.phase === 'error') return <ConnectInstagram title="Connect your Instagram." error={leaving.error || instagram.message}
    onContinue={instagram.retry ? () => void resumeInstagram() : () => startInstagramFor(destination, instagram.purpose)}
    onSkip={() => navigate('/', true)} onLogOut={onLogOut} />;
  if (loadError) return <ConnectInstagram title="Connect your Instagram." error={leaving.error} onLogOut={onLogOut}>
    <ReadError error={loadError} retry={() => { setLoadError(undefined); setAttempt(value => value + 1); }} />
  </ConnectInstagram>;
  return <ConnectInstagram title={instagram.phase === 'starting' ? 'Opening Instagram…' : 'Connecting Instagram…'}
    error={leaving.error} onLogOut={onLogOut}><Waiting inline /></ConnectInstagram>;
}

// Stanley's animations from the Stanley app (app.getstanley.ai/stanley/animations/), cropped, scaled to 480px wide and
// resampled to 20 frames a second. Each stays up for as long as the app shows it.
const stanleyClips = [
  { source: require('../../assets/stanley/idle.gif'), ms: 3570 },
  { source: require('../../assets/stanley/waving.gif'), ms: 3930 },
  { source: require('../../assets/stanley/sleeping.gif'), ms: 12180 },
  { source: require('../../assets/stanley/scrolling-phone.gif'), ms: 9270 },
];
// The 3D render from getstanley.ai (app.getstanley.ai/landing-v2/stanley-character.avif), trimmed and saved as WebP.
const stanleyStill = require('../../assets/stanley-character.webp');
const stanleyBox = { width: 320, maxWidth: '100%', aspectRatio: 480 / 336, marginHorizontal: 'auto' } as const;

/**
 * Stanley, cycling through his animations as the Stanley app does: idle first, then a different clip each time,
 * crossfading over half a second. People who ask for less motion get the still render.
 */
// ponytail: all four clips stay mounted, as in the Stanley app, so they all decode at once. Mount only the visible one if memory on older phones becomes a problem.
export function StanleyCharacter() {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduceMotion) return;
    // Step forward by one to three places, so the clip always changes.
    const timer = setTimeout(() => setShown(current =>
      (current + 1 + Math.floor(Math.random() * (stanleyClips.length - 1))) % stanleyClips.length), stanleyClips[shown].ms);
    return () => clearTimeout(timer);
  }, [reduceMotion, shown]);
  if (reduceMotion) return <Image source={stanleyStill} accessible={false} resizeMode="contain" style={stanleyBox} />;
  return <View style={stanleyBox}>
    {stanleyClips.map((clip, index) => <Animated.Image key={index} source={clip.source} accessible={false} resizeMode="contain"
      style={{ position: 'absolute', width: '100%', height: '100%', opacity: index === shown ? 1 : 0,
        transitionProperty: 'opacity', transitionDuration: 500, transitionTimingFunction: 'ease-out' }} />)}
  </View>;
}

// ponytail: assumes Beeper is installed; check the Beeper account before this step once members bring their own.
export function ConnectStanley() {
  const { navigate } = useRuntime();
  const action = useAction();
  const pick = (channel: 'whatsapp' | 'telegram') => void action.run(async () => {
    await setStanleyChannel(channel);
    navigate('/creator-map', true);
  });
  return <Block className="auth-layout">
    <PageHeading eyebrow="Your account" title="Connect Stanley."
      description="Pick where Stanley messages you through Beeper." />
    <StanleyCharacter />
    <Panel className="auth-panel">
      <Block className="actions">
        <Button disabled={action.busy} onClick={() => pick('whatsapp')}>Continue with WhatsApp <ArrowRight size={17} color="#fff" aria-hidden /></Button>
        <Button disabled={action.busy} onClick={() => pick('telegram')}>Continue with Telegram <ArrowRight size={17} color="#fff" aria-hidden /></Button>
      </Block>
      <Feedback {...action} />
    </Panel>
  </Block>;
}

export function AccountEmailForm() {
  const { refresh } = useRuntime();
  return <EmailCodeForm onVerified={refresh} />;
}

export function useSignOut(onDone?: () => void) {
  const { auth, refresh, navigate, rememberInvite, clearReturnPath } = useRuntime();
  const action = useAction();
  return { action, signOut: () => action.run(async () => {
    await unwrap(auth('sign-out'));
    clearReturnPath();
    rememberInvite(null);
    refresh();
    if (onDone) onDone();
    // Back to Welcome, the signed-out home. /sign-in would open the email sheet over it unasked.
    else navigate('/', true);
  }) };
}

/** Log out, after a warning: without a recovery email or Facebook there may be no way back in to the account. */
export function useLogOut(me?: Me) {
  const { action, signOut } = useSignOut();
  return { action, logOut: async () => {
    const warning = me?.hasVerifiedEmail === false && !(await signsInWithFacebook())
      ? 'You haven’t added a recovery email, so you may not be able to sign back in to this account. Log out anyway?'
      : 'Log out of Stan Connect?';
    if (await confirmAction(warning)) await signOut();
  } };
}

export function SignOut({ onDone }: { onDone?: () => void }) {
  const { action, signOut } = useSignOut(onDone);
  return <Block>
    <Button tone="secondary" disabled={action.busy} onClick={() => void signOut()}>Sign out</Button>
    <Feedback {...action} />
  </Block>;
}

type Inspection = {
  inviter: { userId: string; displayName: string };
  circle: NonNullable<Me['circle']>;
  inspirationHandle?: string | null;
  expiresAt: string;
  profileComplete: boolean;
};

export function Invitation({ path, me }: { path: string; me: Me | undefined }) {
  const { request, signInFor, rememberInvite, navigate, accountPath, refresh, callback, startFacebookFor } = useRuntime();
  const action = useAction();
  const [inspection, setInspection] = useState<Inspection>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const [knows, setKnows] = useState(false);
  const [attributionConsent, setAttribution] = useState(false);
  const token = path.split('/')[2];
  const signedInUser = me?.userId;
  const needsEmail = me?.hasVerifiedEmail === false;
  const valid = isInvitePath(path);
  const opening = callback.phase === 'starting' || callback.phase === 'complete';
  useEffect(() => {
    if (!signedInUser || !valid || needsEmail) return;
    let active = true;
    request<Inspection>('/invites/inspect', 'POST', { token }).then(
      data => { if (active) { setInspection(data); setError(undefined); } },
      cause => { if (active) { setError(cause); setInspection(undefined); } },
    );
    return () => { active = false; };
  }, [request, signedInUser, token, valid, needsEmail, attempt]);
  const invalid = !valid || (error instanceof RequestError && ['invitation_invalid', 'forbidden', 'not_found'].includes(error.code));
  const inviterName = inspection?.inviter.displayName.trim();
  if (invalid) return <Block className="auth-layout">
    <Empty title="This invitation is unavailable" description="Check that you’re signed in with the email that received the original link. You can also apply privately.">
      <Block className="actions">{me ? <SignOut onDone={() => signInFor(path)} /> : <Button onClick={() => signInFor(path)}>Sign in</Button>}
        <Button tone="secondary" onClick={() => { rememberInvite(null); navigate('/apply'); }}>Apply to join</Button></Block>
    </Empty>
  </Block>;
  return <Block className="auth-layout">
    <PageHeading eyebrow="Personal invitation" title="There’s room at the table."
      description={inspection ? `${inviterName ? `${inviterName} invited you` : 'You’re invited'} to ${inspection.inspirationHandle
        ? `the @${inspection.inspirationHandle} Inspo Group` : inspection.circle.name}.`
        : me ? undefined : 'Connect your Instagram to view your invitation to a private Toronto creator circle.'} />
    {!me && <Panel className="auth-panel">
      <Block className="actions">
        <Button disabled={opening} onClick={() => startFacebookFor(path)}>
          {opening ? 'Opening Instagram…' : 'Continue with Instagram'} <ArrowRight size={17} color="#fff" aria-hidden />
        </Button>
        <Button tone="secondary" disabled={opening} onClick={() => signInFor(path)}>Sign in to view invitation</Button>
      </Block>
      <Feedback error={callback.phase === 'error' ? callback.message : ''} />
    </Panel>}
    {needsEmail && <Panel className="auth-panel" title="Verify your invitation address"
      description="Enter the email address that received this invitation.">
      <AccountEmailForm />
      <Button tone="ghost" onClick={() => {
        rememberInvite(null);
        navigate(accountPath(me.destination), true);
      }}>Continue without this invitation</Button>
    </Panel>}
    {me && !needsEmail && error !== undefined && <ReadError error={error} retry={() => setAttempt(value => value + 1)} />}
    {me && !needsEmail && !inspection && error === undefined && <PanelsPending panels={1} lead={false} bare />}
    {me && inspection && <Panel className="auth-panel">
      <Copy className="muted">Link expires {dateTime(inspection.expiresAt, inspection.circle.timezone)}.</Copy>
      <Block className="form">
        <Toggle checked={knows} onValueChange={checked => setKnows(checked)}>
          {inviterName ? `I know ${inviterName} personally.` : 'I know the person who invited me.'}
        </Toggle>
        <Toggle checked={attributionConsent} onValueChange={checked => setAttribution(checked)}>
          Allow this connection to be named in introductions when we both agree.
        </Toggle>
        <Button disabled={action.busy || !knows} onClick={() => {
          if (!inspection.profileComplete) {
            rememberInvite(path);
            navigate('/profile/edit');
            return;
          }
          void action.run(async () => {
            await request<Membership>('/invites/redeem', 'POST', { token, knows: true, attributionConsent });
            rememberInvite(null);
            refresh();
            navigate(accountPath('/circle'), true);
          });
        }}>{inspection.profileComplete ? inspection.inspirationHandle ? 'Join group' : 'Join circle' : 'Complete your profile'} <ArrowRight size={17} aria-hidden /></Button>
        {!inspection.profileComplete && <Copy as="small">Save your profile and choose to share your card before returning here to join.</Copy>}
        <Feedback {...action} />
      </Block>
    </Panel>}
  </Block>;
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
  if (!read.data && !read.error) return <PanelsPending />;
  const membership = read.data?.membership ?? me.membership;
  const application = read.data?.application;
  const status = membership?.status;
  const needsProfile = !me.settings?.profileComplete && (!status || status === 'profile_pending');
  const form = !needsProfile && (!status || status === 'profile_pending' || status === 'rejected' || status === 'withdrawn');
  return <Block className="narrow">
    <PageHeading eyebrow="Private application" title={statusOnly ? 'Your application.' : 'Apply to the circle.'}
      description="Tell the Toronto curators a little about your work. Creators at every stage are welcome, with no follower minimum." />
    {status && <Panel title={statuses[status][0]} description={statuses[status][1]}>
      {membership?.publicReason && <Copy>{membership.publicReason}</Copy>}
      {application && !form && <Copy className="muted">Submitted {dateTime(application.submittedAt, me.profile?.timezone)}.</Copy>}
      {status === 'admitted' && <LinkButton to="/circle">Open the circle <ArrowRight size={17} aria-hidden /></LinkButton>}
    </Panel>}
    {needsProfile && <Panel title="Start with your profile"><Copy>Tell us what you make and what you’d like to meet people for.</Copy>
      <LinkButton to="/profile/edit">Complete your profile <ArrowRight size={17} aria-hidden /></LinkButton></Panel>}
    {form && <ApplicationForm key={application?.version ?? 'new'} application={application} circleId={me.circle?.id ?? membership?.circleId}
      onDone={() => navigate('/application', true)} />}
    {membership && ['waitlisted', 'under_review', 'rejected'].includes(membership.status) && <WithdrawMembership membership={membership} />}
  </Block>;
}

function ApplicationForm({ application, circleId, onDone }: { application?: Application | null; circleId?: string; onDone: () => void }) {
  const action = useAction();
  const [validation, setValidation] = useState('');
  if (!circleId) return <Empty title="Applications aren’t open yet" description="The founding curators are setting up their Toronto circle." />;
  return <Panel title={application ? 'Update your application' : 'Tell us what you’re working on'}>
    <Form className="form" onSubmit={form => {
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
        <Input name="effortStatement" required maxLength={2000} rows={5} defaultValue={application?.effortStatement} />
      </Field>
      <Field label="Source links (optional)" hint="Up to three links, one per line. The curators can open them as references.">
        <Input name="links" rows={3} maxLength={6200} defaultValue={application?.sourceLinks.join('\n')} />
      </Field>
      <Button type="submit" disabled={action.busy}>{application ? 'Resubmit application' : 'Submit private application'}</Button>
      <Feedback busy={action.busy} success={action.success} error={validation || action.error} />
    </Form>
  </Panel>;
}

function WithdrawMembership({ membership }: { membership: Membership }) {
  const action = useAction();
  return <Disclosure className="disclosure panel" title="Withdraw application">
    <Copy>Withdrawing removes it from the review queue.</Copy>
    <Button tone="danger" disabled={action.busy} onClick={() => void action.mutate('/memberships/withdraw', 'POST',
      { circleId: membership.circleId, expectedVersion: membership.version }, 'Application withdrawn.')}>Withdraw my application</Button>
    <Feedback {...action} />
  </Disclosure>;
}

