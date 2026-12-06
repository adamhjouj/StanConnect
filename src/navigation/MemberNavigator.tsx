import { NativeTabs } from 'expo-router/native-tabs';
import { font, palette, stan } from '../ui/theme';

export default function MemberNavigator({ signedIn, meetBadge }: { signedIn: boolean; meetBadge: number }) {
  return <NativeTabs tintColor={stan.accent} iconColor={{ default: stan.muted, selected: stan.accent }} badgeBackgroundColor={palette.coral}
    labelStyle={{ default: { fontFamily: font.semibold, fontSize: 10, color: stan.muted }, selected: { fontFamily: font.bold, fontSize: 10, color: stan.accent } }}
    backBehavior="initialRoute" sidebarAdaptable={false} hidden={!signedIn} minimizeBehavior="never">
    <NativeTabs.Trigger name="web">
      <NativeTabs.Trigger.Label>Network</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'globe.americas.fill', selected: 'globe.americas.fill' }} md="public" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(feed)">
      <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'house.fill', selected: 'house.fill' }} md="home" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(groups)">
      <NativeTabs.Trigger.Label>Groups</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'person.2.fill', selected: 'person.2.fill' }} md="groups" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="meet">
      <NativeTabs.Trigger.Label>Meet</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'hand.wave.fill', selected: 'hand.wave.fill' }} md="handshake" />
      {/* Left out at zero: a hidden badge still drew its 0. */}
      {meetBadge > 0 && <NativeTabs.Trigger.Badge>{String(meetBadge)}</NativeTabs.Trigger.Badge>}
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(profile)">
      <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle.fill', selected: 'person.crop.circle.fill' }} md="account_circle" />
    </NativeTabs.Trigger>
  </NativeTabs>;
}
