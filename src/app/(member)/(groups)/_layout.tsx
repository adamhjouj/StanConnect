import { brandBar } from '../../../ui/StanKit';
import { stan } from '../../../ui/theme';
import { Stack } from 'expo-router';

export const unstable_settings = { anchor: 'inspo' };

export default function GroupsLayout() {
  return <Stack screenOptions={{ ...brandBar, headerShown: false, contentStyle: { backgroundColor: stan.page } }} />;
}
