import { useState } from 'react';
import { Modal, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Me } from '../../web/lib/contracts/member';
import { Button } from '../ui/Kit';
import { Block, Disclosure } from '../ui/Content';
import { MontageService } from './MontageService';

export function ProfileMenu({ me, onReset }: { me: Me; onReset: () => void }) {
  const [advanced, setAdvanced] = useState(false);
  const admitted = me.membership?.status === 'admitted';
  if (Platform.OS === 'web') return admitted ? <Block className="items-start"><Disclosure title="Advanced"><MontageService /></Disclosure></Block> : null;
  // On Android this sits in the Profile top bar, so the form opens over the page instead of inside the bar.
  return <Block className="flex-row items-start">
    <Button tone="ghost" onClick={onReset}>Reset onboarding</Button>
    {admitted && <Button tone="ghost" onClick={() => setAdvanced(true)}>Advanced</Button>}
    <Modal visible={advanced} animationType="slide" onRequestClose={() => setAdvanced(false)}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerClassName="gap-3 p-4" keyboardShouldPersistTaps="handled">
          <MontageService />
          <Button tone="ghost" onClick={() => setAdvanced(false)}>Done</Button>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </Block>;
}
