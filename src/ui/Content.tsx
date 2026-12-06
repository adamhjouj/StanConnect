import { stan } from './theme';
import { Button } from 'heroui-native/button';
import { Card } from 'heroui-native/card';
import { Typography } from 'heroui-native/text';
import { Children, useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ChevronDown } from './glyphs';
import { buttonFeedback, cssEaseOut } from './nativeMotion';
import type { BlockProps, CopyProps, DisclosureProps, ExternalLinkProps } from './primitives.types';

export function textChildren(children: ReactNode, renderText = (text: string, key: number): ReactNode =>
  <Typography key={key}>{text}</Typography>) {
  const content: ReactNode[] = [];
  let text = '';
  for (const child of Children.toArray(children)) {
    if (typeof child === 'string' || typeof child === 'number') {
      text += child;
      continue;
    }
    if (text.trim()) content.push(renderText(text.trim(), content.length));
    text = '';
    content.push(child);
  }
  if (text.trim()) content.push(renderText(text.trim(), content.length));
  return content;
}

export function Block({ as, className = '', id, role, children, ...accessibility }: BlockProps) {
  const classes = className.split(' ');
  const isRow = classes.some(name => ['actions', 'spread', 'time-input', 'tags', 'metrics'].includes(name));
  const layout = isRow ? 'flex-row flex-wrap items-center gap-3' : 'gap-2';
  const spacing = classes.some(name => ['stack', 'auth-layout', 'narrow', 'columns', 'grid'].includes(name)) ? 'gap-4' : '';
  const border = classes.some(name => ['list-row', 'venue-choice'].includes(name)) ? 'border-border py-3' : '';
  const bubble = classes.includes('message') ? `rounded-lg p-3 ${classes.includes('own') ? 'ml-6 bg-accent-soft' : 'mr-6 bg-default'}` : '';
  const props = { nativeID: id, ...accessibility, 'aria-live': role === 'alert' ? 'assertive' as const : undefined };
  if (classes.includes('panel')) return <Card {...props} style={styles.edge} className={`${layout} rounded-2xl border-border`}>{textChildren(children)}</Card>;
  return <View {...props} role={role === 'alert' ? 'alert' : role === 'list' || as === 'ul' ? 'list' : undefined}
    style={[border ? styles.hairline : undefined, bubble ? styles.smooth : undefined]}
    className={`${layout} ${spacing} ${border} ${bubble}`}>{textChildren(children)}</View>;
}

export function Copy({ as, className = '', id, role, children, ...accessibility }: CopyProps) {
  const classes = className.split(' ');
  const small = as === 'small' || as === 'time' || as === 'dt' || classes.includes('eyebrow');
  const type = as === 'h2' || as === 'h3' || as === 'code' ? as : small ? 'body-sm' : 'body';
  const color = classes.includes('muted') || small ? 'muted' : 'default';
  const feedback = classes.includes('danger') ? 'text-danger' : classes.includes('success') ? 'text-success' : undefined;
  return <Typography type={type} color={color} weight={as === 'strong' ? 'semibold' : undefined}
    nativeID={id} accessibilityRole={as === 'h2' || as === 'h3' ? 'header' : role === 'alert' ? 'alert' : undefined}
    aria-live={role === 'alert' ? 'assertive' : role === 'status' ? 'polite' : undefined}
    className={feedback} selectable={as === 'code' || as === 'blockquote'}
    aria-label={accessibility['aria-label']} aria-labelledby={accessibility['aria-labelledby']}>{children}</Typography>;
}

export function Disclosure({ title, children, className }: DisclosureProps) {
  const [expanded, setExpanded] = useState(false);
  return <Block className={className}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
      className="min-h-11 flex-row items-center justify-between gap-3 rounded-xl py-2 active:opacity-70">
      <Typography className="flex-1" weight="medium">{title}</Typography>
      {/* One chevron that turns over, so opening reads as the same control changing state. */}
      <Animated.View style={[turn, { transform: [{ rotate: expanded ? '180deg' : '0deg' }] }]}>
        <ChevronDown size={17} color={stan.faint} aria-hidden />
      </Animated.View>
    </Pressable>
    <View className={expanded ? 'gap-3' : 'hidden'} accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}>{children}</View>
  </Block>;
}

export function ExternalLink({ href, children }: ExternalLinkProps) {
  return <Button variant="ghost" accessibilityRole="link" className="min-h-11" animation={buttonFeedback}
    onPress={() => void Linking.openURL(href)}>
    <Button.Label className="text-accent">{children}</Button.Label>
  </Button>;
}

// A transition isn't a StyleSheet value.
const turn = { transitionProperty: 'transform', transitionDuration: 180, transitionTimingFunction: cssEaseOut } as const;

const styles = StyleSheet.create({
  // List rows part with a hairline, as system lists do, and bubbles round with a continuous curve.
  hairline: { borderBottomWidth: StyleSheet.hairlineWidth },
  smooth: { borderCurve: 'continuous' },
  edge: { borderWidth: StyleSheet.hairlineWidth },
});
