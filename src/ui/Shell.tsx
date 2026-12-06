import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { Asset } from 'expo-asset';
import { ArrowRight, CalendarDays, CircleDot, Network, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import type { Me } from '../../web/lib/contracts/member';
import { useRuntime } from '../circle/runtime';
import { InstagramWelcome } from '../web/InstagramWelcome';
import { Brand, Link } from './Kit';
import '../web/circle.css';

// Metro uses static asset requires to bundle these fonts for web.
/* eslint-disable @typescript-eslint/no-require-imports */
const fonts = [
  ['PlusJakartaSans_800ExtraBold', 400, 'normal', PlusJakartaSans_800ExtraBold, 'truetype'],
  ['DM Sans', 400, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2')],
  ['DM Sans', 500, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2')],
  ['DM Sans', 600, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff2')],
  ['DM Sans', 700, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2')],
  ['Instrument Serif', 400, 'normal', require('@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2')],
  ['Instrument Serif', 400, 'italic', require('@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2')],
] as const;
/* eslint-enable @typescript-eslint/no-require-imports */

const fontStyles = fonts.map(([family, weight, style, asset, format = 'woff2']) => {
  const uri = JSON.stringify(Asset.fromModule(asset).uri);
  return `@font-face { font-family: '${family}'; font-weight: ${weight}; font-style: ${style}; font-display: swap; src: url(${uri}) format('${format}'); }`;
}).join('\n');

export type ShellProps = {
  path: string; me?: Me; publicPage: boolean; invite: boolean; tab?: boolean; showHeader?: boolean;
  back?: () => void; fullScreen?: boolean; children: ReactNode;
};

export function Landing({ me }: { me?: Me }) {
  const { instagram, startInstagramFor, navigate, accountPath } = useRuntime();
  return <>
    {/* A signed-in member whose Instagram is already connected goes straight to their account. */}
    <InstagramWelcome onContinue={() => me?.instagramHandle ? navigate(accountPath(me.destination)) : startInstagramFor()} busy={instagram.phase === 'starting'}
      error={instagram.phase === 'error' ? instagram.message : ''} memberDestination={me?.destination} />
    {!me && <footer className="site-footer"><div className="header-inner">
      <EmailSignInButton />
    </div></footer>}
  </>;
}

function EmailSignInButton() {
  const { navigate, startDemo } = useRuntime();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const cancel = () => { clearTimeout(timer.current); timer.current = undefined; };
  const begin = () => {
    cancel();
    held.current = false;
    if (startDemo) timer.current = setTimeout(() => {
      held.current = true;
      startDemo();
    }, 2000);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return <button type="button" className="header-sign-in email-sign-in"
    onPointerDown={event => { if (event.button === 0) begin(); }}
    onPointerMove={event => {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) cancel();
    }}
    onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onBlur={cancel}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) begin();
    }}
    onKeyUp={event => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      cancel();
      if (!held.current) navigate('/sign-in');
    }}
    onClick={() => { if (!held.current) navigate('/sign-in'); }}>
    Sign in with email <ArrowRight size={15} aria-hidden />
  </button>;
}

const nav = [
  { label: 'Circle', path: '/circle', icon: CircleDot },
  { label: 'Web', path: '/web', icon: Network },
  { label: 'This round', path: '/rounds', icon: CalendarDays },
  { label: 'Connections & invites', path: '/connections', icon: UsersRound },
  { label: 'Profile', path: '/profile', icon: UserRound },
  { label: 'Curator', path: '/curator', icon: ShieldCheck },
];

export function Shell({ path, me, publicPage, invite, fullScreen, children }: ShellProps) {
  const admitted = me?.membership?.status === 'admitted';
  const inCircle = Boolean(admitted || me?.curator);
  const placement = me?.destination === '/placement';
  const active = (to: string) => path === to || path.startsWith(to + '/') || (to === '/rounds' && path.startsWith('/matches/'));
  return <div className={`stan-app ${path === '/' ? 'landing' : ''}${fullScreen ? ' full-screen-app' : ''}`}>
    <meta name="referrer" content="no-referrer" /><style>{fontStyles}</style>
    <a href="#main" className="skip-link">Skip to content</a>
    <header className="site-header">
      <div className="header-inner"><Brand />
        {path === '/creator-map' ? null : inCircle && !publicPage && !invite ? <nav aria-label="Creator circle" className="member-nav">
          {nav.filter(item => item.path !== '/curator' || me?.curator).filter(item => item.path !== '/connections' || admitted).map(({ label, path: to, icon: Icon }) =>
            <Link key={to} className="nav-item" to={to} current={active(to)}><Icon size={16} aria-hidden /> <span>{to === '/circle' && me?.membership?.inspirationHandle ? 'Group' : label}</span></Link>)}
        </nav> : me && !publicPage && !invite ? <nav aria-label="Your account" className="member-nav">
          <Link className="nav-item" to={me.destination} current={placement ? path === '/placement' : ['/application', '/onboarding', '/apply'].includes(path)}>
            <CircleDot size={16} aria-hidden /> {placement ? 'Find a group' : 'Application'}
          </Link>
          <Link className="nav-item" to="/profile" current={path === '/profile'}><UserRound size={16} aria-hidden /> Profile</Link>
        </nav> : <div className="header-actions">
          {me ? <Link className="button secondary" to={me.destination}>My account <ArrowRight size={16} aria-hidden /></Link>
            : path !== '/sign-in' && !invite && <Link className="header-sign-in" to="/sign-in">Sign in <ArrowRight size={15} aria-hidden /></Link>}
        </div>}
      </div>
    </header>
    <main id="main" className={`main-content ${path === '/' ? 'landing-main' : ''}${fullScreen ? ' full-screen-main' : ''}`} tabIndex={-1}>
      {children}
    </main>
  </div>;
}
