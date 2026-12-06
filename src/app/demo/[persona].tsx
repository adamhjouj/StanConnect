import { useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../circle/StanConnect';

export default function DemoRoute() {
  const { persona } = useLocalSearchParams<{ persona: string }>();
  const active = useIsFocused();
  const demo = persona === 'leon' || persona === 'parth' || persona === 'reset';
  return active ? <CircleScreen path={demo ? '/' : '/not-found'} /> : null;
}
