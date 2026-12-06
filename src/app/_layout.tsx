import { stan } from '../ui/theme';
import { Stack, router, usePathname, type Href } from 'expo-router';
import App from '../../App';

const navigate = (path: string, replace: boolean) => {
  if (replace) router.replace(path as Href);
  else if (['/web', '/feed', '/inspo', '/meet', '/profile'].includes(path)) router.navigate(path as Href);
  else router.push(path as Href);
};

export default function RootLayout() {
  const path = usePathname();
  return <App navigation={{ path, navigate }}>
    <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark', contentStyle: { backgroundColor: stan.page } }}>
      <Stack.Screen name="sign-in" options={{ animation: 'none' }} />
    </Stack>
  </App>;
}
