import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../circle/StanConnect';

export default function InspoRoute() {
  return <CircleScreen path="/inspo" tab active={useIsFocused()} />;
}
