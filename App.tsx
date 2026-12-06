import { openAuthSessionAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Linking, Platform } from 'react-native';
import AppFrame from './src/ui/AppFrame';
import { api, ApiError } from './src/api';
import { authConfigured, inviteTokenFromUrl, sendAccountEmailOtp, sendOtp, signOut, subscribeAuth, verifyOtp } from './src/auth';
import { instagramFlow, readNativeInvite, writeNativeInvite } from './src/auth/instagram';
import { instagramCallback, instagramReturnPath, nativeInstagramReturn, type InstagramPurpose, type InstagramStatus } from './src/auth/instagramFlow';
import StanConnect, { type AppNavigation } from './src/circle/StanConnect';
import { apiUrl } from './src/endpoints';
import { demoEnabled, demoLink, demoPersona, demoRequest, demoSignIn, demoSignOut, enterDemo, subscribeDemo } from './src/demoFlow';
import type { AuthGateway, Gateway, Reply } from './src/circle/runtime';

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

async function openExternal(url: string) {
  if (/^https?:\/\//i.test(url)) await Linking.openURL(url);
}

export default function App({ children, navigation: router }: { children: ReactNode; navigation: AppNavigation }) {
  const [nativeSignedIn, setNativeSignedIn] = useState<boolean | undefined>();
  useEffect(() => {
    if (native && authConfigured) return subscribeAuth(session => setNativeSignedIn(Boolean(session)));
  }, []);
  const demoSignedIn = Boolean(useSyncExternalStore(subscribeDemo, demoPersona, demoPersona));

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
      const restorePage = (event: PageTransitionEvent) => { if (event.persisted) open(); };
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
  }, [flow, saveNativeInvite]);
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
        instagram={instagram}
        startInstagram={startInstagram}
        startDemo={!demoEnabled ? startDemo : undefined}
        resumeInstagram={resumeInstagram}
        saveNativeInvite={saveNativeInvite}
      >{children}</StanConnect>}
    </AppFrame>
  );
}
