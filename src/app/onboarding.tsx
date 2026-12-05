import { useIsFocused } from 'expo-router/react-navigation';
import { CircleScreen } from '../circle/StanConnect';

export default function OnboardingRoute() {
  return useIsFocused() ? <CircleScreen path="/onboarding" /> : null;
}
