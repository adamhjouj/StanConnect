import { useMeetTab } from '../../circle/Meet';
import { ProfileProvider } from '../../circle/Profile';
import { useCircleSession } from '../../circle/StanConnect';
import { useStanleyAgent } from '../../circle/StanleyChat';
import { useContactResearch } from '../../creator-map/contactResearch';
import MemberNavigator from '../../navigation/MemberNavigator';

export default function MemberLayout() {
  const { inCircle, read, signedIn } = useCircleSession();
  const meetBadge = useMeetTab(inCircle && read.data?.membership?.status === 'admitted');
  useStanleyAgent(read.data);
  useContactResearch(read.data?.userId);
  return <ProfileProvider><MemberNavigator signedIn={signedIn} meetBadge={meetBadge} /></ProfileProvider>;
}
