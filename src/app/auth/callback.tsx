import { useIsFocused } from 'expo-router/react-navigation';
import { authCallbackPath } from '../../auth';
import { CircleScreen } from '../../circle/StanConnect';

/** Facebook sign-in and emailed sign-in links come back here on the web while the app finishes signing in. */
export default function AuthCallbackRoute() {
  return useIsFocused() ? <CircleScreen path={authCallbackPath} /> : null;
}
