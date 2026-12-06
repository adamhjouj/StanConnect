import { Component, createContext, useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import { instagramReturnPath, type InstagramPurpose, type InstagramStatus } from '../auth/instagramFlow';
import { ApplicationPage, ConnectStanley, InstagramReturn, Invitation, SignIn } from './Admission';
import { PlacementPage } from './Placement';
import { OnboardingPage } from './Onboarding';
import { nativeHome } from './onboardingProgress';
import { CreatorMapPage } from './CreatorMap';
import { CuratorPage } from './Curator';
import { demoEnabled } from '../demoFlow';
import { DemoContext } from '../ui/BrandLockup';
import { DemoBanner } from '../ui/DemoBanner';
import { Landing, Shell } from '../ui/Shell';
import { Button, Empty, Link, Loading, NotFound, ReadError } from '../ui/Kit';
import { HomePage, HomeScreen, InboxPage, InspoPage } from './MemberTabs';
import { MeetPage } from './Meet';
import { MeetRevealPage } from './MeetReveal';
import { CirclePage, ConnectionsPage, MemberPage, ProfileCardPage, ProfilePage } from './Member';
import { MatchPage, RoundPage } from './Rounds';
import { RequestError, RuntimeProvider, isInvitePath, safePath, unwrap, useRead, useRuntime, type AuthGateway, type Gateway } from './runtime';
const storageKey = 'stan-connect:pending-invite';
const localRead = (key: string) => { try { return window.sessionStorage.getItem(key); } catch { return null; } };
const localWrite = (key: string, value: string | null) => {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch { /* A private browsing session can keep the invite in memory. */ }
};
const pageId = /^[0-9a-f-]{36}$/i;
const locationChange = 'stan-connect:location-change';
const rootLocation = () => '/';
const noLocationSubscription = () => () => {};

function subscribeToLocation(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', listener);
  window.addEventListener(locationChange, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(locationChange, listener);
  };
}

function webLocation() {
  if (typeof window === 'undefined' || !window.location) return '/';
  // Hand-over links show the landing page until the user explicitly enters test mode.
  if (/^\/demo\/(leon|parth|reset)\/?$/.test(window.location.pathname)) return '/';
  return safePath(window.location.pathname) ?? '/not-found';
}

export type NativeNavigation = { path: string; navigate: (path: string, replace: boolean) => void };

type Props = {
  children?: ReactNode;
  navigation?: NativeNavigation;
  native: boolean;
  configured: boolean;
  nativeSignedIn?: boolean;
  nativePath: string | null;
  linkRevision: number;
  request: Gateway;
  authenticate: AuthGateway;
  openExternal: (url: string) => Promise<void>;
  instagram: InstagramStatus;
  startInstagram: (target: string | null, purpose?: InstagramPurpose) => Promise<void>;
  startDemo?: () => void;
  resumeInstagram: () => Promise<void>;
  saveNativeInvite: (path: string | null) => Promise<void>;
};

export default function StanConnect({
  children, navigation, native, configured, nativeSignedIn, nativePath, linkRevision, request, authenticate, openExternal,
  instagram, startInstagram, startDemo, resumeInstagram, saveNativeInvite,
}: Props) {
  const webPath = useSyncExternalStore(native ? noLocationSubscription : subscribeToLocation, native ? rootLocation : webLocation, rootLocation);
  const path = navigation?.path ?? webPath;
  const nativeNavigate = navigation?.navigate;
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(current => current + 1), []);
  const requestData = useCallback(<T,>(pathname: string, method = 'GET', body?: unknown, requestId?: string) =>
    unwrap<T>(request(pathname, method, body, requestId)), [request]);
  const pendingInvite = useRef<string | null>(nativePath ?? (isInvitePath(path) ? path : null));
  const afterSignIn = useRef<string | null>(null);
  const latestLink = useRef(-1);
  const routeRef = useRef(path);
  useLayoutEffect(() => { routeRef.current = path; }, [path]);

  const navigate = useCallback((target: string, replace = false) => {
    const next = safePath(target);
    if (!next || routeRef.current === next) return;
    routeRef.current = next;
    if (nativeNavigate) {
      nativeNavigate(next, replace);
    } else if (!native) {
      window.history[replace ? 'replaceState' : 'pushState'](null, '', next);
      window.dispatchEvent(new Event(locationChange));
    }
  }, [native, nativeNavigate]);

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
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    document.title = 'Stan CONNECT';
  }, [native, path]);

  const rememberInvite = useCallback((invite: string | null) => {
    const valid = invite && isInvitePath(invite) ? invite : null;
    pendingInvite.current = valid;
    if (native) void saveNativeInvite(valid).catch(() => {});
    else localWrite(storageKey, valid);
  }, [native, saveNativeInvite]);

  useEffect(() => {
    // Connecting through Meta starts in onboarding, which shows its own progress and errors.
    if (instagram.phase !== 'idle' && instagram.purpose === 'connect' && native) return;
    if (instagram.phase === 'returning' || instagram.phase === 'complete' ||
      (instagram.phase === 'error' && instagram.returned)) {
      if (instagram.target && isInvitePath(instagram.target)) rememberInvite(instagram.target);
      navigate(instagramReturnPath, true);
    }
  }, [instagram, native, navigate, rememberInvite]);

  const accountPath = useCallback((destination: string) => native && destination === '/circle' ? '/web' : destination, [native]);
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
  }, [accountPath, authenticate, instagram, native, navigate, openExternal, rememberInvite, rememberReturnPath,
    requestData, resumeInstagram, revision, refresh, startDemo, startInstagram]);
  return <RuntimeProvider value={runtime}>
    <CircleSessionProvider configured={configured} native={native} nativeSignedIn={nativeSignedIn}>
      {children ?? <CircleScreen path={path} />}
      {demoEnabled && <DemoBanner path={path} />}
    </CircleSessionProvider>
  </RuntimeProvider>;
}

type CircleSession = {
  read: ReturnType<typeof useRead<Me>>;
  configured: boolean;
  native: boolean;
  inCircle: boolean;
  signedIn: boolean;
  anon: boolean;
};

const SessionContext = createContext<CircleSession | null>(null);

function CircleSessionProvider({ configured, native, nativeSignedIn, children }: {
  configured: boolean; native: boolean; nativeSignedIn?: boolean; children: ReactNode;
}) {
  const read = useRead<Me>(configured ? '/me' : null);
  const inCircle = Boolean(read.data?.membership?.status === 'admitted' || read.data?.curator);
  const anon = read.error instanceof RequestError && read.error.code === 'unauthenticated';
  const signedIn = !anon && (nativeSignedIn ?? Boolean(read.data));
  return <SessionContext value={{ read, configured, native, inCircle, signedIn, anon }}>
    <DemoContext value={!!read.data?.circle?.isDemo}>{children}</DemoContext>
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
  const { read, configured, native, inCircle, signedIn, anon } = useCircleSession();
  const me = read.data;
  // The demo script runs in a browser too, so there the web build opens the phone's onboarding and Meet.
  const phone = native || demoEnabled;
  const showTabs = Boolean(tab && signedIn);
  // On a phone, Welcome is only for people who are signed out. Anyone signed in goes straight to their account.
  const holdWelcome = native && configured && path === '/' && !anon;
  const homeTarget = holdWelcome && read.current && signedIn
    ? invitation() ?? (me ? nativeHome(me) : '/web') : null;
  const publicPage = path === '/' || path === '/sign-in' || path === instagramReturnPath;
  const invite = path.startsWith('/invite/');
  const blocked = path.startsWith('/curator') ? !me?.curator :
    (['/circle', '/rounds', '/matches', '/connections', '/feed', '/inspo', '/meet', '/inbox', ...(!native ? ['/web'] : [])]
      .some(base => path === base || path.startsWith(base + '/'))) && !inCircle;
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
  if (path === '/') screen = !holdWelcome ? <Landing me={me} /> : read.error ? <ReadError error={read.error} retry={read.refresh} /> : <Loading />;
  else if (path === instagramReturnPath) {
    // On a phone Connect your Instagram draws its own CONNECT bar.
    fullScreen = native;
    screen = <InstagramReturn me={me} />;
  }
  else if (path === '/sign-in') screen = <SignIn configured={configured} compact={native} />;
  else if (invite) screen = awaitingSession ? <Loading /> : <Invitation key={`${path}:${me?.userId ?? 'guest'}`} path={path} me={me} showAppLink={!native} />;
  else if (!configured) screen = <Empty title="The circle is getting ready"
    description="Supabase Auth and the API must be configured before applications or member pages can open."><Link to="/">Back to Stan CONNECT</Link></Empty>;
  else if (awaitingSession || anon) screen = <Loading />;
  else if (read.error) screen = <ReadError error={read.error} retry={read.refresh} />;
  else if (!me) screen = <NotFound />;
  else if (blocked) screen = showTabs && first !== 'curator' ? <Empty title="Available to circle members"
    description="Finish joining the circle to unlock this area.">
    <Link to={accountPath(me.destination)}>Continue to your account</Link>
  </Empty> : <NotFound />;
  else if (path === '/apply' || path === '/application') screen = <ApplicationPage me={me} statusOnly={path === '/application'} />;
  else if (phone && path === '/onboarding') {
    fullScreen = true;
    screen = <OnboardingPage me={me} />;
  }
  else if (native && path === '/profile') {
    fullScreen = true;
    screen = <ProfileCardPage me={me} active={active} />;
  }
  else if (path === '/onboarding' || path === '/profile' || (native && path === '/profile/edit')) {
    screen = <ProfilePage me={me} onboarding={path === '/onboarding'} active={active} />;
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
  else if (native && path === '/feed') {
    fullScreen = true;
    screen = <HomePage me={me} active={active} />;
  }
  else if (native && first === 'feed' && second) {
    fullScreen = true;
    screen = <HomeScreen me={me} active={active} page={path.slice('/feed/'.length)} />;
  }
  else if (native && path === '/inspo') screen = <InspoPage me={me} active={active} />;
  else if (native && path === '/inbox') screen = <InboxPage me={me} active={active} />;
  else if (phone && path === '/meet') screen = <MeetPage me={me} active={active} />;
  else if (phone && first === 'meet' && second === 'reveal' && third && pageId.test(third) && !fourth && (back || !native)) {
    fullScreen = true;
    screen = <MeetRevealPage userId={third} onClose={back ?? (() => navigate('/meet', true))} />;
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
