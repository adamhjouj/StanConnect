import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../../circle/StanConnect';

export default function FeedRoute() {
  return <CircleScreen path="/feed" tab active={useIsFocused()} />;
}
