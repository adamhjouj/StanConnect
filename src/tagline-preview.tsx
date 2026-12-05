import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import { HeroUINativeProviderRaw } from 'heroui-native/provider-raw';
import { View } from 'react-native';
import { RuntimeProvider } from './circle/runtime';
import { Welcome } from './native/Welcome';
import { Welcome as Before } from './welcome-before';
import './native/global.css';

const runtime = { instagram: { phase: 'idle' }, startInstagramFor() {}, navigate() {}, accountPath: (p: string) => p, request: async () => ({ data: null }), revision: 0 } as never;

export default function TaglinePreview() {
  const [loaded] = useFonts({ PlusJakartaSans_800ExtraBold, InstrumentSerif_400Regular_Italic });
  return <HeroUINativeProviderRaw><RuntimeProvider value={runtime}>
    <View style={{ height: '100vh' as never, backgroundColor: '#faf9f5' }}>{loaded && (location.search.includes('before') ? <Before /> : <Welcome />)}</View>
  </RuntimeProvider></HeroUINativeProviderRaw>;
}
