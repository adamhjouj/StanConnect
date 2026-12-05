import { StatusBar } from 'expo-status-bar';
import { useRef, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';
import type { CreatorMapStatus } from '../../web/lib/contracts/creator-map';
import { ArrowRight, ArrowUpRight, Focus, Minus, Plus, Sparkles, UserRoundPlus, X } from '../ui/icons';
import type { Camera } from './camera';
import { CreatorGraph, MapAvatar } from './Graph';
import { personLabel, webColors, type ContactSearch, type WebPerson } from './people';
import { useMapInsets } from './Viewport';

type ScreenProps = {
  people: WebPerson[];
  active: boolean;
  status: CreatorMapStatus | undefined;
  networkError: boolean;
  contactError: string;
  adding: boolean;
  contactSearch?: ContactSearch;
  selection?: WebPerson;
  focus?: WebPerson;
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
};

export function CreatorMapScreen({
  people, active, status, networkError, contactError, adding, contactSearch, selection, focus, nextLabel, onContinue, onConnect,
  onRetry, onAdd, onRemove, onSearch, onToggleSocial, onClearError, onSelect,
}: ScreenProps) {
  const { bottom, left, right, top } = useMapInsets();
  const camera = useRef<Camera>(null);
  const creators = people.filter(person => person.kind === 'creator').length;
  const contacts = people.filter(person => person.kind === 'contact').length;
  const result = status?.status === 'ready' ? status.result : undefined;
  const lowerInset = bottom + 15;
  const upperInset = top + 16;
  const message = networkError ? 'Reconnecting to Stanley…'
    : status?.status === 'pending' ? 'Stanley is finding similar creators…'
    : status?.status === 'failed' ? 'Stanley couldn’t finish looking for creators.'
    : status?.status === 'unavailable' ? 'Creator suggestions are unavailable.'
    : status?.status === 'ready' && !result?.matches.length ? 'Stanley hasn’t found any close matches yet.' : null;

  return <View style={styles.screen}>
    {active && Platform.OS !== 'web' && <StatusBar style="light" />}
    <CreatorGraph people={people} top={upperInset + 85} bottom={lowerInset + (onContinue ? 94 : 62)}
      camera={camera} selected={selection?.id} focus={focus} onSelect={onSelect} />
    <View pointerEvents="box-none" style={[styles.header, { top: upperInset, left: left + 20, right: right + 20 }]}>
      <View pointerEvents="box-none" style={styles.headingRow}>
        <Text accessibilityRole="header" style={styles.title}>Your web</Text>
        {onAdd && <Pressable accessibilityRole="button" accessibilityLabel="Link contact"
          accessibilityState={{ busy: adding, disabled: adding }} disabled={adding} onPress={onAdd}
          style={({ pressed }) => [styles.add, (pressed || adding) && styles.mutedPress]}>
          <UserRoundPlus size={17} color="#15253c" aria-hidden />
          <Text style={styles.addText}>Link contact</Text>
        </Pressable>}
      </View>
      <View pointerEvents="none" style={styles.legend}>
        <Legend color={webColors.creator} count={creators} label="Inspired contacts" dashed />
        <Legend color={webColors.contact} count={contacts} label="Direct contacts" />
      </View>
      {contactError ? <View style={styles.notice}>
        <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{contactError}</Text>
        <IconButton label="Dismiss message" onPress={onClearError}><X size={17} color="#f1ebff" /></IconButton>
      </View> : null}
    </View>
    <View pointerEvents="box-none" style={[styles.bottom, { bottom: lowerInset, left: left + 15, right: right + 15 }]}>
      <View pointerEvents="box-none" style={styles.bottomRow}>
        <View pointerEvents="box-none" style={styles.messages}>
          {!selection && (message || onConnect) ? <View style={styles.notice}>
            {onConnect ? <Pressable accessibilityRole="button" onPress={onConnect} style={linkStyle}>
              <Text style={styles.link}>Connect Instagram</Text><ArrowRight size={16} color="#adf0fc" />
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
            {Platform.OS === 'web' ? 'Drag to explore · Scroll to zoom' : 'Drag to explore · Pinch to zoom'}
          </Text>}
        </View>
        <View style={styles.controls}>
          <IconButton label="Zoom in" onPress={() => camera.current?.zoom(1.3)}><Plus size={19} color="#f1ebff" /></IconButton>
          <IconButton label="Zoom out" onPress={() => camera.current?.zoom(1 / 1.3)}><Minus size={19} color="#f1ebff" /></IconButton>
          <IconButton label="Reset view" onPress={() => { onSelect(); camera.current?.reset(); }}><Focus size={18} color="#adf0fc" /></IconButton>
        </View>
      </View>
      {selection && <View style={styles.detail}>
        <View style={styles.identity}>
          <MapAvatar person={selection} size={44} />
          <View style={styles.identityText}>
            <Text accessibilityRole="header" numberOfLines={2} style={styles.name}>
              {selection.kind === 'you' ? selection.profile.name || 'You' : personLabel(selection)}
            </Text>
            <Text style={[styles.category, { color: webColors[selection.kind] }]}>
              {selection.kind === 'creator' ? `@${selection.profile.handle} · Inspired contact`
                : selection.kind === 'contact' ? 'Direct contact' : selection.profile.handle ? `@${selection.profile.handle}` : 'Your profile'}
            </Text>
          </View>
          <IconButton label="Close details" onPress={() => onSelect()}><X size={20} color="#f1ebff" /></IconButton>
        </View>
        {selection.kind === 'creator' && <ScrollView style={styles.detailScroll} nestedScrollEnabled>
          <Text style={styles.detailBody}>{selection.profile.reason}</Text>
          {selection.profile.topics.length > 0 && <View style={styles.topics}>{selection.profile.topics.map((topic, index) =>
            <Text key={index} style={styles.topic}>{topic}</Text>)}</View>}
        </ScrollView>}
        {selection.kind === 'creator' && <Pressable accessibilityRole="link" style={linkStyle}
          onPress={() => void Linking.openURL(`https://www.instagram.com/${encodeURIComponent(selection.profile.handle)}/`).catch(() => {})}>
          <Text style={styles.link}>View on Instagram</Text><ArrowUpRight size={16} color="#adf0fc" />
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
      </View>}
      {onContinue && <Pressable accessibilityRole="button" onPress={onContinue}
        style={({ pressed }) => [styles.continue, pressed && styles.mutedPress]}>
        <Text style={styles.continueText}>{nextLabel}</Text><ArrowRight size={19} color="#141b32" />
      </Pressable>}
    </View>
  </View>;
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
        <Text style={styles.link}>Find public socials</Text><ArrowRight size={16} color="#adf0fc" />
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
      <Text style={[styles.link, styles.profileLabel]} numberOfLines={1}>{profile.platform} · {profile.account}</Text><ArrowUpRight size={15} color="#adf0fc" />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`${action} ${profile.platform} profile ${profile.account}`}
      accessibilityState={{ disabled }} disabled={disabled} onPress={() => onToggle?.(profile)}
      style={({ pressed }) => linkStyle({ pressed: pressed || disabled })}>
      <Text style={styles.link}>{action}</Text>
    </Pressable>
  </View>;
}

function Legend({ color, count, label, dashed }: { color: string; count: number; label: string; dashed?: boolean }) {
  return <View style={styles.legendItem}>
    <View style={styles.legendLine}>{dashed ? [0, 1, 2].map(dash => <View key={dash} style={[styles.dash, { backgroundColor: color }]} />)
      : <View style={[styles.solidLine, { backgroundColor: color }]} />}</View>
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
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#0c0e21' },
  header: { position: 'absolute', gap: 13 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontWeight: '800', fontSize: 37, letterSpacing: -1.8, color: '#f8f4ff', flexShrink: 1 },
  add: { minHeight: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 7, paddingHorizontal: 13, backgroundColor: '#b4f2db' },
  addText: { color: '#15253c', fontWeight: '700', fontSize: 13 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7, borderColor: '#343652', borderWidth: 1,
    borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#181a32' },
  legendLine: { flexDirection: 'row', gap: 2, width: 16 },
  dash: { width: 4, height: 2, borderRadius: 1 },
  solidLine: { width: 16, height: 2, borderRadius: 1 },
  legendText: { color: '#e1dff3', fontSize: 12, fontWeight: '600' },
  bottom: { position: 'absolute', alignItems: 'stretch', gap: 8 },
  bottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 },
  messages: { flex: 1, alignItems: 'flex-start', gap: 8 },
  controls: { flexDirection: 'row', borderWidth: 1, borderRadius: 15, borderColor: '#3b3d5f', backgroundColor: '#191c36' },
  icon: { justifyContent: 'center', alignItems: 'center', width: 44, height: 44, borderRadius: 13 },
  pressed: { backgroundColor: '#343657' },
  mutedPress: { opacity: 0.72 },
  hint: { color: '#c5c5e3', fontSize: 11, padding: 6, borderRadius: 7, overflow: 'hidden', backgroundColor: '#121529' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 5,
    minHeight: 44, borderWidth: 1, borderColor: '#37395a', borderRadius: 14, backgroundColor: '#191c36' },
  noticeBody: { flexShrink: 1, color: '#e0dff4', fontSize: 12, lineHeight: 17 },
  detail: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 12, borderWidth: 1, borderColor: '#494b6e',
    borderRadius: 18, backgroundColor: '#20223e', gap: 7 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  identityText: { flex: 1, gap: 3 },
  name: { color: '#fbf7ff', fontWeight: '700', fontSize: 18 },
  category: { fontSize: 12, fontWeight: '600' },
  detailScroll: { maxHeight: 128 },
  profileScroll: { maxHeight: 166 },
  socialRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  socialLink: { flex: 1, minWidth: 0 },
  profileLabel: { flexShrink: 1 },
  detailBody: { color: '#eeedf7', fontSize: 14, lineHeight: 19 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, gap: 5 },
  topic: { color: '#ecdfff', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, overflow: 'hidden',
    backgroundColor: '#373051', fontSize: 11 },
  connect: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 5 },
  link: { color: '#adf0fc', fontWeight: '700', fontSize: 13 },
  continue: { width: '100%', maxWidth: 560, alignSelf: 'center', minHeight: 49, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, borderRadius: 14, backgroundColor: '#bdf2fd', paddingHorizontal: 12, paddingVertical: 8 },
  continueText: { color: '#141b32', fontWeight: '800', fontSize: 14, flexShrink: 1, textAlign: 'center' },
});
