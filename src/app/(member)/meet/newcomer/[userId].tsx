import { router, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../../circle/StanConnect';

export default function MeetNewcomerRoute() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const focused = useIsFocused();
  return <CircleScreen path={`/meet/newcomer/${userId}`} tab active={focused} back={() => router.dismissTo('/meet')} />;
}
