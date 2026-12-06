import { font, palette, stan } from '../../ui/theme';
import { NativeTabs } from 'expo-router/native-tabs';
import { useMeetTab } from '../../circle/Meet';
import { ProfileProvider } from '../../circle/Profile';
import { useCircleSession } from '../../circle/StanConnect';
import { useStanleyAgent } from '../../circle/StanleyChat';
import { useContactResearch } from '../../creator-map/contactResearch';

export default function MemberLayout() {
  const { inCircle, read, signedIn } = useCircleSession();
  const meetBadge = useMeetTab(inCircle && read.data?.membership?.status === 'admitted');
  useStanleyAgent(read.data);
  useContactResearch(read.data?.userId);
  // Like Strava, the map comes first and is where members land.
  // Anyone tapped on any tab opens the same profile card, over the tabs.
  return <ProfileProvider><NativeTabs tintColor={stan.accent} iconColor={{ default: stan.muted, selected: stan.accent }} badgeBackgroundColor={palette.coral}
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
      <NativeTabs.Trigger.Icon sf={{ default: 'person.3.fill', selected: 'person.3.fill' }} md="groups" />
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
  </NativeTabs></ProfileProvider>;
}
