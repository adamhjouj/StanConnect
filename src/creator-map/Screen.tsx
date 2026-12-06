import { stan } from '../ui/theme';
import { StatusBar } from 'expo-status-bar';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions, type ScrollViewProps } from 'react-native';
import Reanimated, { ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';
import type { CreatorMapStatus } from '../../web/lib/contracts/creator-map';
import { RoundButton } from '../circle/MemberTabs';
import { ConnectTitle } from '../ui/BrandLockup';
import { GlobeGlow } from '../ui/GlobeGlow';
import { ArrowRight, ArrowUpRight, Ellipsis, Focus, Info, MapPin, Search, X } from '../ui/glyphs';
import { buttonFeedback, easeInOut } from '../ui/nativeMotion';
import { AskConnect, type AskState } from './AskConnect';
import { MapAvatar, NetworkGlobe } from './Globe';
import { useMapInsets } from './insets';
import { nearby, personLabel, personPlace, webColors, type ContactSearch, type LngLat, type WebPerson } from './people';
import type { ResearchActivity } from './researchUpdates';
import { StanleyUpdates } from './StanleyUpdates';

type ScreenProps = {
  people: WebPerson[];
  active: boolean;
  onboarding: boolean;
  status: CreatorMapStatus | undefined;
  networkError: boolean;
  contactError: string;
  updatingContact: boolean;
  contactSearch?: ContactSearch;
  selection?: WebPerson;
  ask: AskState;
  nextLabel?: string;
  onContinue?: () => void;
  onRetry: () => void;
  onRemove?: () => void;
  onSearch?: () => void;
  onToggleSocial?: (profile: SocialProfile) => void;
  onClearError: () => void;
  onSelect: (person?: WebPerson) => void;
  onAsk: (query: string) => void;
  onDismissAsk: () => void;
  /** The list under the globe. `focus` flies to a person and opens their details; `scroll` lets the list shrink the globe. */
  feed?: (stage: {
    focus: (person: WebPerson, videoUrl?: string) => void;
    /** Flies the globe to a place without picking anyone, or back to the whole globe with null. */
    fly: (place: LngLat | null) => void;
    view: LngLat | null;
    scroll: ScrollViewProps;
  }) => ReactNode;
  /** What Stanley has been doing with your contacts. Connectly shows it in place of the globe and the feed. */
  research?: ResearchActivity | null;
};

const BAR = 64;
// The globe's height once the feed is scrolled.
const SMALL = 112;
// The room Connectly's question bar needs under the top bar once the globe is hidden.
const ASK = 72;
// People this close, in degrees, count as being in the same place.
const SAME_PLACE = 0.6;

export function CreatorMapScreen({
  people, active, onboarding, status, networkError, contactError, updatingContact, contactSearch, selection, ask, nextLabel, onContinue,
  onRetry, onRemove, onSearch, onToggleSocial, onClearError, onSelect, onAsk, onDismissAsk, feed, research,
}: ScreenProps) {
  const { bottom, left, right, top } = useMapInsets();
  const [view, setView] = useState<readonly [number, number] | null>(null);
  const [focusedVideo, setFocusedVideo] = useState<string>();
  // Fly to each place Connectly finds, once.
  const askPlace = ask.status === 'searching' || ask.status === 'done' ? ask.place : null;
  const [flownTo, setFlownTo] = useState(askPlace);
  if (askPlace !== flownTo) {
    setFlownTo(askPlace);
    if (askPlace) setView([askPlace.lng, askPlace.lat]);
  }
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
  const showNotice = !selection && message && (onboarding || (!networkError && status?.status === 'failed'));
  const near = selection && place ? nearby(people, selection, SAME_PLACE) : [];

  // With a feed, the globe sits under the top bar and shrinks once the feed is scrolled.
  const { height: windowHeight } = useWindowDimensions();
  const [small, setSmall] = useState(false);
  const [asking, setAsking] = useState(false);
  const shrink = useSharedValue(0);
  const hide = useSharedValue(0);
  const dragFrom = useSharedValue(0);
  const globeHeight = Math.round(Math.min(Math.max(windowHeight * 0.42, 240), 440));
  const barBottom = top + BAR;
  // With Connectly open, Stanley's updates take the place of the globe and the feed. A question brings the globe back to fly to its place.
  const showUpdates = asking && !!research && ask.status === 'idle';
  const working = !!research?.now;
  useEffect(() => {
    hide.value = withTiming(showUpdates ? 1 : 0, { duration: 260, easing: easeInOut, reduceMotion: ReduceMotion.System });
  }, [hide, showUpdates]);
  // The GL surface keeps its size and is scaled, so shrinking or hiding it never rebuilds it.
  const stageStyle = useAnimatedStyle(() => {
    const open = globeHeight - (globeHeight - SMALL) * shrink.value;
    return { height: barBottom + open + (ASK - open) * hide.value };
  });
  const globeStyle = useAnimatedStyle(() => ({ opacity: 1 - hide.value, transform: [
    { translateY: -(globeHeight - SMALL) / 2 * shrink.value }, { scale: 1 - (1 - SMALL / globeHeight) * shrink.value }] }));
  const fade = useAnimatedStyle(() => ({ opacity: 1 - shrink.value }));
  const resize = (next: boolean) => {
    setSmall(next);
    shrink.value = withTiming(next ? 1 : 0, { duration: 260, easing: easeInOut, reduceMotion: ReduceMotion.System });
  };
  const scroll: ScrollViewProps = {
    scrollEventThrottle: 16,
    keyboardDismissMode: 'on-drag',
    onScrollBeginDrag: event => { dragFrom.value = event.nativeEvent.contentOffset.y; },
    onScroll: event => { if (!small && event.nativeEvent.contentOffset.y > 24) resize(true); },
    // ponytail: the globe comes back on a pull down from the top (or a tap on it), not on reaching the top, so a short
    // list can't flicker between sizes as it bounces. Drive it from the scroll offset if that ever feels sticky.
    onScrollEndDrag: event => { if (small && dragFrom.value <= 0 && event.nativeEvent.contentOffset.y <= 0) resize(false); },
  };
  const select = (person?: WebPerson) => {
    setFocusedVideo(undefined);
    onSelect(person);
  };
  const focus = (person: WebPerson, videoUrl?: string) => {
    resize(false);
    setView(personPlace(person));
    setFocusedVideo(videoUrl);
    onSelect(person);
  };
  const fly = (place: LngLat | null) => {
    resize(false);
    select();
    setView(place);
  };
  const globe = <NetworkGlobe people={people} view={view} searching={ask.status === 'searching'} active={active} selected={selection?.id}
    onSelect={select} onFocus={setView} />;

  return <View style={styles.screen}>
    {active && Platform.OS !== 'web' && <StatusBar style="dark" />}
    {feed ? <>
      <Reanimated.View style={[styles.stage, stageStyle]}>
        <Reanimated.View style={[styles.globe, { top: barBottom, height: globeHeight }, globeStyle]}><GlobeGlow />{globe}</Reanimated.View>
        {small && !showUpdates && <Pressable accessibilityRole="button" accessibilityLabel="Show the globe" onPress={() => resize(false)}
          style={[StyleSheet.absoluteFill, { top: barBottom }]} />}
        <View style={[styles.topBar, { marginTop: top, paddingLeft: left + 16, paddingRight: right + 16 }]}>
          {/* The More menu has nothing in it yet. */}
          <RoundButton label="More" icon={Ellipsis} onPress={() => {}} />
          <ConnectTitle />
          <RoundButton label={asking ? 'Close Connectly' : 'Connectly'} icon={asking ? X : Search} onPress={() => {
            if (asking) onDismissAsk();
            else resize(false);
            setAsking(!asking);
          }}>
            {working && !asking && <View pointerEvents="none" style={styles.workingDot} />}
          </RoundButton>
        </View>
        {(asking || contactError) ? <View pointerEvents="box-none" style={[styles.header, { top: barBottom + 4, left: left + 16, right: right + 16 }]}>
          {/* The keyboard stays down while there are updates to read. */}
          {asking && <AskConnect state={ask} autoFocus={!research} onAsk={onAsk} onDismiss={onDismissAsk} />}
          {contactError ? <View style={styles.notice}>
            <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{contactError}</Text>
            <IconButton label="Dismiss message" onPress={onClearError}><X size={17} color={stan.muted} /></IconButton>
          </View> : null}
        </View> : null}
        {(view || showNotice) && !showUpdates ? <Reanimated.View pointerEvents={small ? 'none' : 'box-none'}
          style={[styles.bottom, styles.bottomRow, { bottom: 12, left: left + 16, right: right + 16 }, fade]}>
          {showNotice ? <View style={[styles.notice, styles.mapNotice]}>
            <Info size={16} color={webColors.creator} />
            <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{message}</Text>
            <Pressable accessibilityRole="button" onPress={onRetry} style={linkStyle}><Text style={styles.link}>Retry</Text></Pressable>
          </View> : <View />}
          {view && <View style={styles.controls}>
            <IconButton label="Show the whole globe" onPress={() => { select(); setView(null); }}>
              <Focus size={18} color={stan.accent} />
            </IconButton>
          </View>}
        </Reanimated.View> : null}
      </Reanimated.View>
      <View style={styles.feed}>
        {showUpdates && <StanleyUpdates activity={research} bottom={bottom} />}
        {/* The feed stays mounted so it keeps its place and what it loaded. */}
        <View style={showUpdates ? styles.hidden : styles.fill}>{feed({ focus, fly, view, scroll })}</View>
      </View>
    </> : <>
    {globe}
    {(onboarding || contactError) ? <View pointerEvents="box-none" style={[styles.header, { top: upperInset, left: left + 16, right: right + 16 }]}>
      {onboarding && <>
        <AskConnect state={ask} onAsk={onAsk} onDismiss={onDismissAsk} />
        {found > 0 && <View pointerEvents="none" style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: webColors.found }]} />
          <Text style={styles.legendText}>Found <Text style={{ color: webColors.found }}>{found}</Text></Text>
        </View>}
      </>}
      {contactError ? <View style={styles.notice}>
        <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{contactError}</Text>
        <IconButton label="Dismiss message" onPress={onClearError}><X size={17} color={stan.muted} /></IconButton>
      </View> : null}
    </View> : null}
    {(view || onContinue || showNotice) ? <View pointerEvents="box-none" style={[styles.bottom, { bottom: lowerInset, left: left + 15, right: right + 15 }]}>
      <View pointerEvents="box-none" style={styles.bottomRow}>
        {showNotice ? <View style={[styles.notice, styles.mapNotice]}>
          {status?.status === 'pending' && !networkError
            ? <ActivityIndicator size="small" color={webColors.creator} />
            : <Info size={16} color={webColors.creator} />}
          <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{message}</Text>
          {status?.status === 'failed' && !networkError && <Pressable accessibilityRole="button" onPress={onRetry} style={linkStyle}>
            <Text style={styles.link}>Retry</Text>
          </Pressable>}
        </View> : null}
        {view && <View style={styles.controls}>
          <IconButton label="Show the whole globe" onPress={() => { select(); setView(null); }}>
            <Focus size={18} color={stan.accent} />
          </IconButton>
        </View>}
      </View>
      {onContinue && <PressableFeedback animation={buttonFeedback} accessibilityRole="button" onPress={onContinue} style={styles.continue}>
        <Text style={styles.continueText}>{nextLabel}</Text><ArrowRight size={19} color="#ffffff" />
      </PressableFeedback>}
    </View> : null}
    </>}
    {selection && <Sheet onClose={() => select()} header={<View style={styles.identity}>
      <MapAvatar person={selection} size={56} />
      <View style={styles.identityText}>
        <Text accessibilityRole="header" numberOfLines={2} style={styles.name}>
          {selection.kind === 'you' ? selection.profile.name || 'You' : personLabel(selection)}
        </Text>
        <Text style={[styles.category, { color: webColors[selection.kind] }]}>
          {selection.kind === 'creator' || selection.kind === 'found'
            ? `@${selection.profile.handle} · ${selection.kind === 'found' ? 'Found by Connectly' : 'Inspired contact'}`
            : selection.kind === 'contact' ? 'Direct contact' : selection.profile.handle ? `@${selection.profile.handle}` : 'Your profile'}
        </Text>
      </View>
      <IconButton label="Close details" onPress={() => select()}><X size={20} color={stan.muted} /></IconButton>
    </View>}>
      {!!place && <View style={styles.place}>
        <MapPin size={15} color={stan.muted} aria-hidden /><Text style={styles.noticeBody}>{place.name}</Text>
      </View>}
      {focusedVideo && <Pressable accessibilityRole="link" style={linkStyle}
        onPress={() => void Linking.openURL(focusedVideo).catch(() => {})}>
        <Text style={styles.link}>Watch video on Instagram</Text><ArrowUpRight size={16} color={stan.accent} />
      </Pressable>}
      {(selection.kind === 'creator' || selection.kind === 'found') && <ScrollView style={styles.detailScroll} nestedScrollEnabled>
        <Text style={styles.detailBody}>{selection.profile.reason}</Text>
        {selection.profile.topics.length > 0 && <View style={styles.topics}>{selection.profile.topics.map((topic, index) =>
          <Text key={index} style={styles.topic}>{topic}</Text>)}</View>}
      </ScrollView>}
      {(selection.kind === 'creator' || selection.kind === 'found') && <Pressable accessibilityRole="link" style={linkStyle}
        onPress={() => void Linking.openURL(`https://www.instagram.com/${encodeURIComponent(selection.profile.handle)}/`).catch(() => {})}>
        <Text style={styles.link}>View on Instagram</Text><ArrowUpRight size={16} color={stan.accent} />
      </Pressable>}
      {near.length > 0 && !!place && <View style={styles.near}>
        <Text style={styles.nearTitle}>Also in {place.name} <Text style={styles.nearCount}>{near.length}</Text></Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nearList}>
          {near.slice(0, 20).map(person => <PressableFeedback key={person.id} animation={buttonFeedback} accessibilityRole="button"
            accessibilityLabel={personLabel(person)} accessibilityHint="Shows their details" onPress={() => select(person)}
            style={styles.nearPerson}>
            <MapAvatar person={person} size={44} />
            <Text numberOfLines={1} style={styles.nearName}>{personLabel(person)}</Text>
          </PressableFeedback>)}
        </ScrollView>
      </View>}
      {selection.kind === 'you' && result?.lane && <ScrollView style={styles.detailScroll}>
        <Text style={styles.detailBody}>{result.lane}</Text>
      </ScrollView>}
      {selection.kind === 'contact' && <>
        <ContactProfiles profiles={selection.contact.profiles ?? []} search={contactSearch} onSearch={onSearch}
          onToggle={onToggleSocial} disabled={updatingContact} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: updatingContact || contactSearch?.status === 'loading' }}
          disabled={updatingContact || contactSearch?.status === 'loading'} onPress={onRemove} style={linkStyle}>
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
  const [pan] = useState(() => {
    // It settles back without a bounce, as system sheets do, carrying the speed it was let go at and stopping at rest.
    const settle = (velocity = 0) => Animated.spring(drag, { toValue: 0, velocity, overshootClamping: true, bounciness: 0, speed: 14,
      useNativeDriver: true }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 8 && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => drag.setValue(Math.max(dy, 0)),
      // A flick closes it however short the drag.
      // The gesture reports points per millisecond and the spring wants them per second.
      onPanResponderRelease: (_, { dy, vy }) => { if (dy > 80 || vy > 0.5) onClose(); else settle(vy * 1000); },
      // A drag the system takes over ends here, not in release.
      onPanResponderTerminate: () => settle(),
    });
  });
  return <Modal transparent visible statusBarTranslucent navigationBarTranslucent
    animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={onClose}>
    <View style={styles.sheetFrame}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.sheet, { transform: [{ translateY: drag }] }]}>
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
        <Text style={styles.link}>Find public socials</Text><ArrowRight size={16} color={stan.accent} />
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
      <Text style={[styles.link, styles.profileLabel]} numberOfLines={1}>{profile.platform} · {profile.account}</Text><ArrowUpRight size={15} color={stan.accent} />
    </Pressable>
    {onToggle && <Pressable accessibilityRole="button" accessibilityLabel={`${action} ${profile.platform} profile ${profile.account}`}
      accessibilityState={{ disabled }} disabled={disabled} onPress={() => onToggle(profile)}
      style={({ pressed }) => linkStyle({ pressed: pressed || disabled })}>
      <Text style={styles.link}>{action}</Text>
    </Pressable>}
  </View>;
}

function IconButton({ label, children, onPress }: { label: string; children: ReactNode; onPress: () => void }) {
  return <PressableFeedback animation={buttonFeedback} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={styles.icon}>{children}</PressableFeedback>;
}

function linkStyle({ pressed }: { pressed: boolean }) {
  return [styles.connect, pressed && styles.mutedPress];
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: stan.page },
  stage: { overflow: 'hidden' },
  fill: { flex: 1 },
  hidden: { display: 'none' },
  workingDot: { position: 'absolute', top: 0, right: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#ffffff',
    backgroundColor: stan.accent },
  // Clipped, so people the zoom pushes off the globe don't float over the bar.
  globe: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  topBar: { height: BAR, flexDirection: 'row', alignItems: 'center', gap: 8 },
  feed: { flex: 1, overflow: 'hidden', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: 'continuous', backgroundColor: '#ffffff',
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: stan.line },
  near: { gap: 8 },
  nearTitle: { color: stan.ink, fontSize: 13, fontWeight: '600' },
  nearCount: { color: stan.muted, fontWeight: '400', fontVariant: ['tabular-nums'] },
  nearList: { gap: 12 },
  nearPerson: { width: 64, alignItems: 'center', gap: 4, overflow: 'visible' },
  nearName: { maxWidth: 64, color: stan.muted, fontSize: 11 },
  header: { position: 'absolute', gap: 10 },
  legendItem: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, borderColor: stan.line, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#ffffff' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: stan.muted, fontSize: 12, fontWeight: '600' },
  bottom: { position: 'absolute', alignItems: 'stretch', gap: 8 },
  bottomRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  mapNotice: { flexShrink: 1 },
  controls: { marginLeft: 'auto', flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: 15, borderCurve: 'continuous', borderColor: stan.line, backgroundColor: '#ffffff' },
  icon: { justifyContent: 'center', alignItems: 'center', width: 44, height: 44, borderRadius: 13 },
  mutedPress: { opacity: 0.72 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 5,
    minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderColor: stan.line, borderRadius: 14, borderCurve: 'continuous', backgroundColor: '#ffffff' },
  noticeBody: { flexShrink: 1, color: stan.muted, fontSize: 12, lineHeight: 17 },
  sheetFrame: { flex: 1, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '80%', alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: 'continuous',
    backgroundColor: '#ffffff', boxShadow: '0 -6px 24px rgba(25, 22, 53, 0.14)' },
  sheetBody: { flexShrink: 1, paddingHorizontal: 18, paddingBottom: 12, gap: 10 },
  handle: { gap: 10, paddingTop: 8 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#d9d8de' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  identityText: { flex: 1, gap: 3 },
  name: { color: stan.ink, fontWeight: '700', fontSize: 18 },
  category: { fontSize: 12, fontWeight: '600' },
  detailScroll: { flexGrow: 0, flexShrink: 1 },
  profileScroll: { flexGrow: 0, flexShrink: 1 },
  socialRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  socialLink: { flex: 1, minWidth: 0 },
  profileLabel: { flexShrink: 1 },
  detailBody: { color: stan.muted, fontSize: 14, lineHeight: 19 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, gap: 5 },
  topic: { color: stan.muted, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, overflow: 'hidden',
    backgroundColor: stan.soft, fontSize: 11 },
  connect: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 5 },
  link: { color: stan.accent, fontWeight: '700', fontSize: 13 },
  continue: { width: '100%', maxWidth: 560, alignSelf: 'center', minHeight: 49, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, borderRadius: 14, borderCurve: 'continuous', backgroundColor: stan.accent, paddingHorizontal: 12, paddingVertical: 8 },
  continueText: { color: '#ffffff', fontWeight: '800', fontSize: 14, flexShrink: 1, textAlign: 'center' },
});
