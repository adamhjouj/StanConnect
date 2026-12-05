import { BottomSheet, RNHostView } from '@expo/ui';
import { router } from 'expo-router';
import { Button } from 'heroui-native/button';
import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRuntime } from '../circle/runtime';
import { Welcome } from '../native/Welcome';
import { BrandLockup, TitleBar } from './BrandLockup';
import { ChevronLeft, X } from './icons';
import { buttonFeedback } from './nativeMotion';
import type { ShellProps } from './Shell';

export { Welcome as Landing };

const memberNav = [
  { label: 'Circle', path: '/circle' },
  { label: 'This round', path: '/rounds' },
  { label: 'Connections', path: '/connections' },
  { label: 'Profile', path: '/profile' },
  { label: 'Curator', path: '/curator' },
];

export function Shell({ path, me, publicPage, invite, tab, showHeader, back, fullScreen, children }: ShellProps) {
  const { navigate, accountPath } = useRuntime();
  const admitted = me?.membership?.status === 'admitted';
  const placement = me?.destination === '/placement';
  const nav = admitted || me?.curator ? memberNav.filter(item =>
    (item.path !== '/curator' || me?.curator) && (item.path !== '/connections' || admitted)) : [
    { label: placement ? 'Find a group' : 'Application', path: placement ? '/placement' : me?.destination ?? '/onboarding' },
    { label: 'Profile', path: '/profile' },
  ];
  if (path === '/') return <SafeAreaView style={styles.home}>{children}</SafeAreaView>;
  if (path === '/sign-in') return <SafeAreaView style={styles.home}>
    <Welcome />
    {/* Closing pops back to the Welcome underneath. A replace would slide a second copy of it in. */}
    <EmailSignInSheet onClose={() => router.dismissTo('/')}>{children}</EmailSignInSheet>
  </SafeAreaView>;
  if (fullScreen) return <View style={styles.grow}>{children}</View>;

  return <SafeAreaView style={styles.page} edges={tab ? ['top', 'left', 'right'] : undefined}>
    {/* Every tab opens under the CONNECT title. Feed and Network are full screen and draw it between their own buttons. */}
    {tab && !showHeader && <TitleBar />}
    {(!tab || showHeader) && <View style={styles.header} className="border-border bg-background">
      <View className="min-h-14 flex-row items-center gap-1 px-3">
        {back && <Button variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
          onPress={back} accessibilityLabel="Go back"><ChevronLeft size={23} color="#5141ca" aria-hidden /></Button>}
        <Button variant="ghost" className="min-h-11 shrink px-2" animation={buttonFeedback}
          accessibilityLabel="Stan Connect home" onPress={() => navigate(me ? accountPath(me.destination) : '/')}><BrandLockup compact /></Button>
        <View className="flex-1" />
        {me && (publicPage || invite) && <Button variant="secondary" size="sm" className="min-h-11" animation={buttonFeedback}
          onPress={() => navigate(accountPath(me.destination))}>
          <Button.Label>My account</Button.Label>
        </Button>}
      </View>
      {me && !publicPage && !invite && path !== '/creator-map' && <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerClassName="items-center gap-1 px-4 pb-2">
        {nav.map(item => {
          const selected = path === item.path || path.startsWith(`${item.path}/`) || (item.path === '/rounds' && path.startsWith('/matches/'));
          return <Button key={item.path} size="sm" className="min-h-11" animation={buttonFeedback}
            variant={selected ? 'secondary' : 'ghost'} accessibilityState={{ selected }}
            onPress={() => navigate(item.path)}><Button.Label>{item.path === '/circle' && me.membership?.inspirationHandle ? 'Group' : item.label}</Button.Label></Button>;
        })}
      </ScrollView>}
    </View>}
    <KeyboardAvoidingView style={styles.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView key={path} className="flex-1" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior={tab ? 'automatic' : undefined}
        automaticallyAdjustsScrollIndicatorInsets contentContainerStyle={styles.content}
        contentContainerClassName="mx-auto w-full max-w-2xl px-5 pb-8 pt-5">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function EmailSignInSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return <BottomSheet isPresented onDismiss={onClose} containerColor="#f7f7f8"
    contentPadding={{ top: 8, left: 24, right: 24, bottom: 0 }} testID="email-sign-in-sheet">
    <RNHostView matchContents={{ vertical: true }}>
      <ScrollView style={{ maxHeight: height * 0.72 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom) }}
        accessibilityViewIsModal>
        <View className="mb-1 items-end">
          <Button variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
            accessibilityLabel="Close sign in" onPress={onClose}><X size={22} color="#625d72" aria-hidden /></Button>
        </View>
        {children}
      </ScrollView>
    </RNHostView>
  </BottomSheet>;
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  // Welcome fills the screen; the spinner shown while a signed-in person is sent on sits in the middle.
  home: { flex: 1, justifyContent: 'center' },
  page: { flex: 1, backgroundColor: '#f7f7f8' },
  content: { gap: 18 },
});
