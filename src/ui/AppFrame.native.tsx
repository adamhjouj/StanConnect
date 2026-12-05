import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { HeroUINativeProviderRaw } from 'heroui-native/provider-raw';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';
import '../native/global.css';

export default function AppFrame({ children }: { children: ReactNode }) {
  const [fontsLoaded, fontError] = useFonts({ PlusJakartaSans_800ExtraBold, InstrumentSerif_400Regular_Italic });
  return <GestureHandlerRootView style={styles.root}>
    <SafeAreaProvider>
      <HeroUINativeProviderRaw>
        <View className="flex-1 bg-background"><StatusBar style="dark" />{(fontsLoaded || fontError) && children}</View>
      </HeroUINativeProviderRaw>
      <Toaster position="top-center" richColors closeButton />
    </SafeAreaProvider>
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({ root: { flex: 1 } });
