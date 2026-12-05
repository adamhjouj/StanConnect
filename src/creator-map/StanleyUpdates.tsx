import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, Clock, SearchX } from '../ui/icons';
import type { ResearchUpdate } from './researchUpdates';

const icons = { queued: Clock, found: Check, missed: SearchX };

/** What Stanley is doing with your contacts, newest first. Fills the space under the top bar while Connectly is open. */
export function StanleyUpdates({ updates, bottom }: { updates: ResearchUpdate[]; bottom: number }) {
  return <ScrollView contentContainerStyle={[styles.list, { paddingBottom: bottom + 16 }]}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    <Text accessibilityRole="header" style={styles.heading}>What Stanley is up to</Text>
    {updates.map(update => {
      const Icon = update.state === 'working' ? null : icons[update.state];
      return <View key={update.id} accessible accessibilityLiveRegion={update.state === 'working' ? 'polite' : 'none'}
        accessibilityLabel={[update.title, update.detail].filter(Boolean).join('. ')} style={styles.row}>
        <View style={[styles.mark, update.state === 'found' && styles.found]}>
          {Icon ? <Icon size={16} color={update.state === 'found' ? '#ffffff' : '#625d72'} aria-hidden />
            : <ActivityIndicator size="small" color="#5141ca" />}
        </View>
        <View style={styles.text}>
          <Text style={[styles.title, update.state === 'queued' && styles.muted]}>{update.title}</Text>
          {!!update.detail && <Text style={styles.detail}>{update.detail}</Text>}
        </View>
      </View>;
    })}
  </ScrollView>;
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: 672, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 18, gap: 16 },
  heading: { color: '#191635', fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  mark: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f1f3' },
  found: { backgroundColor: '#5141ca' },
  text: { flex: 1, minWidth: 0, gap: 2, paddingTop: 5 },
  title: { color: '#191635', fontSize: 15, fontWeight: '600', lineHeight: 20 },
  muted: { color: '#625d72', fontWeight: '500' },
  detail: { color: '#625d72', fontSize: 13, lineHeight: 18 },
});
