import { router } from 'expo-router';
import { Component, createContext, useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import { authCallbackPath } from '../auth';
import { instagramReturnPath, type InstagramPurpose, type InstagramStatus } from '../auth/instagramFlow';
import { ApplicationPage, ConnectStanley, InstagramReturn, Invitation, SignIn, nativeSignInTarget } from './Admission';
import { PlacementPage } from './Placement';
import { OnboardingPage } from './Onboarding';
import { nativeHome, onboardingProgress } from './onboardingProgress';
import { CreatorMapPage } from './CreatorMap';
import { CuratorPage } from './Curator';
import { demoEnabled } from '../demoFlow';
import { DemoContext } from '../ui/BrandLockup';
import { DemoBanner } from '../ui/DemoBanner';
import { Landing, Shell } from '../ui/Shell';
import { Button, Empty, Link, NotFound, ReadError, Waiting } from '../ui/Kit';
import { HomePage, HomeScreen, InboxPage, InspoPage } from './MemberTabs';
import { MeetPage } from './Meet';
import { MeetChatPage } from './MeetChat';
import { MeetNewcomerPage } from './MeetNewcomer';
import { MeetRevealPage } from './MeetReveal';
import { CirclePage, ConnectionsPage, MemberPage, ProfileCardPage, ProfilePage } from './Member';
import { MatchPage, RoundPage } from './Rounds';
import { RequestError, RuntimeProvider, isInvitePath, safePath, unwrap, useRead, useRuntime, type AuthGateway, type CallbackStatus, type Gateway } from './runtime';
const storageKey = 'stan-connect:pending-invite';
const localRead = (key: string) => { try { return window.sessionStorage.getItem(key); } catch { return null; } };
const localWrite = (key: string, value: string | null) => {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch { /* A private browsing session can keep the invite in memory. */ }
};
const pageId = /^[0-9a-f-]{36}$/i;
export type AppNavigation = { path: string; navigate: (path: string, replace: boolean) => void };

type Props = {
  children: ReactNode;
  navigation: AppNavigation;
  native: boolean;
  configured: boolean;
  nativeSignedIn?: boolean;
  nativePath: string | null;
  linkRevision: number;
  request: Gateway;
  authenticate: AuthGateway;
  openExternal: (url: string) => Promise<void>;
  callback: CallbackStatus;
  startFacebook: () => Promise<void>;
  /** Ends a finished Facebook or email-link sign-in, with the message to show if the account didn't load. */
  settleCallback: (error?: string) => void;
  instagram: InstagramStatus;
  startInstagram: (target: string | null, purpose?: InstagramPurpose) => Promise<void>;
  startDemo?: () => void;
  resumeInstagram: () => Promise<void>;
  saveNativeInvite: (path: string | null) => Promise<void>;
};

export default function StanConnect({
  children, navigation, native, configured, nativeSignedIn, nativePath, linkRevision, request, authenticate, openExternal,
  callback, startFacebook, settleCallback, instagram, startInstagram, startDemo, resumeInstagram, saveNativeInvite,
}: Props) {
  const { path, navigate: navigateRoute } = navigation;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(current => current + 1), []);
  const revisionRef = useRef(revision);
  useLayoutEffect(() => { revisionRef.current = revision; }, [revision]);
  const recheckedFor = useRef(-1);
  const requestData = useCallback(<T,>(pathname: string, method = 'GET', body?: unknown, requestId?: string) =>
    unwrap<T>(request(pathname, method, body, requestId)).catch((cause: unknown) => {
      // A refusal can mean the account changed somewhere else, such as Reset demo on the stream viewer, which takes it
      // out of its Inspo Groups while this app still shows Meet. Reload the account once, so the app follows it.
      if (cause instanceof RequestError && cause.code === 'forbidden' && recheckedFor.current !== revisionRef.current) {
        recheckedFor.current = revisionRef.current + 1;
        refresh();
      }
      throw cause;
    }), [request, refresh]);
  const pendingInvite = useRef<string | null>(nativePath ?? (isInvitePath(path) ? path : null));
  const afterSignIn = useRef<string | null>(null);
  const latestLink = useRef(-1);
  const routeRef = useRef(path);
  useLayoutEffect(() => { routeRef.current = path; }, [path]);

  const navigate = useCallback((target: string, replace = false) => {
    const next = safePath(target);
    if (!next || routeRef.current === next) return;
    routeRef.current = next;
    navigateRoute(next, replace);
  }, [navigateRoute]);

  useEffect(() => {
    if (!native || latestLink.current === linkRevision) return;
    latestLink.current = linkRevision;
    if (nativePath) {
      if (isInvitePath(nativePath)) pendingInvite.current = nativePath;
      navigate(nativePath, linkRevision === 0);
    }
  }, [linkRevision, nativePath, native, navigate]);

  useEffect(() => {
    if (native) return;
    document.title = 'Stan CONNECT';
  }, [native]);

  const rememberInvite = useCallback((invite: string | null) => {
    const valid = invite && isInvitePath(invite) ? invite : null;
    pendingInvite.current = valid;
    if (native) void saveNativeInvite(valid).catch(() => {});
    else localWrite(storageKey, valid);
  }, [native, saveNativeInvite]);

  useEffect(() => {
    // Connecting through Meta starts in onboarding, which shows its own progress and errors.
    if (instagram.phase !== 'idle' && instagram.purpose === 'connect') return;
    if (instagram.phase === 'returning' || instagram.phase === 'complete' ||
      (instagram.phase === 'error' && instagram.returned)) {
      if (instagram.target && isInvitePath(instagram.target)) rememberInvite(instagram.target);
      navigate(instagramReturnPath, true);
    }
  }, [instagram, navigate, rememberInvite]);

  const accountPath = useCallback((destination: string) => destination === '/circle' ? '/web' : destination, []);
  const rememberReturnPath = useCallback((path: string) => {
    const target = safePath(path);
    afterSignIn.current = target;
    if (!native) localWrite('stan-connect:after-sign-in', target);
  }, [native]);

  const runtime = useMemo(() => {
    const returnPath = () => afterSignIn.current ?? (!native ? safePath(localRead('stan-connect:after-sign-in')) : null);
    const invitation = () => {
      const value = pendingInvite.current ?? (!native ? localRead(storageKey) : null);
      return value && isInvitePath(value) ? value : null;
    };
    return {
      request: requestData,
      refresh,
      navigate,
      accountPath,
      auth: authenticate,
      callback,
      startFacebookFor: (next?: string | null) => {
        const target = safePath(next);
        if (target && isInvitePath(target)) rememberInvite(target);
        else if (target) rememberReturnPath(target);
        void startFacebook();
      },
      instagram,
      startInstagramFor: (next?: string | null, purpose?: InstagramPurpose) => {
        const target = safePath(next) ?? returnPath() ?? invitation();
        if (target && isInvitePath(target)) rememberInvite(target);
        void startInstagram(target, purpose);
      },
      startDemo,
      resumeInstagram,
      openExternal: native ? openExternal : undefined,
      revision,
      signInFor: (next: string) => {
        const target = safePath(next);
        if (target && isInvitePath(target)) rememberInvite(target);
        afterSignIn.current = target;
        if (!native && target && !isInvitePath(target)) localWrite('stan-connect:after-sign-in', target);
        navigate('/sign-in');
      },
      returnPath,
      rememberReturnPath,
      clearReturnPath: () => {
        afterSignIn.current = null;
        if (!native) localWrite('stan-connect:after-sign-in', null);
      },
      rememberInvite,
      invitation,
    };
  }, [accountPath, authenticate, callback, instagram, native, navigate, openExternal, rememberInvite, rememberReturnPath,
    requestData, resumeInstagram, revision, refresh, startDemo, startFacebook, startInstagram]);

  // Set while a finished sign-in moves on from the web callback page, so the page doesn't send it to Welcome.
  const leavingCallback = useRef(false);
  // Facebook or an emailed link signed someone in. Go on to where they were headed, or their account.
  useEffect(() => {
    if (callback.phase !== 'complete') return;
    let active = true;
    requestData<Me>('/me').then(me => {
      if (!active) return;
      refresh();
      const target = runtime.returnPath() ?? runtime.invitation();
      runtime.clearReturnPath();
      leavingCallback.current = true;
      navigate(nativeSignInTarget(nativeHome(me), target), true);
      settleCallback();
    }, () => { if (active) settleCallback('Your account couldn’t be loaded. Try again.'); });
    return () => { active = false; };
  }, [callback, navigate, refresh, requestData, runtime, settleCallback]);

  // The web callback page has nothing to show once the sign-in is done with: back to Welcome, which shows any error.
  useEffect(() => {
    if (path !== authCallbackPath) leavingCallback.current = false;
    else if (!leavingCallback.current && (callback.phase === 'idle' || callback.phase === 'error')) navigate('/', true);
  }, [callback.phase, navigate, path]);
  return <RuntimeProvider value={runtime}>
    <CircleSessionProvider configured={configured} nativeSignedIn={nativeSignedIn}>
      {children}
      {demoEnabled && <DemoBanner path={path} />}
    </CircleSessionProvider>
  </RuntimeProvider>;
}

type CircleSession = {
  read: ReturnType<typeof useRead<Me>>;
  configured: boolean;
  inCircle: boolean;
  signedIn: boolean;
  anon: boolean;
};

const SessionContext = createContext<CircleSession | null>(null);

function CircleSessionProvider({ configured, nativeSignedIn, children }: {
  configured: boolean; nativeSignedIn?: boolean; children: ReactNode;
}) {
  const { navigate } = useRuntime();
  const read = useRead<Me>(configured ? '/me' : null);
  const inCircle = Boolean(read.data?.membership?.status === 'admitted' || read.data?.curator);
  const anon = read.error instanceof RequestError && read.error.code === 'unauthenticated';
  const signedIn = !anon && (nativeSignedIn ?? Boolean(read.data));
  // An account that finished onboarding and now hasn't was started over somewhere else, such as Reset demo on the
  // stream viewer. Follow it to onboarding, where the app would open next, instead of leaving pages it can't load.
  const fresh = read.current ? read.data : undefined;
  const userId = fresh?.userId;
  const onboarded = fresh ? onboardingProgress(fresh).step === 'complete' : undefined;
  const lastProgress = useRef<{ userId: string; onboarded: boolean } | null>(null);
  useEffect(() => {
    if (!userId || onboarded === undefined) return;
    const last = lastProgress.current;
    lastProgress.current = { userId, onboarded };
    if (last?.userId === userId && last.onboarded && !onboarded) navigate('/onboarding', true);
  }, [navigate, onboarded, userId]);
  return <SessionContext value={{ read, configured, inCircle, signedIn, anon }}>
    <DemoContext value={demoEnabled}>{children}</DemoContext>
  </SessionContext>;
}

export function useCircleSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('The circle session is unavailable.');
  return session;
}

export function CircleScreen({ path, back, tab, showHeader, active = true }: {
  path: string; back?: () => void; tab?: boolean; showHeader?: boolean; active?: boolean;
}) {
  const { signInFor, navigate, revision, invitation, accountPath } = useRuntime();
  const { read, configured, inCircle, signedIn, anon } = useCircleSession();
  const me = read.data;
  const showTabs = Boolean(tab && signedIn);
  // Signed-in members go straight to their account.
  const holdWelcome = configured && path === '/' && !anon;
  const homeTarget = holdWelcome && read.current && signedIn
    ? invitation() ?? (me ? nativeHome(me) : '/web') : null;
  const publicPage = path === '/' || path === '/sign-in' || path === instagramReturnPath || path === authCallbackPath;
  const invite = path.startsWith('/invite/');
  const under = (bases: string[]) => bases.some(base => path === base || path.startsWith(base + '/'));
  // A curator suspended this account, or it left: the only accounts that can't join an Inspo Group.
  const barred = me?.membership?.status === 'suspended' || me?.membership?.status === 'withdrawn';
  // Anyone signed in opens Feed and Groups, and joins an Inspo Group there by typing a creator's handle.
  // The other pages are about the people in your groups, so they open once you're in one.
  const blocked = path.startsWith('/curator') ? !me?.curator
    : under(['/feed', '/inspo']) ? barred
    : under(['/circle', '/rounds', '/matches', '/connections', '/meet', '/inbox']) && !inCircle;
  // Sign-in, admission and profile completion can change the next screen on the server.
  // Keep the destination while the matching session revision loads.
  const awaitingSession = configured && ((!me && !read.error) || (!read.current && (blocked || anon || path === '/placement')));
  const [first, second, third, fourth] = path.split('/').slice(1);

  useEffect(() => {
    if (!active) return;
    if (homeTarget) {
      navigate(homeTarget, true);
      return;
    }
    if (publicPage || invite || awaitingSession || !configured) return;
    if (anon) {
      signInFor(path);
      return;
    }
    if (me && blocked && !showTabs && first !== 'curator' && !second) navigate(accountPath(me.destination), true);
  }, [accountPath, active, anon, awaitingSession, blocked, configured, first, homeTarget, invite, me, navigate, path, publicPage, second, showTabs, signInFor]);

  let screen: ReactNode;
  let fullScreen = false;
  if (path === '/') screen = !holdWelcome ? <Landing /> : read.error ? <ReadError error={read.error} retry={read.refresh} /> : <Waiting />;
  else if (path === instagramReturnPath) {
    fullScreen = true;
    screen = <InstagramReturn me={me} />;
  }
  else if (path === authCallbackPath) {
    fullScreen = true;
    screen = <Waiting />;
  }
  else if (path === '/sign-in') screen = <SignIn configured={configured} compact />;
  else if (invite) screen = awaitingSession ? <Waiting /> : <Invitation key={`${path}:${me?.userId ?? 'guest'}`} path={path} me={me} />;
  else if (!configured) screen = <Empty title="Stan Connect is getting ready"
    description="Supabase Auth and the API must be configured before applications or member pages can open."><Link to="/">Back to Stan CONNECT</Link></Empty>;
  else if (awaitingSession || anon) screen = <Waiting />;
  else if (read.error) screen = <ReadError error={read.error} retry={read.refresh} />;
  else if (!me) screen = <NotFound />;
  else if (blocked) screen = !showTabs || first === 'curator' ? <NotFound />
    : barred ? <Empty title="This isn’t available to your account">
      <Link to={accountPath(me.destination)}>Continue to your account</Link>
    </Empty>
    : <Empty title="Join an Inspo Group first"
      description="Type a creator’s Instagram handle to join their group. This opens once you’re in one.">
      <Link to="/inspo">Join an Inspo Group</Link>
    </Empty>;
  else if (path === '/apply' || path === '/application') screen = <ApplicationPage me={me} statusOnly={path === '/application'} />;
  else if (path === '/onboarding') {
    fullScreen = true;
    screen = <OnboardingPage me={me} />;
  }
  else if (path === '/profile') {
    fullScreen = true;
    screen = <ProfileCardPage me={me} active={active} />;
  }
  else if (path === '/profile/edit') {
    screen = <ProfilePage me={me} active={active} />;
  }
  else if (path === '/connect-stanley') screen = <ConnectStanley />;
  else if (path === '/placement') {
    fullScreen = true;
    screen = <PlacementPage me={me} />;
  }
  else if (path === '/creator-map' || path === '/web') {
    fullScreen = true;
    screen = <CreatorMapPage me={me} active={active} onboarding={path === '/creator-map'} />;
  }
  else if (path === '/feed') {
    fullScreen = true;
    screen = <HomePage me={me} active={active} />;
  }
  else if (first === 'feed' && second) {
    fullScreen = true;
    screen = <HomeScreen me={me} active={active} page={path.slice('/feed/'.length)} />;
  }
  else if (path === '/inspo') {
    fullScreen = true;
    screen = <InspoPage me={me} active={active} />;
  }
  else if (path === '/inbox') screen = <InboxPage me={me} active={active} />;
  else if (path === '/meet') {
    fullScreen = true;
    screen = <MeetPage me={me} active={active} />;
  }
  else if (first === 'meet' && second === 'reveal' && third && pageId.test(third) && !fourth) {
    fullScreen = true;
    screen = <MeetRevealPage me={me} userId={third} onClose={back ?? (() => navigate('/meet', true))}
      onChat={() => router.dismissTo(`/meet/chat/${third}`)} />;
  }
  else if (first === 'meet' && second === 'newcomer' && third && pageId.test(third) && !fourth) {
    fullScreen = true;
    screen = <MeetNewcomerPage me={me} userId={third} active={active} onClose={back ?? (() => navigate('/meet', true))} />;
  }
  else if (first === 'meet' && second === 'chat' && third && pageId.test(third) && !fourth) {
    fullScreen = true;
    screen = <MeetChatPage me={me} userId={third} active={active} onBack={back ?? (() => navigate('/meet', true))} />;
  }
  else if (path === '/circle') screen = <CirclePage me={me} />;
  else if (first === 'circle' && second === 'members' && third && pageId.test(third) && !fourth) screen = <MemberPage me={me} memberId={third} />;
  else if (path === '/connections') screen = <ConnectionsPage me={me} />;
  else if (path === '/rounds') screen = <CirclePage me={me} roundOnly />;
  else if (first === 'rounds' && second && pageId.test(second) && !third) screen = <RoundPage me={me} roundId={second} />;
  else if (first === 'matches' && second && pageId.test(second) && !third) screen = <MatchPage me={me} matchId={second} />;
  else if (first === 'curator') screen = <CuratorPage route={path} me={me} />;
  else screen = <NotFound />;

  return <Shell path={path} me={me} publicPage={publicPage} invite={invite} back={back} tab={showTabs}
    showHeader={showHeader} fullScreen={fullScreen}>
    <ScreenBoundary key={path === instagramReturnPath ? path : `${path}:${me?.userId ?? 'guest'}`} revision={revision}>{screen}</ScreenBoundary>
  </Shell>;
}

class ScreenBoundary extends Component<{ children: ReactNode; revision: number }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(previous: { revision: number }) {
    if (previous.revision !== this.props.revision && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <Empty title="This page couldn’t open" description="Try reloading the current screen.">
      <Button onClick={() => this.setState({ failed: false })}>Try again</Button>
    </Empty> : this.props.children;
  }
}
