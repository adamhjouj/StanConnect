import { Stack, router, usePathname, type Href } from 'expo-router';
import App from '../../App';

const navigate = (path: string, replace: boolean) => {
  if (replace) router.replace(path as Href);
  else if (['/feed', '/inspo', '/web', '/inbox', '/profile'].includes(path)) router.navigate(path as Href);
  else router.push(path as Href);
};

export default function RootLayout() {
  const path = usePathname();
  return <App navigation={{ path, navigate }}>
    <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark', contentStyle: { backgroundColor: '#f7f7f8' } }} />
  </App>;
}
