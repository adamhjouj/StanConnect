import { StatusBar } from 'expo-status-bar';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';
import type { CreatorMapStatus } from '../../web/lib/contracts/creator-map';
import { ArrowRight, ArrowUpRight, Focus, MapPin, Sparkles, UserRoundPlus, X } from '../ui/icons';
import { AskConnect, type AskState } from './AskConnect';
import { MapAvatar, NetworkGlobe } from './Globe';
import { useMapInsets } from './insets';
import { personLabel, webColors, type ContactSearch, type WebPerson } from './people';

type ScreenProps = {
  people: WebPerson[];
  active: boolean;
  status: CreatorMapStatus | undefined;
  networkError: boolean;
  contactError: string;
  adding: boolean;
  contactSearch?: ContactSearch;
  selection?: WebPerson;
  ask: AskState;
  nextLabel?: string;
  onContinue?: () => void;
  onConnect?: () => void;
  onRetry: () => void;
  onAdd?: () => void;
  onRemove?: () => void;
  onSearch?: () => void;
  onToggleSocial?: (profile: SocialProfile) => void;
  onClearError: () => void;
  onSelect: (person?: WebPerson) => void;
  onAsk: (query: string) => void;
  onDismissAsk: () => void;
};

export function CreatorMapScreen({
  people, active, status, networkError, contactError, adding, contactSearch, selection, ask, nextLabel, onContinue, onConnect,
  onRetry, onAdd, onRemove, onSearch, onToggleSocial, onClearError, onSelect, onAsk, onDismissAsk,
}: ScreenProps) {
  const { bottom, left, right, top } = useMapInsets();
  const [view, setView] = useState<readonly [number, number] | null>(null);
  // Fly to each place Ask Connect finds, once.
  const askPlace = ask.status === 'searching' || ask.status === 'done' ? ask.place : null;
  const [flownTo, setFlownTo] = useState(askPlace);
  if (askPlace !== flownTo) {
    setFlownTo(askPlace);
    if (askPlace) setView([askPlace.lng, askPlace.lat]);
  }
  const creators = people.filter(person => person.kind === 'creator').length;
  const contacts = people.filter(person => person.kind === 'contact').length;
  const found = people.filter(person => person.kind === 'found').length;
  const result = status?.status === 'ready' ? status.result : undefined;
  const place = !selection || selection.kind === 'you' ? null : selection.kind === 'contact' ? selection.contact.place : selection.profile.place;
  const lowerInset = bottom + 15;
  const upperInset = top + 16;
  const message = networkError ? 'Reconnecting to Stanley…'
    : status?.status === 'pending' ? 'Stanley is finding similar creators…'
    : status?.status === 'failed' ? 'Stanley couldn’t finish looking for creators.'
    : status?.status === 'unavailable' ? 'Creator suggestions are unavailable.'
    : status?.status === 'ready' && !result?.matches.length ? 'Stanley hasn’t found any close matches yet.' : null;

  return <View style={styles.screen}>
    {active && Platform.OS !== 'web' && <StatusBar style="dark" />}
    <NetworkGlobe people={people} view={view} searching={ask.status === 'searching'} active={active} selected={selection?.id}
      onSelect={onSelect} onFocus={setView} />
    <View pointerEvents="box-none" style={[styles.header, { top: upperInset, left: left + 16, right: right + 16 }]}>
      <AskConnect state={ask} onAsk={onAsk} onDismiss={onDismissAsk} />
      <View pointerEvents="box-none" style={styles.headingRow}>
        <View pointerEvents="none" style={styles.legend}>
          <Legend color={webColors.creator} count={creators} label="Inspired" />
          <Legend color={webColors.contact} count={contacts} label="Contacts" />
          {found > 0 && <Legend color={webColors.found} count={found} label="Found" />}
        </View>
        {onAdd && <Pressable accessibilityRole="button" accessibilityLabel="Link contact"
          accessibilityState={{ busy: adding, disabled: adding }} disabled={adding} onPress={onAdd}
          style={({ pressed }) => [styles.add, (pressed || adding) && styles.mutedPress]}>
          <UserRoundPlus size={17} color="#ffffff" aria-hidden />
          <Text style={styles.addText}>Link contact</Text>
        </Pressable>}
      </View>
      {contactError ? <View style={styles.notice}>
        <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{contactError}</Text>
        <IconButton label="Dismiss message" onPress={onClearError}><X size={17} color="#625d72" /></IconButton>
      </View> : null}
    </View>
    <View pointerEvents="box-none" style={[styles.bottom, { bottom: lowerInset, left: left + 15, right: right + 15 }]}>
      <View pointerEvents="box-none" style={styles.bottomRow}>
        <View pointerEvents="box-none" style={styles.messages}>
          {!selection && (message || onConnect) ? <View style={styles.notice}>
            {onConnect ? <Pressable accessibilityRole="button" onPress={onConnect} style={linkStyle}>
              <Text style={styles.link}>Connect Instagram</Text><ArrowRight size={16} color="#5141ca" />
            </Pressable> : <>
              {status?.status === 'pending' && !networkError
                ? <ActivityIndicator size="small" color={webColors.creator} />
                : <Sparkles size={16} color={webColors.creator} />}
              <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{message}</Text>
              {status?.status === 'failed' && !networkError && <Pressable accessibilityRole="button" onPress={onRetry} style={linkStyle}>
                <Text style={styles.link}>Retry</Text>
              </Pressable>}
            </>}
          </View> : null}
          {!selection && <Text pointerEvents="none" style={styles.hint}>
            {view ? 'Tap someone to see who they are' : 'Drag to spin · Tap a group to zoom in'}
          </Text>}
        </View>
        {view && <View style={styles.controls}>
          <IconButton label="Show the whole globe" onPress={() => { onSelect(); setView(null); }}>
            <Focus size={18} color="#5141ca" />
          </IconButton>
        </View>}
      </View>
      {onContinue && <Pressable accessibilityRole="button" onPress={onContinue}
        style={({ pressed }) => [styles.continue, pressed && styles.mutedPress]}>
        <Text style={styles.continueText}>{nextLabel}</Text><ArrowRight size={19} color="#ffffff" />
      </Pressable>}
    </View>
    {selection && <Sheet onClose={() => onSelect()} header={<View style={styles.identity}>
      <MapAvatar person={selection} size={56} />
      <View style={styles.identityText}>
        <Text accessibilityRole="header" numberOfLines={2} style={styles.name}>
          {selection.kind === 'you' ? selection.profile.name || 'You' : personLabel(selection)}
        </Text>
        <Text style={[styles.category, { color: webColors[selection.kind] }]}>
          {selection.kind === 'creator' || selection.kind === 'found'
            ? `@${selection.profile.handle} · ${selection.kind === 'found' ? 'Found by Connect' : 'Inspired contact'}`
            : selection.kind === 'contact' ? 'Direct contact' : selection.profile.handle ? `@${selection.profile.handle}` : 'Your profile'}
        </Text>
      </View>
      <IconButton label="Close details" onPress={() => onSelect()}><X size={20} color="#625d72" /></IconButton>
    </View>}>
      {!!place && <View style={styles.place}>
        <MapPin size={15} color="#625d72" aria-hidden /><Text style={styles.noticeBody}>{place.name}</Text>
      </View>}
      {(selection.kind === 'creator' || selection.kind === 'found') && <ScrollView style={styles.detailScroll} nestedScrollEnabled>
        <Text style={styles.detailBody}>{selection.profile.reason}</Text>
        {selection.profile.topics.length > 0 && <View style={styles.topics}>{selection.profile.topics.map((topic, index) =>
          <Text key={index} style={styles.topic}>{topic}</Text>)}</View>}
      </ScrollView>}
      {(selection.kind === 'creator' || selection.kind === 'found') && <Pressable accessibilityRole="link" style={linkStyle}
        onPress={() => void Linking.openURL(`https://www.instagram.com/${encodeURIComponent(selection.profile.handle)}/`).catch(() => {})}>
        <Text style={styles.link}>View on Instagram</Text><ArrowUpRight size={16} color="#5141ca" />
      </Pressable>}
      {selection.kind === 'you' && result?.lane && <ScrollView style={styles.detailScroll}>
        <Text style={styles.detailBody}>{result.lane}</Text>
      </ScrollView>}
      {selection.kind === 'contact' && <>
        <ContactProfiles profiles={selection.contact.profiles ?? []} search={contactSearch} onSearch={onSearch}
          onToggle={onToggleSocial} disabled={adding} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: adding || contactSearch?.status === 'loading' }}
          disabled={adding || contactSearch?.status === 'loading'} onPress={onRemove} style={linkStyle}>
          <Text style={styles.link}>Unlink contact</Text>
        </Pressable>
      </>}
    </Sheet>}
  </View>;
}

/** Slides up over the map. Swipe it down, tap the map or close it to dismiss. */
function Sheet({ onClose, header, children }: { onClose: () => void; header: ReactNode; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const [drag] = useState(() => new Animated.Value(0));
  // Only the grabber and header drag, so the sheet's own lists still scroll.
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 8 && dy > Math.abs(dx),
    onPanResponderMove: (_, { dy }) => drag.setValue(Math.max(dy, 0)),
    onPanResponderRelease: (_, { dy, vy }) => {
      if (dy > 80 || vy > 1) onClose();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
    },
  }));
  return <Modal transparent visible statusBarTranslucent navigationBarTranslucent
    animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={onClose}>
    <View style={styles.sheetFrame}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View accessibilityViewIsModal style={[styles.sheet, { transform: [{ translateY: drag }] }]}>
        <SafeAreaView edges={['bottom']} style={styles.sheetBody}>
          <View {...pan.panHandlers} style={styles.handle}>
            <View style={styles.grabber} />
            {header}
          </View>
          {children}
        </SafeAreaView>
      </Animated.View>
    </View>
  </Modal>;
}

function ContactProfiles({ profiles, search, onSearch, onToggle, disabled }: {
  profiles: SocialProfile[];
  search?: ContactSearch;
  onSearch?: () => void;
  onToggle?: (profile: SocialProfile) => void;
  disabled: boolean;
}) {
  const suggestions = search?.status === 'ready'
    ? search.profiles.filter(profile => !profiles.some(saved => saved.url === profile.url)) : [];
  const searchMessage = search?.status === 'loading' ? 'Looking for public social profiles…'
    : search?.status === 'error' ? 'Search couldn’t finish. Try again.'
    : search?.status === 'unavailable' ? 'Public profile search is currently unavailable.'
    : search?.status === 'invalid-name' ? 'This contact’s name couldn’t be used for public search.'
    : search?.status === 'ready' && !search.profiles.length ? 'No likely public profiles found.' : null;

  return <ScrollView style={styles.profileScroll} nestedScrollEnabled>
    {profiles.map(profile => <SocialRow key={profile.url} profile={profile} action="Remove" onToggle={onToggle} disabled={disabled} />)}
    {suggestions.length > 0 && <>
      <Text style={styles.noticeBody}>Open a possible match to check that it belongs to this contact before saving it.</Text>
      {suggestions.map(profile => <SocialRow key={profile.url} profile={profile} action="Save" onToggle={onToggle} disabled={disabled} />)}
    </>}
    {searchMessage && <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{searchMessage}</Text>}
    {search?.status !== 'loading' && search?.status !== 'invalid-name' && onSearch && <>
      <Text style={styles.noticeBody}>Search shares this contact’s name with OpenAI.</Text>
      <Pressable accessibilityRole="button" onPress={onSearch} style={linkStyle}>
        <Text style={styles.link}>Find public socials</Text><ArrowRight size={16} color="#5141ca" />
      </Pressable>
    </>}
  </ScrollView>;
}

function SocialRow({ profile, action, onToggle, disabled }: {
  profile: SocialProfile; action: 'Save' | 'Remove'; onToggle?: (profile: SocialProfile) => void; disabled: boolean;
}) {
  return <View style={styles.socialRow}>
    <Pressable accessibilityRole="link" style={({ pressed }) => [linkStyle({ pressed }), styles.socialLink]}
      onPress={() => void Linking.openURL(profile.url).catch(() => {})}>
      <Text style={[styles.link, styles.profileLabel]} numberOfLines={1}>{profile.platform} · {profile.account}</Text><ArrowUpRight size={15} color="#5141ca" />
    </Pressable>
    {onToggle && <Pressable accessibilityRole="button" accessibilityLabel={`${action} ${profile.platform} profile ${profile.account}`}
      accessibilityState={{ disabled }} disabled={disabled} onPress={() => onToggle(profile)}
      style={({ pressed }) => linkStyle({ pressed: pressed || disabled })}>
      <Text style={styles.link}>{action}</Text>
    </Pressable>}
  </View>;
}

function Legend({ color, count, label }: { color: string; count: number; label: string }) {
  return <View style={styles.legendItem}>
    <View style={[styles.dot, { backgroundColor: color }]} />
    <Text style={styles.legendText}>{label} <Text style={{ color }}>{count}</Text></Text>
  </View>;
}

function IconButton({ label, children, onPress }: { label: string; children: ReactNode; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>{children}</Pressable>;
}

function linkStyle({ pressed }: { pressed: boolean }) {
  return [styles.connect, pressed && styles.mutedPress];
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#f7f7f8' },
  header: { position: 'absolute', gap: 10 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  add: { minHeight: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 7, paddingHorizontal: 13, backgroundColor: '#5141ca' },
  addText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  legend: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7, borderColor: '#e6e6e9', borderWidth: 1,
    borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#ffffff' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: '#3f3d4a', fontSize: 12, fontWeight: '600' },
  bottom: { position: 'absolute', alignItems: 'stretch', gap: 8 },
  bottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 },
  messages: { flex: 1, alignItems: 'flex-start', gap: 8 },
  controls: { flexDirection: 'row', borderWidth: 1, borderRadius: 15, borderColor: '#e6e6e9', backgroundColor: '#ffffff' },
  icon: { justifyContent: 'center', alignItems: 'center', width: 44, height: 44, borderRadius: 13 },
  pressed: { backgroundColor: '#f1f1f3' },
  mutedPress: { opacity: 0.72 },
  hint: { color: '#625d72', fontSize: 11, padding: 6, borderRadius: 7, overflow: 'hidden', backgroundColor: '#ffffff' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 5,
    minHeight: 44, borderWidth: 1, borderColor: '#e6e6e9', borderRadius: 14, backgroundColor: '#ffffff' },
  noticeBody: { flexShrink: 1, color: '#3f3d4a', fontSize: 12, lineHeight: 17 },
  sheetFrame: { flex: 1, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '80%', alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    backgroundColor: '#ffffff', boxShadow: '0 -6px 24px rgba(25, 22, 53, 0.14)' },
  sheetBody: { flexShrink: 1, paddingHorizontal: 18, paddingBottom: 12, gap: 10 },
  handle: { gap: 10, paddingTop: 8 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#d9d8de' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  identityText: { flex: 1, gap: 3 },
  name: { color: '#191635', fontWeight: '700', fontSize: 18 },
  category: { fontSize: 12, fontWeight: '600' },
  detailScroll: { flexGrow: 0, flexShrink: 1 },
  profileScroll: { flexGrow: 0, flexShrink: 1 },
  socialRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  socialLink: { flex: 1, minWidth: 0 },
  profileLabel: { flexShrink: 1 },
  detailBody: { color: '#3f3d4a', fontSize: 14, lineHeight: 19 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, gap: 5 },
  topic: { color: '#3f3d4a', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, overflow: 'hidden',
    backgroundColor: '#f1f1f3', fontSize: 11 },
  connect: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 5 },
  link: { color: '#5141ca', fontWeight: '700', fontSize: 13 },
  continue: { width: '100%', maxWidth: 560, alignSelf: 'center', minHeight: 49, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, borderRadius: 14, backgroundColor: '#5141ca', paddingHorizontal: 12, paddingVertical: 8 },
  continueText: { color: '#ffffff', fontWeight: '800', fontSize: 14, flexShrink: 1, textAlign: 'center' },
});
