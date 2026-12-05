import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../circle/StanConnect';

export default function InboxRoute() {
  return <CircleScreen path="/inbox" tab active={useIsFocused()} />;
}
