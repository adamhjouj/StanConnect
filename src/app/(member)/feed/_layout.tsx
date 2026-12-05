import { Stack } from 'expo-router';

/** Home pushes its screens inside the tab, so the tab bar stays visible. */
export default function HomeLayout() {
  return <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false, headerTintColor: '#142658',
    contentStyle: { backgroundColor: '#faf9f5' } }}>
    <Stack.Screen name="index" options={{ headerShown: false }} />
  </Stack>;
}
