import { StyleSheet, View } from 'react-native';
import { useMeetTab } from '../../circle/Meet';
import { ProfileProvider } from '../../circle/Profile';
import { useCircleSession } from '../../circle/StanConnect';
import { useStanleyAgent } from '../../circle/StanleyChat';
import { useContactResearch } from '../../creator-map/contactResearch';
import MemberNavigator from '../../navigation/MemberNavigator';
import { NotificationBanners } from '../../notifications/Banner';
import { useNotificationFeed } from '../../notifications/store';

export default function MemberLayout() {
  const { inCircle, read, signedIn } = useCircleSession();
  const meetBadge = useMeetTab(inCircle && read.data?.membership?.status === 'admitted');
  useStanleyAgent(read.data);
  useContactResearch(read.data?.userId);
  useNotificationFeed(read.data?.userId);
  return <ProfileProvider>
    <View style={styles.fill}>
      <MemberNavigator signedIn={signedIn} meetBadge={meetBadge} />
      <NotificationBanners />
    </View>
  </ProfileProvider>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
