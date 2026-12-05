import { Stack } from 'expo-router';

export const unstable_settings = { anchor: 'feed/index' };

export default function FeedLayout() {
  return <Stack screenOptions={{ headerShown: false, headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false, headerTintColor: '#142658',
    contentStyle: { backgroundColor: '#f7f7f8' } }}>
    <Stack.Screen name="feed/[...page]" options={{ headerShown: true }} />
  </Stack>;
}
