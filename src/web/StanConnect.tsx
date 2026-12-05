'use dom';

import { Asset } from 'expo-asset';
import type { DOMProps } from 'expo/dom';
import { ArrowRight, CalendarDays, CircleDot, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import { instagramReturnPath, type InstagramStatus } from '../auth/instagramFlow';
import { ApplicationPage, InstagramReturn, Invitation, SignIn } from './Admission';
import { CuratorPage } from './Curator';
import { InstagramWelcome } from './InstagramWelcome';
import { Brand, Button, Empty, Link, Loading, NotFound, ReadError } from './Kit';
import { CirclePage, ConnectionsPage, MemberPage, ProfilePage } from './Member';
import { MatchPage, RoundPage } from './Rounds';
import { RequestError, RuntimeProvider, isInvitePath, safePath, unwrap, useRead, useRuntime, type AuthGateway, type Gateway, type Reply } from './runtime';
import './circle.css';

// Expo Metro requires static asset requires to bundle these fonts with the native DOM view.
/* eslint-disable @typescript-eslint/no-require-imports */
const fonts = [
  ['DM Sans', 400, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2')],
  ['DM Sans', 500, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2')],
  ['DM Sans', 600, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff2')],
  ['DM Sans', 700, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2')],
  ['Instrument Serif', 400, 'normal', require('@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2')],
  ['Instrument Serif', 400, 'italic', require('@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2')],
] as const;
/* eslint-enable @typescript-eslint/no-require-imports */

const fontStyles = fonts.map(([family, weight, style, asset]) => {
  const uri = JSON.stringify(Asset.fromModule(asset).uri);
  return `@font-face { font-family: '${family}'; font-weight: ${weight}; font-style: ${style}; font-display: swap; src: url(${uri}) format('woff2'); }`;
}).join('\n');

const storageKey = 'stan-connect:pending-invite';
const localRead = (key: string) => { try { return window.sessionStorage.getItem(key); } catch { return null; } };
const localWrite = (key: string, value: string | null) => {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch { /* A private browsing session can keep the invite in memory. */ }
};
const pageId = /^[0-9a-f-]{36}$/i;

type Props = {
  dom?: DOMProps;
  native: boolean;
  configured: boolean;
  nativePath: string | null;
  linkRevision: number;
  backRequest: number;
  canGoBack: (available: boolean) => Promise<void>;
  request: Gateway;
  authenticate: AuthGateway;
  openExternal: (url: string) => Promise<void>;
  instagram: InstagramStatus;
  startInstagram: (target: string | null) => Promise<void>;
  resumeInstagram: () => Promise<void>;
  cancelInstagram: () => Promise<Reply>;
  saveNativeInvite: (path: string | null) => Promise<void>;
};

export default function StanConnect({
  native, configured, nativePath, linkRevision, backRequest, canGoBack, request, authenticate, openExternal,
  instagram, startInstagram, resumeInstagram, cancelInstagram, saveNativeInvite,
}: Props) {
  const [path, setPath] = useState(() => native ? nativePath ?? '/' : safePath(window.location.pathname) ?? '/not-found');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(current => current + 1), []);
  const requestData = useCallback(<T,>(pathname: string, method = 'GET', body?: unknown, requestId?: string) =>
    unwrap<T>(request(pathname, method, body, requestId)), [request]);
  const paths = useRef<string[]>([path]);
  const pendingInvite = useRef<string | null>(isInvitePath(path) ? path : null);
  const afterSignIn = useRef<string | null>(null);
  const latestBack = useRef(backRequest);
  const latestLink = useRef(linkRevision);
  const routeRef = useRef(path);

  const navigate = useCallback((target: string, replace = false) => {
    const next = safePath(target);
    if (!next || routeRef.current === next) return;
    routeRef.current = next;
    if (!native) window.history[replace ? 'replaceState' : 'pushState'](null, '', next);
    else if (replace) paths.current[paths.current.length - 1] = next;
    else paths.current.push(next);
    setPath(next);
  }, [native]);

  useEffect(() => {
    if (native) return;
    const pop = () => {
      const next = safePath(window.location.pathname) ?? '/not-found';
      routeRef.current = next;
      setPath(next);
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [native]);

  useEffect(() => {
    if (!native || latestLink.current === linkRevision) return;
    latestLink.current = linkRevision;
    if (nativePath) {
      if (isInvitePath(nativePath)) pendingInvite.current = nativePath;
      navigate(nativePath);
    }
  }, [linkRevision, nativePath, native, navigate]);

  useEffect(() => {
    if (!native || latestBack.current === backRequest) return;
    latestBack.current = backRequest;
    if (paths.current.length > 1) {
      paths.current.pop();
      const previous = paths.current.at(-1) ?? '/';
      routeRef.current = previous;
      setPath(previous);
    }
  }, [backRequest, native]);

  useEffect(() => {
    if (native) void canGoBack(paths.current.length > 1);
  }, [native, path, canGoBack]);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    document.title = 'Stan Connect';
  }, [path]);

  const rememberInvite = useCallback((invite: string | null) => {
    const valid = invite && isInvitePath(invite) ? invite : null;
    pendingInvite.current = valid;
    if (native) void saveNativeInvite(valid).catch(() => {});
    else localWrite(storageKey, valid);
  }, [native, saveNativeInvite]);

  useEffect(() => {
    if (instagram.phase === 'returning' || instagram.phase === 'email' || instagram.phase === 'complete' ||
      (instagram.phase === 'error' && instagram.returned)) {
      if (instagram.target && isInvitePath(instagram.target)) rememberInvite(instagram.target);
      navigate(instagramReturnPath, true);
    }
  }, [instagram, navigate, rememberInvite]);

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
      auth: authenticate,
      instagram,
      startInstagramFor: (next?: string | null) => {
        const target = safePath(next) ?? returnPath() ?? invitation();
        if (target && isInvitePath(target)) rememberInvite(target);
        void startInstagram(target);
      },
      resumeInstagram,
      cancelInstagram,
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
      clearReturnPath: () => {
        afterSignIn.current = null;
        if (!native) localWrite('stan-connect:after-sign-in', null);
      },
      rememberInvite,
      invitation,
    };
  }, [authenticate, cancelInstagram, instagram, native, navigate, openExternal, rememberInvite,
    requestData, resumeInstagram, revision, refresh, startInstagram]);
  const metaReferrer = <meta name="referrer" content="no-referrer" />;

  return <RuntimeProvider value={runtime}>
    {metaReferrer}<style>{fontStyles}</style>
    <AppShell path={path} configured={configured} native={native} />
  </RuntimeProvider>;
}

const nav = [
  { label: 'Circle', path: '/circle', icon: CircleDot },
  { label: 'This round', path: '/rounds', icon: CalendarDays },
  { label: 'Connections & invites', path: '/connections', icon: UsersRound },
  { label: 'Profile', path: '/profile', icon: UserRound },
  { label: 'Curator', path: '/curator', icon: ShieldCheck },
];

function AppShell({ path, configured, native }: { path: string; configured: boolean; native: boolean }) {
  const { instagram, startInstagramFor, signInFor, navigate, revision } = useRuntime();
  const read = useRead<Me>(configured ? '/me' : null);
  const me = read.data;
  const admitted = me?.membership?.status === 'admitted';
  const inCircle = Boolean(admitted || me?.curator);
  const anon = read.error instanceof RequestError && read.error.code === 'unauthenticated';
  const publicPage = path === '/' || path === '/sign-in' || path === instagramReturnPath;
  const invite = path.startsWith('/invite/');
  const blocked = path.startsWith('/curator') ? !me?.curator :
    ['/circle', '/rounds', '/matches', '/connections'].some(base => path === base || path.startsWith(base + '/')) && !inCircle;
  // A successful sign-in or admission can already have changed access on the server.
  // Keep the destination while the matching session revision loads.
  const awaitingSession = configured && ((!me && !read.error) || (!read.current && (blocked || anon)));
  const [first, second, third, fourth] = path.split('/').slice(1);

  useEffect(() => {
    if (publicPage || invite || awaitingSession || !configured) return;
    if (anon) {
      signInFor(path);
      return;
    }
    if (me && blocked && first !== 'curator' && !second) navigate(me.destination, true);
  }, [anon, awaitingSession, blocked, configured, first, invite, me, navigate, path, publicPage, second, signInFor]);

  let screen: ReactNode;
  if (path === '/') screen = <>
    <InstagramWelcome
      onContinue={() => startInstagramFor()}
      busy={instagram.phase === 'starting'}
      error={instagram.phase === 'error' ? instagram.message : ''}
      memberDestination={me?.destination}
    />
    {!me && <footer className="site-footer"><div className="header-inner">
      <Link to="/sign-in" className="header-sign-in">Sign in with email <ArrowRight size={15} aria-hidden /></Link>
    </div></footer>}
  </>;
  else if (path === instagramReturnPath) screen = <InstagramReturn configured={configured} />;
  else if (path === '/sign-in') screen = <SignIn configured={configured} />;
  else if (invite) screen = awaitingSession ? <Loading /> : <Invitation key={`${path}:${me?.userId ?? 'guest'}`} path={path} me={me} showAppLink={!native} />;
  else if (!configured) screen = <Empty title="The circle is getting ready"
    description="Supabase Auth and the API must be configured before applications or member pages can open."><Link to="/">Back to Stan Connect</Link></Empty>;
  else if (awaitingSession || anon) screen = <Loading />;
  else if (read.error) screen = <ReadError error={read.error} retry={read.refresh} />;
  else if (!me) screen = <NotFound />;
  else if (blocked) screen = <NotFound />;
  else if (path === '/apply' || path === '/application') screen = <ApplicationPage me={me} statusOnly={path === '/application'} />;
  else if (path === '/onboarding' || path === '/profile') screen = <ProfilePage me={me} onboarding={path === '/onboarding'} />;
  else if (path === '/circle') screen = <CirclePage me={me} />;
  else if (first === 'circle' && second === 'members' && third && pageId.test(third) && !fourth) screen = <MemberPage me={me} memberId={third} />;
  else if (path === '/connections') screen = <ConnectionsPage me={me} />;
  else if (path === '/rounds') screen = <CirclePage me={me} roundOnly />;
  else if (first === 'rounds' && second && pageId.test(second) && !third) screen = <RoundPage me={me} roundId={second} />;
  else if (first === 'matches' && second && pageId.test(second) && !third) screen = <MatchPage me={me} matchId={second} />;
  else if (first === 'curator') screen = <CuratorPage route={path} me={me} />;
  else screen = <NotFound />;

  const active = (to: string) => path === to || path.startsWith(to + '/') || (to === '/rounds' && path.startsWith('/matches/'));
  return <div className={`stan-app ${path === '/' ? 'landing' : ''}`}>
    <a href="#main" className="skip-link">Skip to content</a>
    <header className="site-header">
      <div className="header-inner"><Brand />
        {path === '/' && <div className="header-location"><span /> Toronto creator circle</div>}
        {inCircle && !publicPage && !invite ? <nav aria-label="Creator circle" className="member-nav">
          {nav.filter(item => item.path !== '/curator' || me?.curator).filter(item => item.path !== '/connections' || admitted).map(({ label, path: to, icon: Icon }) =>
            <Link key={to} className="nav-item" to={to} current={active(to)}><Icon size={16} aria-hidden /> <span>{label}</span></Link>)}
        </nav> : me && !publicPage && !invite ? <nav aria-label="Your account" className="member-nav">
          <Link className="nav-item" to={me.settings?.profileComplete ? '/application' : '/onboarding'} current={['/application', '/onboarding', '/apply'].includes(path)}>
            <CircleDot size={16} aria-hidden /> Application
          </Link>
          <Link className="nav-item" to="/profile" current={path === '/profile'}><UserRound size={16} aria-hidden /> Profile</Link>
        </nav> : <div className="header-actions">
          {me ? <Link className="button secondary" to={me.destination}>My account <ArrowRight size={16} aria-hidden /></Link>
            : path !== '/sign-in' && !invite && <Link className="header-sign-in" to="/sign-in">Sign in <ArrowRight size={15} aria-hidden /></Link>}
        </div>}
      </div>
    </header>
    <main id="main" className={`main-content ${path === '/' ? 'landing-main' : ''}`} tabIndex={-1}>
      {!publicPage && me?.circle?.isDemo && <p className="feedback">Isolated test circle · synthetic data</p>}
      <ScreenBoundary key={path === instagramReturnPath ? path : `${path}:${me?.userId ?? 'guest'}`} revision={revision}>{screen}</ScreenBoundary>
    </main>
  </div>;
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
