import { useIsFocused } from 'expo-router/react-navigation';
import { facebookReturnPath } from '../../auth';
import { CircleScreen } from '../../circle/StanConnect';

/** Facebook sign-in comes back here on the web while the app finishes signing in. */
export default function FacebookReturnRoute() {
  return useIsFocused() ? <CircleScreen path={facebookReturnPath} /> : null;
}
