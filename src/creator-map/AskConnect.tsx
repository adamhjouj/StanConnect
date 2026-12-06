import { font, stan } from '../ui/theme';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Place } from '../../web/lib/contracts/creator-map';
import { ArrowUp, Search, X } from '../ui/glyphs';
import { buttonFeedback } from '../ui/nativeMotion';

export type AskState =
  | { status: 'idle' }
  | { status: 'locating'; query: string }
  | { status: 'searching'; query: string; place: Place | null }
  | { status: 'done'; query: string; place: Place | null; count: number }
  | { status: 'error'; query: string; message: string };

// Older iOS 26 betas lack the glass API, so check both before asking for Liquid Glass.
const liquid = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

function statusText(state: AskState) {
  const where = 'place' in state && state.place ? state.place.name : null;
  if (state.status === 'locating') return 'Reading your question…';
  if (state.status === 'searching') return where ? `Searching ${where} for creators…` : 'Searching for creators…';
  if (state.status === 'error') return state.message;
  if (state.status === 'done') {
    const found = state.count === 1 ? '1 creator' : `${state.count || 'no new'} creators`;
    return `Found ${found}${where ? ` in ${where}` : ''}`;
  }
  return null;
}

/** Connectly's Liquid Glass question bar, with a status line while it searches. */
export function AskConnect({ state, autoFocus, onAsk, onDismiss }: {
  state: AskState; autoFocus?: boolean; onAsk: (query: string) => void; onDismiss: () => void;
}) {
  const [query, setQuery] = useState('');
  const busy = state.status === 'locating' || state.status === 'searching';
  const ready = query.trim().length >= 2 && !busy;
  const status = statusText(state);
  const submit = () => { if (ready) onAsk(query.trim()); };
  // iOS has no live regions, so VoiceOver is told each new status.
  useEffect(() => { if (status && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(status); }, [status]);

  return <View pointerEvents="box-none" style={styles.stack}>
    <GlassView glassEffectStyle="regular" colorScheme="light" isInteractive style={[styles.bar, !liquid && styles.frosted]}>
      <Search size={18} color={stan.muted} aria-hidden />
      <TextInput value={query} onChangeText={setQuery} onSubmitEditing={submit} editable={!busy} maxLength={200} autoFocus={autoFocus}
        placeholder="Ask Connectly" placeholderTextColor={stan.faint} accessibilityLabel="Ask Connectly"
        accessibilityHint="For example, find me more content creators in Toronto"
        returnKeyType="search" submitBehavior="blurAndSubmit" style={styles.input} />
      {busy ? <ActivityIndicator color={stan.accent} style={styles.action} />
        : ready && <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel="Ask" onPress={submit}
          hitSlop={4} style={[styles.action, styles.send]}>
          <ArrowUp size={18} color="#ffffff" aria-hidden />
        </PressableFeedback>}
    </GlassView>
    {status && <GlassView glassEffectStyle="regular" colorScheme="light" style={[styles.status, !liquid && styles.frosted]}>
      <Text accessibilityLiveRegion="polite" numberOfLines={2} style={styles.statusText}>{status}</Text>
      {!busy && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={15} onPress={onDismiss}
        style={({ pressed }) => pressed && styles.dim}>
        <X size={15} color={stan.muted} aria-hidden />
      </Pressable>}
    </GlassView>}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 8, alignItems: 'center' },
  bar: { alignSelf: 'stretch', minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingLeft: 18, paddingRight: 6 },
  // Without Liquid Glass, a frosted white stands in.
  frosted: { backgroundColor: 'rgba(255, 255, 255, 0.82)', borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(25, 22, 53, 0.12)', boxShadow: '0 6px 24px rgba(25, 22, 53, 0.12)' },
  input: { flex: 1, minHeight: 44, color: stan.ink, fontSize: 16, fontFamily: font.medium, outlineWidth: 0 },
  action: { width: 40, height: 40 },
  send: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.accent },
  dim: { opacity: 0.5 },
  // Tall enough that its dismiss button is a full 44pt target: glass clips touches to its own bounds.
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%', minHeight: 44, borderRadius: 22,
    paddingHorizontal: 14, paddingVertical: 7 },
  statusText: { flexShrink: 1, color: stan.muted, fontSize: 13, fontFamily: font.semibold },
});
