import { router, useCanGoBack } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../circle/StanConnect';

export default function ProfileRoute() {
  const canGoBack = useCanGoBack();
  return <CircleScreen path="/profile" tab active={useIsFocused()} back={canGoBack ? router.back : undefined} />;
}
