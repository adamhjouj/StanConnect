import { Popover } from 'heroui-native/popover';
import type { ComponentProps } from 'react';
import type { Button as SystemButton } from '@expo/ui/swift-ui';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import type { Glyph } from './glyphs';
import { font, stan } from './theme';

type SystemSymbol = NonNullable<ComponentProps<typeof SystemButton>['systemImage']>;

export type MenuAction = { label: string; symbol: SystemSymbol; onPress: () => void; destructive?: boolean };
export type ActionMenuProps = { label: string; icon: Glyph; symbol: SystemSymbol; actions: readonly MenuAction[] };

/** Android's menu. iOS draws the system's (`ActionMenu.ios.tsx`) and a browser Radix's (`ActionMenu.web.tsx`): this popover doesn't show there. */
export function ActionMenu({ label, icon: Icon, actions }: ActionMenuProps) {
  const [open, setOpen] = useState(false);

  if (!actions.length) return null;
  return <Popover isOpen={open} onOpenChange={setOpen}>
    <Popover.Trigger accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} style={styles.trigger}>
      <Icon size={21} color={stan.ink} aria-hidden />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Overlay />
      <Popover.Content presentation="popover" align="start" placement="bottom" style={styles.menu}>
        {actions.map(action => <Pressable key={action.label} accessibilityRole="button"
          style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          onPress={() => { setOpen(false); action.onPress(); }}>
          <Text style={[styles.text, action.destructive && styles.destructive]}>{action.label}</Text>
        </Pressable>)}
      </Popover.Content>
    </Popover.Portal>
  </Popover>;
}

const styles = StyleSheet.create({
  trigger: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: stan.surface, borderColor: stan.fieldLine, borderWidth: StyleSheet.hairlineWidth },
  menu: { minWidth: 190, padding: 4, backgroundColor: stan.surface },
  item: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10 },
  pressed: { backgroundColor: stan.soft },
  text: { fontFamily: font.semibold, color: stan.ink, fontSize: 15 },
  destructive: { color: stan.danger },
});
