import { router, usePathname } from 'expo-router';
import { useIsFocused, useNavigationState } from 'expo-router/react-navigation';
import { CircleScreen } from './StanConnect';

export default function MemberRoute() {
  const path = usePathname();
  const focused = useIsFocused();
  const hasPreviousScreen = useNavigationState(state => state.index > 0);
  return focused ? <CircleScreen path={path} tab back={hasPreviousScreen ? router.back : undefined} showHeader /> : null;
}
