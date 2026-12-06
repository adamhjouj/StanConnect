import Constants from 'expo-constants';
import { Platform } from 'react-native';

const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])$/i;
const loopbackUrl = /^(https?:\/\/)(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i;

// The host a development build loads Metro from, such as `laptopsilicon` or a LAN address. Tunnels have no port and are skipped.
const metroHost = __DEV__ && Platform.OS !== 'web'
  ? /^([^/:[\]]+|\[[^\]]+\]):\d+$/.exec(Constants.expoConfig?.hostUri ?? '')?.[1]
  : undefined;

/**
 * Local services are configured as 127.0.0.1, which on a phone is the phone itself.
 * A development build sends them to the machine Metro runs on instead.
 */
function reachable(value: string | undefined) {
  const url = value?.trim().replace(/\/+$/, '');
  if (!url) return undefined;
  // The HTTPS web development proxy serves local API and Auth requests on the same origin as Metro.
  if (__DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' &&
    window.location.protocol === 'https:' && window.location.origin === process.env.EXPO_PUBLIC_STANCONNECT_DEV_WEB_ORIGIN &&
    loopbackUrl.test(url)) {
    return window.location.origin;
  }
  return metroHost && !loopbackHost.test(metroHost) ? url.replace(loopbackUrl, `$1${metroHost}`) : url;
}

export const apiUrl = reachable(process.env.EXPO_PUBLIC_STANCONNECT_API_URL);
export const supabaseUrl = reachable(process.env.EXPO_PUBLIC_SUPABASE_URL);
