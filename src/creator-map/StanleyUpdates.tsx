import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ago } from '../circle/MemberTabs';
import { StanleyFace, StanleyThinking } from '../circle/Stanley';
import { Check, X } from '../ui/icons';
import { listed, type ResearchActivity } from './researchUpdates';

const QUEUE_SHOWN = 5;

/** A contact's photo, or their initials, with a badge for whether Stanley found them. */
function Face({ name, avatar, found }: { name: string; avatar: string | null; found: boolean }) {
  const [failed, setFailed] = useState(false);
  const Badge = found ? Check : X;
  return <View style={styles.face} aria-hidden>
    {avatar && !failed ? <Image source={{ uri: avatar }} onError={() => setFailed(true)} style={styles.photo} />
      : <Text style={styles.initials} allowFontScaling={false}>
        {name.split(/\s+/).slice(0, 2).map(word => word.charAt(0).toUpperCase()).join('')}
      </Text>}
    <View style={[styles.badge, found && styles.badgeFound]}><Badge size={10} strokeWidth={3.5} color="#ffffff" /></View>
  </View>;
}

/** What Stanley is doing with your contacts. Fills the space under the question bar while Connectly is open. */
export function StanleyUpdates({ activity, bottom }: { activity: ResearchActivity; bottom: number }) {
  const { now, queued, finished, total } = activity;
  const found = finished.filter(contact => contact.found).length;
  return <ScrollView contentContainerStyle={[styles.list, { paddingBottom: bottom + 24 }]}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    <View style={styles.hero}>
      {now ? <>
        <StanleyThinking label={now.title} />
        <Text style={styles.detail}>{now.detail}</Text>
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
      {finished.map((contact, index) => <View key={contact.id} accessible
        accessibilityLabel={`${contact.name}. ${contact.found ? 'Found' : 'Not found'}. ${contact.detail}`}>
        {index > 0 && <View style={styles.divider} />}
        <View style={styles.row}>
          <Face name={contact.name} avatar={contact.avatar} found={contact.found} />
          <View style={styles.text}>
            <Text numberOfLines={1} style={[styles.name, !contact.found && styles.muted]}>{contact.name}</Text>
            {!!contact.detail && <Text numberOfLines={2} style={styles.detail}>{contact.detail}</Text>}
          </View>
          <Text style={styles.time}>{ago(contact.at)}</Text>
        </View>
      </View>)}
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 672, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16, gap: 22 },
  hero: { gap: 10, padding: 16, paddingTop: 8, borderRadius: 20, backgroundColor: '#f4f3fc' },
  finished: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 8 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: '#dedbf5' },
  fill: { height: 6, borderRadius: 3, backgroundColor: '#5141ca' },
  count: { color: '#3f3d4a', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  section: { gap: 10 },
  heading: { paddingHorizontal: 4, color: '#191635', fontSize: 16, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { maxWidth: '100%', overflow: 'hidden', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#f1f1f3',
    color: '#3f3d4a', fontSize: 14, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 4 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 60, backgroundColor: '#e6e6e9' },
  face: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f1f3' },
  photo: { width: 44, height: 44, borderRadius: 22 },
  initials: { color: '#625d72', fontSize: 15, fontWeight: '600' },
  badge: { position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#ffffff', backgroundColor: '#9a97a3' },
  badgeFound: { backgroundColor: '#5141ca' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: '#191635', fontSize: 15, fontWeight: '600' },
  muted: { color: '#625d72' },
  detail: { color: '#625d72', fontSize: 13, lineHeight: 18 },
  time: { alignSelf: 'flex-start', paddingTop: 12, color: '#77737f', fontSize: 12, fontVariant: ['tabular-nums'] },
});
