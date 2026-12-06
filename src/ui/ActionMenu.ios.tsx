import { Button, Host, Menu } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, labelStyle, menuIndicator, menuStyle } from '@expo/ui/swift-ui/modifiers';
import type { ActionMenuProps } from './ActionMenu';

export function ActionMenu({ label, symbol, actions }: ActionMenuProps) {
  if (!actions.length) return null;
  return <Host matchContents>
    <Menu label={label} systemImage={symbol}
      modifiers={[menuStyle('button'), menuIndicator('hidden'), labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')]}>
      {actions.map(action => <Button key={action.label} label={action.label} systemImage={action.symbol}
        role={action.destructive ? 'destructive' : undefined} onPress={action.onPress} />)}
    </Menu>
  </Host>;
}
