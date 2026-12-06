import { router, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../../../../circle/StanConnect';

export default function MeetChatRoute() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  // Stays mounted under the reveal pushed over it, so coming back shows the chat and not a blank page.
  return <CircleScreen path={`/meet/chat/${userId}`} tab active={useIsFocused()} back={() => router.dismissTo('/meet')} />;
}
