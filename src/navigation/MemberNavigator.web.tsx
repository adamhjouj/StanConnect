import { Tabs } from 'expo-router';
import { StyleSheet, useWindowDimensions } from 'react-native';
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

export default function MemberNavigator({ signedIn, meetBadge }: { signedIn: boolean; meetBadge: number }) {
  const { width } = useWindowDimensions();
  return <Tabs backBehavior="initialRoute" screenOptions={{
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
  label: { fontFamily: font.semibold, fontSize: 10 },
  badge: { backgroundColor: palette.coral, color: stan.onBrand },
});
