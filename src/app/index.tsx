import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../circle/StanConnect';

export default function HomeRoute() {
  return useIsFocused() ? <CircleScreen path="/" /> : null;
}
