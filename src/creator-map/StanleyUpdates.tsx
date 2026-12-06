import { font, stan } from '../ui/theme';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ResearchStep } from '../../web/lib/contracts/contacts';
import { ago } from '../circle/MemberTabs';
import { StanleyFace, StanleyThinking } from '../circle/Stanley';
import { Check, ChevronDown, CircleQuestionMark, Eye, RotateCw, Search, ShieldCheck, X } from '../ui/glyphs';
import { listed, type ResearchActivity } from './researchUpdates';

const QUEUE_SHOWN = 5;
const stepIcons = { search: Search, read: Eye, found: Check, unsure: CircleQuestionMark, check: ShieldCheck, retry: RotateCw };
// The kinds that mean Stanley is busy right now, when they are the newest step.
const busyKinds: ResearchStep['kind'][] = ['search', 'read', 'retry'];

/** The progress feed for one contact, like the steps of an agent run. `live` spins the newest step while Stanley is on it. */
function Steps({ steps, live = false }: { steps: ResearchStep[]; live?: boolean }) {
  return <View style={styles.steps}>
    {steps.map((step, index) => {
      const Icon = stepIcons[step.kind];
      const last = index === steps.length - 1;
      const busy = live && last && busyKinds.includes(step.kind);
      return <View key={index} style={styles.step} accessible accessibilityLiveRegion={live && last ? 'polite' : 'none'}
        accessibilityLabel={busy ? `${step.text}, in progress` : step.text}>
        <View style={styles.rail}>
          <View style={[styles.stepMark, step.kind === 'found' && styles.stepFound]}>
            {busy ? <ActivityIndicator size="small" color={stan.accent} style={styles.spinner} />
              : <Icon size={13} color={step.kind === 'found' ? '#ffffff' : stan.muted} aria-hidden />}
          </View>
          {!last && <View style={styles.line} />}
        </View>
        <Text style={[styles.stepText, busy && styles.stepBusy, !last && styles.stepGap]}>{step.text}</Text>
      </View>;
    })}
  </View>;
}

/** A contact's photo, or their initials, with a badge for whether Stanley found them. */
function Face({ name, avatar, found }: { name: string; avatar: string | null; found: boolean }) {
  const [failed, setFailed] = useState(false);
  const Badge = found ? Check : X;
  return <View style={styles.face} aria-hidden>
    {avatar && !failed ? <Image source={{ uri: avatar }} onError={() => setFailed(true)} style={styles.photo} />
      : <Text style={styles.initials} allowFontScaling={false}>
        {name.split(/\s+/).slice(0, 2).map(word => word.charAt(0).toUpperCase()).join('')}
      </Text>}
    <View style={[styles.badge, found && styles.badgeFound]}><Badge size={10} color="#ffffff" /></View>
  </View>;
}

/** What Stanley is doing with your contacts. Fills the space under the question bar while Connectly is open. */
export function StanleyUpdates({ activity, bottom }: { activity: ResearchActivity; bottom: number }) {
  const { now, queued, finished, total } = activity;
  const found = finished.filter(contact => contact.found).length;
  // The finished contact whose steps are open.
  const [open, setOpen] = useState<string>();
  return <ScrollView contentContainerStyle={[styles.list, { paddingBottom: bottom + 24 }]}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    <View style={styles.hero}>
      {now ? <>
        <StanleyThinking label={now.title} />
        {now.steps.length ? <Steps steps={now.steps} live /> : <Text style={styles.detail}>{now.detail}</Text>}
      </> : <View style={styles.finished} accessible accessibilityRole="header">
        <StanleyFace />
        <View style={styles.text}>
          <Text style={styles.name}>Stanley looked up your contacts</Text>
          <Text style={styles.detail}>{found === total ? `He found all ${total}.` : `He found ${found} of ${total}.`}</Text>
        </View>
      </View>}
      {now && <View style={styles.progress} accessible accessibilityLabel={`${finished.length} of ${total} contacts looked up`}>
        <View style={styles.track}><View style={[styles.fill, { width: `${finished.length / total * 100}%` }]} /></View>
        <Text style={styles.count}>{finished.length} of {total}</Text>
      </View>}
    </View>

    {queued.length > 0 && <View style={styles.section} accessible accessibilityLabel={`Up next: ${listed(queued)}`}>
      <Text style={styles.heading}>Up next</Text>
      <View style={styles.chips}>
        {queued.slice(0, QUEUE_SHOWN).map((name, index) => <Text key={index} numberOfLines={1} style={styles.chip}>{name}</Text>)}
        {queued.length > QUEUE_SHOWN && <Text style={styles.chip}>+{queued.length - QUEUE_SHOWN} more</Text>}
      </View>
    </View>}

    {finished.length > 0 && <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Looked up</Text>
      {finished.map((contact, index) => {
        const shown = open === contact.id;
        const steps = contact.steps.length > 0;
        return <View key={contact.id}>
          {index > 0 && <View style={styles.divider} />}
          <Pressable disabled={!steps} onPress={() => setOpen(shown ? undefined : contact.id)}
            accessibilityRole={steps ? 'button' : undefined} accessibilityState={steps ? { expanded: shown } : undefined}
            accessibilityLabel={`${contact.name}. ${contact.found ? 'Found' : 'Not found'}. ${contact.detail}`}
            accessibilityHint={steps ? 'Shows what Stanley did' : undefined}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Face name={contact.name} avatar={contact.avatar} found={contact.found} />
            <View style={styles.text}>
              <Text numberOfLines={1} style={[styles.name, !contact.found && styles.muted]}>{contact.name}</Text>
              {!!contact.detail && <Text numberOfLines={2} style={styles.detail}>{contact.detail}</Text>}
            </View>
            <View style={styles.meta}>
              <Text style={styles.time}>{ago(contact.at)}</Text>
              {steps && <View style={shown && styles.flipped}><ChevronDown size={16} color={stan.faint} aria-hidden /></View>}
            </View>
          </Pressable>
          {shown && <View style={styles.trail}><Steps steps={contact.steps} /></View>}
        </View>;
      })}
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 672, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16, gap: 22 },
  hero: { gap: 10, padding: 16, paddingTop: 8, borderRadius: 20, backgroundColor: stan.tint },
  finished: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 8 },
  steps: { paddingTop: 2 },
  step: { flexDirection: 'row', gap: 10 },
  rail: { width: 24, alignItems: 'center' },
  stepMark: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff',
    borderWidth: StyleSheet.hairlineWidth, borderColor: stan.tintLine },
  stepFound: { backgroundColor: stan.accent, borderColor: stan.accent },
  spinner: { transform: [{ scale: 0.7 }] },
  line: { flex: 1, width: 2, minHeight: 8, borderRadius: 1, backgroundColor: stan.tintLine },
  stepText: { flex: 1, minWidth: 0, paddingTop: 3, color: stan.muted, fontFamily: font.regular, fontSize: 14, lineHeight: 19 },
  stepBusy: { color: stan.ink, fontFamily: font.semibold },
  stepGap: { paddingBottom: 12 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: stan.tintLine },
  fill: { height: 6, borderRadius: 3, backgroundColor: stan.accent },
  count: { color: stan.muted, fontSize: 13, fontFamily: font.semibold, fontVariant: ['tabular-nums'] },
  section: { gap: 10 },
  heading: { paddingHorizontal: 4, color: stan.ink, fontSize: 16, fontFamily: font.semibold },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { maxWidth: '100%', overflow: 'hidden', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: stan.soft,
    color: stan.muted, fontSize: 14, fontFamily: font.medium },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 4 },
  pressed: { opacity: 0.6 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 60, backgroundColor: stan.line },
  trail: { marginLeft: 60, marginBottom: 12, padding: 12, borderRadius: 14, backgroundColor: stan.page },
  face: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.soft },
  photo: { width: 44, height: 44, borderRadius: 22 },
  initials: { color: stan.muted, fontSize: 15, fontFamily: font.semibold },
  badge: { position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#ffffff', backgroundColor: stan.faint },
  badgeFound: { backgroundColor: stan.accent },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: stan.ink, fontSize: 15, fontFamily: font.semibold },
  muted: { color: stan.muted },
  detail: { color: stan.muted, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  meta: { alignSelf: 'stretch', alignItems: 'flex-end', justifyContent: 'space-between', paddingVertical: 10 },
  time: { color: stan.faint, fontFamily: font.regular, fontSize: 12, fontVariant: ['tabular-nums'] },
  flipped: { transform: [{ rotate: '180deg' }] },
});
