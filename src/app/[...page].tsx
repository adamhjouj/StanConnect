import { router, useCanGoBack, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../circle/StanConnect';

export default function CircleRoute() {
  const { page } = useLocalSearchParams<{ page: string[] }>();
  const canGoBack = useCanGoBack();
  const focused = useIsFocused();
  if (!focused) return null;
  return <CircleScreen path={`/${page?.join('/') ?? 'not-found'}`} back={canGoBack ? router.back : undefined} />;
}
