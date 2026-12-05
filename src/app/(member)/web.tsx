import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../circle/StanConnect';

export default function WebRoute() {
  return <CircleScreen path="/web" tab active={useIsFocused()} />;
}
