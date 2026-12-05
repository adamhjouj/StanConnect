import { StatusBar } from 'expo-status-bar';
import { openAuthSessionAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError } from './src/api';
import { authConfigured, inviteTokenFromUrl, sendOtp, signOut, verifyOtp } from './src/auth';
import { instagramFlow, readNativeInvite, writeNativeInvite } from './src/auth/instagram';
import { instagramCallback, instagramReturnPath, nativeInstagramReturn, type InstagramStatus } from './src/auth/instagramFlow';
import StanConnect from './src/web/StanConnect';
import type { AuthGateway, Gateway, Reply } from './src/web/runtime';

const native = Platform.OS !== 'web';
const configured = authConfigured && Boolean(process.env.EXPO_PUBLIC_STANCONNECT_API_URL);

function failure(error: unknown): Reply {
  return { error: error instanceof ApiError
    ? { code: error.code, message: error.message, status: error.status }
    : { code: 'unavailable', message: 'Stan Connect could not be reached. Try again.', status: 503 } };
}

const request: Gateway = async (path, method, body, requestId) => {
  try { return { data: await api<unknown>(path, method, body, requestId) }; }
  catch (error) { return failure(error); }
};

const authenticate: AuthGateway = async (action, email = '', otp = '') => {
  try {
    if (action === 'send' || action === 'send-instagram-email') await sendOtp(email, action === 'send-instagram-email');
    else if (action === 'verify') await verifyOtp(email, otp);
    else await signOut();
    return { data: null };
  } catch (error) { return failure(error); }
};

async function openExternal(url: string) {
  if (/^https?:\/\//i.test(url)) await Linking.openURL(url);
}

export default function App() {
  const [instagram, setInstagram] = useState<InstagramStatus>({ phase: 'idle' });
  const [flow] = useState(() => instagramFlow(configured, setInstagram));
  const openingInstagram = useRef(false);
  const nativeInviteWrites = useRef(Promise.resolve());
  const saveNativeInvite = useCallback((path: string | null) => {
    const saved = nativeInviteWrites.current.then(() => writeNativeInvite(path));
    nativeInviteWrites.current = saved.catch(() => {});
    return saved;
  }, []);

  const startInstagram = useCallback(async (target: string | null) => {
    if (openingInstagram.current) return;
    openingInstagram.current = true;
    try {
      const attempt = await flow.begin(target);
      if (!attempt) return;
      try {
        if (!native) {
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
  const cancelInstagram = useCallback(async () => {
    try { await flow.abandon(); return { data: null }; }
    catch (error) { return failure(error); }
  }, [flow]);

  const [navigation, setNavigation] = useState<{ uri: string | null; revision: number; ready: boolean }>({
    uri: null, revision: 0, ready: !native,
  });
  useEffect(() => {
    if (!native) {
      const open = () => {
        const callback = instagramCallback(window.location.href, window.location.origin);
        if (callback) {
          void flow.receive(callback, () => {
            if (window.location.pathname === instagramReturnPath && (window.location.hash || window.location.search)) {
              window.history.replaceState(window.history.state, '', instagramReturnPath);
            }
          });
        } else void flow.resume(false, true);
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
  const [backRequest, setBackRequest] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  const updateCanGoBack = useCallback(async (available: boolean) => {
    setCanGoBack(available);
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack) return false;
      setBackRequest(current => current + 1);
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.root}>
        {navigation.ready && <StanConnect
          dom={native ? {
            style: styles.root,
            contentInsetAdjustmentBehavior: 'never',
            allowsLinkPreview: false,
            bounces: false,
            allowsBackForwardNavigationGestures: true,
          } : undefined}
          native={native}
          configured={configured}
          nativePath={navigation.uri}
          linkRevision={navigation.revision}
          backRequest={backRequest}
          canGoBack={updateCanGoBack}
          request={request}
          authenticate={authenticate}
          openExternal={openExternal}
          instagram={instagram}
          startInstagram={startInstagram}
          resumeInstagram={resumeInstagram}
          cancelInstagram={cancelInstagram}
          saveNativeInvite={saveNativeInvite}
        />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f7f4ec' },
});
