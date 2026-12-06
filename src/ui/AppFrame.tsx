import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { PlusJakartaSans_800ExtraBold_Italic } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold_Italic';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { PortalHost } from 'heroui-native/portal';
import { HeroUINativeProviderRaw } from 'heroui-native/provider-raw';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';
import '../native/global.css';

export default function AppFrame({ children }: { children: ReactNode }) {
  const [fontsLoaded, fontError] = useFonts({
    // Stan's face in the weights its products use: 800 for display, 700 for names and buttons, 500 and 600 for labels,
    // 400 for reading, and the 800 italic for the one emphasised word a headline gets.
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold,
    PlusJakartaSans_800ExtraBold_Italic,
    InstrumentSerif_400Regular_Italic,
  });
  return <GestureHandlerRootView style={styles.root}>
    <SafeAreaProvider>
      <HeroUINativeProviderRaw>
        <View className="flex-1 bg-background"><StatusBar style="dark" />{(fontsLoaded || fontError) && children}</View>
        <PortalHost />
      </HeroUINativeProviderRaw>
      <Toaster position="top-center" richColors closeButton />
    </SafeAreaProvider>
  </GestureHandlerRootView>;
}

const styles = StyleSheet.create({ root: { flex: 1 } });
