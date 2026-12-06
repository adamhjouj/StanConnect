import { ActionMenu, type MenuAction } from '../ui/ActionMenu';
import { Menu } from '../ui/glyphs';

export function StepMenu({ onSkip, onLogOut }: { onSkip?: () => void; onLogOut?: () => void }) {
  const actions: MenuAction[] = [];
  if (onSkip) actions.push({ label: 'Skip', symbol: 'forward.end', onPress: onSkip });
  if (onLogOut) actions.push({
    label: 'Log out', symbol: 'rectangle.portrait.and.arrow.right', destructive: true, onPress: onLogOut,
  });
  return <ActionMenu label="Menu" icon={Menu} symbol="line.3.horizontal" actions={actions} />;
}
