import { Slot } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCircleSession } from '../../circle/StanConnect';

export default function MemberLayout() {
  const { inCircle } = useCircleSession();
  if (!inCircle) return <Slot />;
  return <NativeTabs tintColor="#5141ca" backBehavior="initialRoute" sidebarAdaptable={false}>
    <NativeTabs.Trigger name="feed">
      <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="inspo">
      <NativeTabs.Trigger.Label>Inspo</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'sparkles.rectangle.stack', selected: 'sparkles.rectangle.stack.fill' }} md="video_library" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="web" disableAutomaticContentInsets>
      <NativeTabs.Trigger.Label>Map</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf="point.3.connected.trianglepath.dotted" md="hub" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="inbox">
      <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'tray', selected: 'tray.fill' }} md="inbox" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="profile">
      <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
    </NativeTabs.Trigger>
  </NativeTabs>;
}
