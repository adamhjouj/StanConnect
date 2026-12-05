import { useIsFocused } from 'expo-router/react-navigation';
import { instagramReturnPath } from '../../auth/instagramFlow';
import { CircleScreen } from '../../circle/StanConnect';

export default function InstagramReturnRoute() {
  return useIsFocused() ? <CircleScreen path={instagramReturnPath} /> : null;
}
