import { router, useCanGoBack, useLocalSearchParams } from 'expo-router';
import { useIsFocused, useNavigationState } from 'expo-router/react-navigation';
import { CircleScreen, useCircleSession } from '../circle/StanConnect';

export default function CircleRoute() {
  const { page } = useLocalSearchParams<{ page: string[] }>();
  const canGoBack = useCanGoBack();
  const focused = useIsFocused();
  const signedIn = Boolean(useCircleSession().read.data);
  // Welcome sends signed-in people straight back here, so it is not somewhere they can go back to.
  const backToWelcome = useNavigationState(state => state.routes[state.index - 1]?.name === 'index');
  if (!focused) return null;
  return <CircleScreen path={`/${page?.join('/') ?? 'not-found'}`} back={canGoBack && !(signedIn && backToWelcome) ? router.back : undefined} />;
}
