import { stan } from '../../ui/theme';
import { NativeTabs } from 'expo-router/native-tabs';
import { useMeetTab } from '../../circle/Meet';
import { useCircleSession } from '../../circle/StanConnect';
import { useStanleyAgent } from '../../circle/StanleyChat';
import { useContactResearch } from '../../creator-map/contactResearch';

export default function MemberLayout() {
  const { inCircle, read, signedIn } = useCircleSession();
  const meetBadge = useMeetTab(inCircle && read.data?.membership?.status === 'admitted');
  useStanleyAgent(read.data);
  useContactResearch(read.data?.userId);
  // Like Strava, the map comes first and is where members land.
  return <NativeTabs tintColor={stan.accent} backBehavior="initialRoute" sidebarAdaptable={false}
    hidden={!signedIn} minimizeBehavior="never">
    <NativeTabs.Trigger name="web">
      <NativeTabs.Trigger.Label>Network</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'globe.americas', selected: 'globe.americas.fill' }} md="public" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(feed)">
      <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(groups)">
      <NativeTabs.Trigger.Label>Groups</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} md="groups" />
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="meet">
      <NativeTabs.Trigger.Label>Meet</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'hand.wave', selected: 'hand.wave.fill' }} md="handshake" />
      {/* Left out at zero: a hidden badge still drew its 0. */}
      {meetBadge > 0 && <NativeTabs.Trigger.Badge>{String(meetBadge)}</NativeTabs.Trigger.Badge>}
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="(profile)">
      <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
    </NativeTabs.Trigger>
  </NativeTabs>;
}
