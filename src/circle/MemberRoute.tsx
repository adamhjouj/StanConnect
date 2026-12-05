import { router, usePathname } from 'expo-router';
import { useIsFocused, useNavigationState } from 'expo-router/react-navigation';
import { useState } from 'react';
import { CircleScreen } from './StanConnect';

// Pages that stay on screen under a pushed one, so a swipe back reveals them instead of a blank page.
// ponytail: a list, because only these never navigate, poll or toast on their own. Every other page still
// unmounts when it loses focus; give a page an `active` prop to gate its effects before adding it here.
const staysMounted = /^\/(circle|connections|rounds|inbox|curator)(\/|$)/;

export default function MemberRoute() {
  const path = usePathname();
  const focused = useIsFocused();
  const hasPreviousScreen = useNavigationState(state => state.index > 0);
  // `usePathname` is whichever screen has focus, so this one keeps the path it had when it last did.
  const [last, setLast] = useState(focused ? path : null);
  if (focused && last !== path) setLast(path);
  const own = focused ? path : last;
  if (own === null || !(focused || staysMounted.test(own))) return null;
  return <CircleScreen path={own} active={focused} tab back={hasPreviousScreen ? router.back : undefined} showHeader />;
}
