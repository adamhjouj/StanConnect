import { font, stan } from './theme';
import { BottomSheet, RNHostView } from '@expo/ui';
import { router, Stack } from 'expo-router';
import { Button } from 'heroui-native/button';
import { useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRuntime } from '../circle/runtime';
import { Welcome } from '../native/Welcome';
import { BrandLockup, brandMark, TitleBar } from './BrandLockup';
import { ChevronLeft, X } from './glyphs';
import { PushedPage } from './Kit';
import { BrandBand, brandBar } from './StanKit';
import { buttonFeedback } from './nativeMotion';
import type { Me } from '../../web/lib/contracts/member';

type ShellProps = {
  path: string; me?: Me; publicPage: boolean; invite: boolean; tab?: boolean; showHeader?: boolean;
  back?: () => void; fullScreen?: boolean; children: ReactNode;
};

export { Welcome as Landing };

const memberNav = [
  { label: 'Creators', path: '/circle' },
  { label: 'This round', path: '/rounds' },
  { label: 'Connections', path: '/connections' },
  { label: 'Profile', path: '/profile' },
  { label: 'Curator', path: '/curator' },
];

// What a pushed page is called until its own heading names it.
const pushedTitles: Record<string, string> = { circle: 'Creators', rounds: 'This round', matches: 'Introduction', connections: 'Connections',
  profile: 'Profile', curator: 'Curator', inbox: 'Inbox' };

export function Shell({ path, me, publicPage, invite, tab, showHeader, back, fullScreen, children }: ShellProps) {
  const { navigate, accountPath } = useRuntime();
  const [title, setTitle] = useState<string>();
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

  // The row's inset is a style: as a class on the content container it didn't apply, and the first pill met the screen's edge.
  const sections = (spacing: StyleProp<ViewStyle>, onBrand = false) => me && !publicPage && !invite && path !== '/creator-map' && <ScrollView horizontal
    showsHorizontalScrollIndicator={false} style={styles.sections} contentContainerStyle={spacing}>
    {nav.map(item => {
      const selected = path === item.path || path.startsWith(`${item.path}/`) || (item.path === '/rounds' && path.startsWith('/matches/'));
      // The section you're in is a white pill, as Stan's chips sit on its purple; the others are plain words.
      return <Button key={item.path} size="sm" className="min-h-9" animation={buttonFeedback}
        style={selected ? (onBrand ? styles.sectionOnBrand : styles.sectionOn) : undefined}
        variant="ghost" accessibilityState={{ selected }} onPress={() => navigate(item.path)}>
        <Button.Label style={[styles.sectionText, { color: onBrand ? (selected ? stan.ink : stan.onBrand) : selected ? stan.accentInk : stan.muted }]}>
          {item.path === '/circle' && me.membership?.inspirationHandle ? 'Group' : item.label}
        </Button.Label>
      </Button>;
    })}
  </ScrollView>;

  // A page pushed inside a tab gets the system's bar: its title, the back chevron and the swipe back. The page's own heading names it.
  if (tab && showHeader) return <PushedPage value={setTitle}>
    <Stack.Screen options={{ ...brandBar, headerShown: true, title: title ?? pushedTitles[path.split('/')[1]] ?? '' }} />
    <ScrollView key={path} className="flex-1" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets automaticallyAdjustsScrollIndicatorInsets
      contentContainerClassName="mx-auto w-full max-w-2xl pb-8">
      {/* The bar's purple carries on under it, holding the section links, and ends in Stan's slanted edge. */}
      <BrandBand style={styles.pushedBand}>{sections(styles.sectionsOnBand, true)}</BrandBand>
      <View style={[styles.content, styles.pushedContent]} className="px-4">{children}</View>
    </ScrollView>
  </PushedPage>;

  return <SafeAreaView style={styles.page} edges={tab ? ['top', 'left', 'right'] : undefined}>
    {/* Every tab opens under the CONNECT title. Feed and Network are full screen and draw it between their own buttons. */}
    {tab && !showHeader && <TitleBar />}
    {(!tab || showHeader) && <View style={styles.header} className="border-border bg-background">
      <View className="min-h-14 flex-row items-center gap-1 px-3">
        {back && <Button variant="ghost" isIconOnly className="size-11" animation={buttonFeedback}
          onPress={back} accessibilityLabel="Go back"><ChevronLeft size={23} color={stan.accent} aria-hidden /></Button>}
        <Button variant="ghost" className="min-h-11 shrink px-2" animation={buttonFeedback}
          accessibilityLabel="Stan Connect home" onPress={() => navigate(me ? accountPath(me.destination) : '/')}><BrandLockup compact /></Button>
        <View className="flex-1" />
        {me && (publicPage || invite) && <Button variant="secondary" size="sm" className="min-h-11" animation={buttonFeedback}
          onPress={() => navigate(accountPath(me.destination))}>
          <Button.Label>My account</Button.Label>
        </Button>}
      </View>
      {sections(styles.sectionsOnPage)}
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
  return <BottomSheet isPresented onDismiss={onClose} containerColor={stan.page}
    contentPadding={{ top: 8, left: 24, right: 24, bottom: 0 }} testID="email-sign-in-sheet">
    <RNHostView matchContents={{ vertical: true }}>
      <ScrollView style={{ maxHeight: height * 0.72 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom) }}
        accessibilityViewIsModal>
        {/* The mark says whose sign-in this is; the close button is the small round one sheets use. */}
        <View style={styles.sheetHead}>
          <Image source={brandMark} style={styles.sheetMark} accessible={false} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close sign in" hitSlop={8} onPress={onClose}
            style={({ pressed }) => [styles.sheetClose, pressed && styles.sheetClosePressed]}>
            <X size={17} color={stan.muted} aria-hidden />
          </Pressable>
        </View>
        {children}
      </ScrollView>
    </RNHostView>
  </BottomSheet>;
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  // The links run to the screen's edges, past the page's side padding, and never stretch down the page.
  sections: { flexGrow: 0 },
  sectionsOnBand: { alignItems: 'center', gap: 4, paddingHorizontal: 12 },
  sectionsOnPage: { alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingBottom: 8 },
  // Clear of the band's slanted edge, which runs deepest on the left where the text starts.
  pushedContent: { paddingTop: 14 },
  sectionOn: { backgroundColor: stan.tint },
  sectionOnBrand: { backgroundColor: stan.surface },
  sectionText: { fontFamily: font.semibold },
  pushedBand: { paddingTop: 4, minHeight: 36 },
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  // Welcome fills the screen; the spinner shown while a signed-in person is sent on sits in the middle.
  home: { flex: 1, justifyContent: 'center' },
  page: { flex: 1, backgroundColor: stan.page },
  content: { gap: 18 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 18 },
  sheetMark: { width: 44, height: 44 },
  sheetClose: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.soft },
  sheetClosePressed: { opacity: 0.6 },
});
