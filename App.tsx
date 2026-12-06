import { openAuthSessionAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Linking, Platform } from 'react-native';
import AppFrame from './src/ui/AppFrame';
import { api, ApiError } from './src/api';
import { authConfigured, facebookAuthorizeUrl, facebookReturn, facebookReturnPath, finishFacebook, inviteTokenFromUrl, sendAccountEmailOtp, sendOtp, signOut, subscribeAuth, verifyOtp } from './src/auth';
import { instagramFlow, readNativeInvite, writeNativeInvite } from './src/auth/instagram';
import { instagramCallback, instagramReturnPath, nativeInstagramReturn, type InstagramPurpose, type InstagramStatus } from './src/auth/instagramFlow';
import StanConnect, { type AppNavigation } from './src/circle/StanConnect';
import { apiUrl } from './src/endpoints';
import { demoEnabled, demoLink, demoPersona, demoRequest, demoSignIn, demoSignOut, enterDemo, subscribeDemo } from './src/demoFlow';
import type { AuthGateway, FacebookStatus, Gateway, Reply } from './src/circle/runtime';

const native = Platform.OS !== 'web';
const backend = authConfigured && Boolean(apiUrl);

function failure(error: unknown): Reply {
  return { error: error instanceof ApiError
    ? { code: error.code, message: error.message, status: error.status }
    : { code: 'unavailable', message: 'Stan CONNECT could not be reached. Try again.', status: 503 } };
}

const request: Gateway = async (path, method, body, requestId) => {
  try { return { data: await api<unknown>(path, method, body, requestId) }; }
  catch (error) { return failure(error); }
};

const authenticate: AuthGateway = async (action, email = '', otp = '') => {
  if (demoEnabled) {
    if (action === 'sign-out') demoSignOut();
    return { data: null };
  }
  try {
    if (action === 'send') await sendOtp(email);
    else if (action === 'verify') await verifyOtp(email, otp);
    else if (action === 'send-account-email') await sendAccountEmailOtp(email);
    else if (action === 'verify-account-email') await verifyOtp(email, otp, 'email_change');
    else await signOut();
    return { data: null };
  } catch (error) { return failure(error); }
};

const facebookMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Facebook sign-in could not be completed. Try again.';

// On the web, Supabase sends Continue with Facebook back to its return page with a code, or with what went wrong.
function facebookCallback() {
  if (native || typeof window === 'undefined') return false;
  const url = new URL(window.location.href);
  return url.pathname === facebookReturnPath && (url.searchParams.has('code') || url.searchParams.has('error'));
}

async function openExternal(url: string) {
  if (/^https?:\/\//i.test(url)) await Linking.openURL(url);
}

export default function App({ children, navigation: router }: { children: ReactNode; navigation: AppNavigation }) {
  const [nativeSignedIn, setNativeSignedIn] = useState<boolean | undefined>();
  useEffect(() => {
    if (native && authConfigured) return subscribeAuth(session => setNativeSignedIn(Boolean(session)));
  }, []);
  const demoSignedIn = Boolean(useSyncExternalStore(subscribeDemo, demoPersona, demoPersona));

  // A page that opens on Facebook's return is already finishing, so it doesn't leave before the code is read.
  const [facebook, setFacebook] = useState<FacebookStatus>(() => facebookCallback() ? { phase: 'starting' } : { phase: 'idle' });
  const openingFacebook = useRef(false);
  // A return can arrive twice on Android, from the auth session and as a link. Its code can be exchanged only once.
  const receivedFacebook = useRef<string | null>(null);
  const receiveFacebook = useCallback(async (url: string) => {
    if (receivedFacebook.current === url) return;
    receivedFacebook.current = url;
    setFacebook({ phase: 'starting' });
    try { setFacebook(await finishFacebook(url) ? { phase: 'complete' } : { phase: 'idle' }); }
    catch (error) { setFacebook({ phase: 'error', message: facebookMessage(error) }); }
  }, []);
  const settleFacebook = useCallback((message?: string) => setFacebook(message ? { phase: 'error', message } : { phase: 'idle' }), []);
  const startFacebook = useCallback(async () => {
    // The demo has no Facebook to open: Continue with Facebook signs in whoever the script is waiting for.
    if (demoEnabled) return demoSignIn();
    if (openingFacebook.current) return;
    openingFacebook.current = true;
    setFacebook({ phase: 'starting' });
    try {
      if (!native) {
        window.location.assign(await facebookAuthorizeUrl(window.location.origin + facebookReturnPath));
        return;
      }
      const result = await openAuthSessionAsync(await facebookAuthorizeUrl(facebookReturn), facebookReturn);
      if (result.type === 'success') await receiveFacebook(result.url);
      // Closing the sheet is a change of mind, as with any other sign-in. On Android the return link may still follow.
      else setFacebook(current => current.phase === 'starting' ? { phase: 'idle' } : current);
    } catch (error) {
      setFacebook({ phase: 'error', message: facebookMessage(error) });
    } finally {
      openingFacebook.current = false;
    }
  }, [receiveFacebook]);

  const [instagram, setInstagram] = useState<InstagramStatus>({ phase: 'idle' });
  const [flow] = useState(() => instagramFlow(backend && !demoEnabled, setInstagram));
  const openingInstagram = useRef(false);
  // The web attempt this page left for, so coming Back from Instagram cancels that one and not another tab's.
  const leftForInstagram = useRef<string | null>(null);
  const startDemo = useCallback(() => {
    if (openingInstagram.current) return;
    setInstagram({ phase: 'idle' });
    enterDemo();
  }, []);
  const nativeInviteWrites = useRef(Promise.resolve());
  const saveNativeInvite = useCallback((path: string | null) => {
    const saved = nativeInviteWrites.current.then(() => writeNativeInvite(path));
    nativeInviteWrites.current = saved.catch(() => {});
    return saved;
  }, []);

  const startInstagram = useCallback(async (target: string | null, purpose: InstagramPurpose = 'login') => {
    // The demo has no Instagram to open: Continue with Instagram signs in whoever the script is waiting for.
    if (demoEnabled) return demoSignIn();
    if (openingInstagram.current) return;
    openingInstagram.current = true;
    try {
      const attempt = await flow.begin(target, purpose);
      if (!attempt) return;
      try {
        if (!native) {
          leftForInstagram.current = attempt.verifier;
          window.location.assign(attempt.authorizeUrl);
          return;
        }
        const result = await openAuthSessionAsync(attempt.authorizeUrl, nativeInstagramReturn);
        const callback = result.type === 'success' ? instagramCallback(result.url) : null;
        if (callback) {
          await flow.receive(callback);
        } else if (Platform.OS === 'android' && result.type === 'dismiss') {
          // On Android this also fires when the app resumes ahead of the Linking event.
          await flow.closed(attempt.verifier, 'interrupted');
        } else await flow.closed(attempt.verifier, result.type === 'success' ? 'failed' : 'cancelled');
      } catch {
        await flow.closed(attempt.verifier, 'failed');
      }
    } finally {
      openingInstagram.current = false;
    }
  }, [flow]);
  const resumeInstagram = useCallback(async () => { await flow.resume(true); }, [flow]);

  const [navigation, setNavigation] = useState<{ uri: string | null; revision: number; ready: boolean }>({
    uri: null, revision: 0, ready: !native,
  });
  useEffect(() => {
    if (!native) {
      const open = () => {
        if (facebookCallback()) void receiveFacebook(window.location.href);
        const callback = instagramCallback(window.location.href, window.location.origin);
        const left = leftForInstagram.current;
        leftForInstagram.current = null;
        if (callback) {
          void flow.receive(callback, () => {
            if (window.location.pathname === instagramReturnPath && (window.location.hash || window.location.search)) {
              window.history.replaceState(window.history.state, '', instagramReturnPath);
            }
          });
        } else if (left) void flow.closed(left);
        // Any other page leaves an unfinished attempt alone: it may be another tab's, still at Instagram while someone
        // logs in, and it expires by itself. One that already has its ticket finishes here.
        else void flow.resume(false);
      };
      const restorePage = (event: PageTransitionEvent) => {
        if (!event.persisted) return;
        // Back from Facebook's page restores this one as it was left, still opening Facebook.
        setFacebook(current => current.phase === 'starting' ? { phase: 'idle' } : current);
        open();
      };
      open();
      window.addEventListener('pageshow', restorePage);
      return () => window.removeEventListener('pageshow', restorePage);
    }
    let active = true;
    let receivedLink = false;
    let receivedCallback = false;
    const open = (url: string | null | undefined) => {
      if (!active || !url) return false;
      if (demoEnabled) return demoLink(url);
      if (url.startsWith(`${facebookReturn}?`) || url.startsWith(`${facebookReturn}#`)) {
        void receiveFacebook(url);
        return true;
      }
      const callback = instagramCallback(url);
      if (callback) {
        receivedCallback = true;
        void flow.receive(callback);
        return true;
      }
      const token = inviteTokenFromUrl(url);
      if (!token) return false;
      const uri = `/invite/${token}`;
      void saveNativeInvite(uri).catch(() => {});
      setNavigation(current => ({ uri, revision: current.revision + 1, ready: true }));
      return true;
    };
    const link = Linking.addEventListener('url', event => { receivedLink = open(event.url) || receivedLink; });
    void Promise.all([Linking.getInitialURL().catch(() => null), readNativeInvite().catch(() => null)]).then(([url, savedInvite]) => {
      if (!active) return;
      if (!receivedLink) open(url);
      if (!receivedCallback) void flow.resume();
      setNavigation(current => current.ready ? current : { uri: savedInvite, revision: 0, ready: true });
    });
    return () => { active = false; link.remove(); };
  }, [flow, receiveFacebook, saveNativeInvite]);
  return (
    <AppFrame>
      {navigation.ready && <StanConnect
        key={demoEnabled ? 'test' : 'live'}
        navigation={router}
        native={native}
        configured={demoEnabled || backend}
        nativeSignedIn={demoEnabled ? demoSignedIn : nativeSignedIn}
        nativePath={navigation.uri}
        linkRevision={navigation.revision}
        request={demoEnabled ? demoRequest : request}
        authenticate={authenticate}
        openExternal={openExternal}
        facebook={facebook}
        startFacebook={startFacebook}
        settleFacebook={settleFacebook}
        instagram={instagram}
        startInstagram={startInstagram}
        startDemo={!demoEnabled ? startDemo : undefined}
        resumeInstagram={resumeInstagram}
        saveNativeInvite={saveNativeInvite}
      >{children}</StanConnect>}
    </AppFrame>
  );
}
