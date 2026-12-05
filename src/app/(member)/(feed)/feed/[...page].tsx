import { useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../../circle/StanConnect';

export default function HomeRoute() {
  const { page } = useLocalSearchParams<{ page: string[] }>();
  return <CircleScreen path={`/feed/${page?.join('/') ?? ''}`} active={useIsFocused()} tab />;
}
