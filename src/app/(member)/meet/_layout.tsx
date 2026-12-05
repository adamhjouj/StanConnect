import { Stack } from 'expo-router';

export const unstable_settings = { anchor: 'index' };

export default function MeetLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#f7f7f8' } }} />;
}
