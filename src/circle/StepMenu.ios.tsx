import { Button as MenuButton, Host, Menu } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, labelStyle, menuIndicator, menuStyle } from '@expo/ui/swift-ui/modifiers';

/** The menu at the top left of the screens before the app proper: skip this step, or log out. */
export function StepMenu({ onSkip, onLogOut }: { onSkip?: () => void; onLogOut?: () => void }) {
  if (!onSkip && !onLogOut) return null;
  return <Host matchContents>
    <Menu label="Menu" systemImage="line.3.horizontal"
      modifiers={[menuStyle('button'), menuIndicator('hidden'), labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')]}>
      {onSkip && <MenuButton label="Skip" systemImage="forward.end" onPress={onSkip} />}
      {onLogOut && <MenuButton label="Log out" systemImage="rectangle.portrait.and.arrow.right" role="destructive" onPress={onLogOut} />}
    </Menu>
  </Host>;
}
