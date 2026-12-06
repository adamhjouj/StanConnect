import { Tabs } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { getFocusedRouteNameFromRoute } from 'expo-router/react-navigation';
import { useEffect, useMemo, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import { Globe, HandWaving, Home, UserRound, UsersRound } from '../ui/glyphs';
import { font, palette, stan } from '../ui/theme';

// Keep the browser's inactive tab scenes out of layout and the accessibility tree.
enableScreens();

const tabs = [
  { name: 'web', title: 'Network', icon: Globe },
  { name: '(feed)', title: 'Feed', icon: Home },
  { name: '(groups)', title: 'Groups', icon: UsersRound },
  { name: 'meet', title: 'Meet', icon: HandWaving },
  { name: '(profile)', title: 'Profile', icon: UserRound },
];

// What the bar takes from the foot of a page: its height and the gap under it.
const barRoom = 84;

/**
 * The Profile card stands on a dark stage that runs to the foot of the screen, as it does under the phone's own tab bar.
 * Until the Profile stack has a state of its own it shows its anchor, the card.
 */
const onStage = (route?: Parameters<typeof getFocusedRouteNameFromRoute>[0] & { name: string }) =>
  route?.name === '(profile)' && (getFocusedRouteNameFromRoute(route) ?? 'profile') === 'profile';

/** Over the stage the bar floats. The page behind the browser's own bars, which Safari colours from the body, goes dark with it. */
function Bar(props: BottomTabBarProps) {
  const stage = onStage(props.state.routes[props.state.index]);
  useEffect(() => {
    document.body.style.backgroundColor = stage ? stan.night : stan.page;
    return () => { document.body.style.backgroundColor = ''; };
  }, [stage]);
  return <View style={stage && styles.floating}><BottomTabBar {...props} /></View>;
}

/** Under a floating bar its room is part of the bottom safe area, so the page keeps clear of it as it does on a phone. */
function Scene({ stage, children }: { stage: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const value = useMemo(() => stage ? { ...insets, bottom: insets.bottom + barRoom } : insets, [insets, stage]);
  return <SafeAreaInsetsContext value={value}>{children}</SafeAreaInsetsContext>;
}

export default function MemberNavigator({ signedIn, meetBadge }: { signedIn: boolean; meetBadge: number }) {
  const { width } = useWindowDimensions();
  return <Tabs backBehavior="initialRoute" tabBar={props => <Bar {...props} />}
    screenLayout={({ route, children }) => <Scene stage={onStage(route)}>{children}</Scene>} screenOptions={{
    headerShown: false,
    lazy: true,
    tabBarActiveTintColor: stan.accent,
    tabBarInactiveTintColor: '#131316',
    tabBarActiveBackgroundColor: '#e3e4e9',
    tabBarItemStyle: styles.item,
    tabBarLabelPosition: 'below-icon',
    tabBarLabelStyle: styles.label,
    tabBarStyle: signedIn ? [styles.bar, { width: Math.min(560, width - 40) }] : styles.hidden,
  }}>
    {tabs.map(({ name, title, icon: Icon }) => <Tabs.Screen key={name} name={name} options={{
      title,
      href: name === '(profile)' ? '/profile' : undefined,
      tabBarIcon: ({ focused }) => <Icon color={focused ? stan.accent : '#131316'} size={22} weight="fill" aria-hidden />,
      tabBarBadge: name === 'meet' && meetBadge > 0 ? meetBadge : undefined,
      tabBarBadgeStyle: styles.badge,
    }} />)}
  </Tabs>;
}

const styles = StyleSheet.create({
  bar: { height: 64, alignSelf: 'center', marginBottom: 20, padding: 4, borderRadius: 32,
    borderColor: stan.line, borderWidth: StyleSheet.hairlineWidth, backgroundColor: stan.page,
    boxShadow: '0 3px 10px rgba(20, 38, 88, 0.06)' },
  item: { borderRadius: 28, overflow: 'hidden' },
  hidden: { display: 'none' },
  floating: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  label: { fontFamily: font.semibold, fontSize: 10 },
  badge: { backgroundColor: palette.coral, color: stan.onBrand },
});
