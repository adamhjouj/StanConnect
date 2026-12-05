import { Button } from 'heroui-native/button';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { InstagramIcon } from '../native/InstagramIcon';
import { InstagramButton } from '../native/Welcome';
import { brandTypeface, TitleBar } from '../ui/BrandLockup';
import { buttonFeedback } from '../ui/nativeMotion';
import { useErrorToast } from '../ui/toast.native';
import type { ConnectInstagramProps } from './ConnectInstagram';
import { StepMenu } from './StepMenu';

/** Connect your Instagram: the icon in 3D under the CONNECT bar, with the two ways on at the foot. */
export function ConnectInstagram({ title, error, onContinue, onSkip, onLogOut, children }: ConnectInstagramProps) {
  const { width } = useWindowDimensions();
  useErrorToast(error);
  return <SafeAreaView style={styles.page}>
    <TitleBar left={<StepMenu onSkip={onSkip} onLogOut={onLogOut} />} />
    <View style={styles.hero}>
      <InstagramIcon size={Math.min(300, width - 48)} />
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </View>
    {onContinue && <View style={styles.actions}>
      <InstagramButton onPress={onContinue} />
      {onSkip && <Button variant="ghost" className="h-auto min-h-11 py-2" animation={buttonFeedback} onPress={onSkip}>
        <Button.Label className="shrink text-center text-accent">Skip</Button.Label>
      </Button>}
    </View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f7f7f8' },
  hero: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 8 },
  title: { ...brandTypeface, fontSize: 30, lineHeight: 34, letterSpacing: -1.1, color: '#191635', textAlign: 'center' },
  actions: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 12, gap: 8 },
});
