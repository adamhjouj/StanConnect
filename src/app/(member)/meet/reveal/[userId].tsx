import { router, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../../circle/StanConnect';

export default function MeetRevealRoute() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  return useIsFocused() ? <CircleScreen path={`/meet/reveal/${userId}`} tab back={() => router.dismissTo('/meet')} /> : null;
}
