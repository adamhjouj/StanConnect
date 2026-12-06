import { stan } from './theme';
import { HeroUINativeProviderRaw } from 'heroui-native/provider-raw';
import { type ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function AppFrame({ children }: { children: ReactNode }) {
  return <SafeAreaProvider>
    <HeroUINativeProviderRaw>
      <View style={styles.root}>{children}</View>
    </HeroUINativeProviderRaw>
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: stan.page } });
