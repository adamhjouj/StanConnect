import * as Menu from '@radix-ui/react-dropdown-menu';
import { useState, type CSSProperties } from 'react';
import type { ActionMenuProps } from './ActionMenu';
import { font, shadow, stan } from './theme';

/**
 * The menu in a browser: Radix's dropdown, which brings what a menu needs there (arrow keys, Escape, a click outside,
 * focus back on the button). iOS draws the system's own menu (`ActionMenu.ios.tsx`).
 */
export function ActionMenu({ label, icon: Icon, actions }: ActionMenuProps) {
  // Radix focuses the item under the pointer or the arrow keys; that one is tinted.
  const [active, setActive] = useState<string>();
  if (!actions.length) return null;
  // Not modal: a modal menu locks the page's pointer events, and a sheet opened from an item can be left locked with it.
  return <Menu.Root modal={false} onOpenChange={() => setActive(undefined)}>
    <Menu.Trigger aria-label={label} style={trigger}><Icon size={21} color={stan.ink} aria-hidden /></Menu.Trigger>
    <Menu.Portal>
      <Menu.Content align="start" sideOffset={8} collisionPadding={12} style={menu}>
        {actions.map(action => <Menu.Item key={action.label} onSelect={action.onPress}
          onFocus={() => setActive(action.label)} onBlur={() => setActive(current => current === action.label ? undefined : current)}
          style={{ ...item, ...(action.destructive && destructive), ...(active === action.label && highlighted) }}>
          {action.label}
        </Menu.Item>)}
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>;
}

// CSS, not a StyleSheet: Radix renders DOM elements.
const trigger: CSSProperties = { width: 44, height: 44, padding: 0, borderRadius: 22, display: 'flex', alignItems: 'center',
  justifyContent: 'center', cursor: 'pointer', backgroundColor: stan.surface, border: `1px solid ${stan.fieldLine}` };
const menu: CSSProperties = { zIndex: 50, minWidth: 190, padding: 4, borderRadius: 16, backgroundColor: stan.surface,
  boxShadow: shadow.card };
const item: CSSProperties = { minHeight: 44, display: 'flex', alignItems: 'center', padding: '0 12px', borderRadius: 10,
  cursor: 'pointer', outline: 'none', userSelect: 'none', fontFamily: font.semibold, fontSize: 15, color: stan.ink };
const destructive: CSSProperties = { color: stan.danger };
const highlighted: CSSProperties = { backgroundColor: stan.soft };
