import type { Me } from '../../web/lib/contracts/member';
import { Platform } from 'react-native';
import { Button } from '../ui/Kit';
import { Block } from '../ui/Content';

export function ProfileMenu({ onReset }: { me: Me; onReset: () => void }) {
  return Platform.OS === 'web' ? null : <Block className="items-start">
    <Button tone="ghost" onClick={onReset}>Reset onboarding</Button>
  </Block>;
}
