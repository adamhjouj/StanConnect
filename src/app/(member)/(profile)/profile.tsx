import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../circle/StanConnect';

export default function ProfileRoute() {
  return <CircleScreen path="/profile" tab active={useIsFocused()} />;
}
