import { brandBar } from '../../../ui/StanKit';
import { stan } from '../../../ui/theme';
import { Stack } from 'expo-router';

export const unstable_settings = { anchor: 'feed/index' };

export default function FeedLayout() {
  return <Stack screenOptions={{ ...brandBar, headerShown: false, contentStyle: { backgroundColor: stan.page } }}>
    <Stack.Screen name="feed/[...page]" options={{ headerShown: true }} />
  </Stack>;
}
