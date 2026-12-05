import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../circle/StanConnect';

export default function MeetRoute() {
  return <CircleScreen path="/meet" tab active={useIsFocused()} />;
}
