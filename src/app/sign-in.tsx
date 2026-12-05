import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../circle/StanConnect';

export default function SignInRoute() {
  return useIsFocused() ? <CircleScreen path="/sign-in" /> : null;
}
