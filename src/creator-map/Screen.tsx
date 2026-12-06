import { brand, font, stan, type } from '../ui/theme';
import { StatusBar } from 'expo-status-bar';
import { PressableFeedback } from 'heroui-native/pressable-feedback';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions } from 'react-native';
import Reanimated, { interpolate, ReduceMotion, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle,
  useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { SocialProfile } from '../../web/lib/contracts/contact-socials';
import type { CreatorMapStatus } from '../../web/lib/contracts/creator-map';
import { ProfileSheet, type ProfilePerson } from '../circle/Profile';
import { Press, RoundButton, StanButton } from '../ui/StanKit';
import { ConnectTitle } from '../ui/BrandLockup';
import { GlobeGlow } from '../ui/GlobeGlow';
import { ArrowRight, ArrowUpRight, Ellipsis, Focus, Info, Search, X } from '../ui/glyphs';
import { buttonFeedback, easeInOut } from '../ui/nativeMotion';
import { AskConnect, type AskState } from './AskConnect';
import { FindingPlaces } from './FindingPlaces';
import { MapAvatar, NetworkGlobe, purpleGlobe } from './Globe';
import { useMapInsets } from './insets';
import { nearby, personLabel, personPlace, webColors, type ContactSearch, type LngLat, type WebPerson } from './people';
import type { ResearchActivity } from './researchUpdates';
import { SHEET_RADIUS, SheetCorners, type StageScroll } from './StageList';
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
  /**
   * The list under the globe, drawn with `StageList`. `focus` flies to a person and opens their details; `scroll` ties the
   * list to the globe, which shrinks as the list slides up over it.
   */
  feed?: (stage: {
    focus: (person: WebPerson, videoUrl?: string) => void;
    /** Flies the globe to a place without picking anyone, or back to the whole globe with null. */
    fly: (place: LngLat | null) => void;
    view: LngLat | null;
    scroll: StageScroll;
  }) => ReactNode;
  /** What Stanley has been doing with your contacts. Connectly shows it in place of the globe and the feed. */
  research?: ResearchActivity | null;
  /** People Stanley is still finding the city of; the globe's corner counts them down. */
  locating?: WebPerson[];
};

/** Someone on your web, as the profile card shows them. */
function webProfile(person: WebPerson, { lane, video, extra }: { lane?: string | null; video?: string; extra: ReactNode }): ProfilePerson {
  const watch = video ? { label: 'Watch their new video', onPress: () => void Linking.openURL(video).catch(() => {}) } : undefined;
  if (person.kind === 'you') return { key: 'you', kind: 'you', name: person.profile.name || 'You', handle: person.profile.handle || null,
    photo: person.profile.avatar, knownFor: lane ?? null, extra };
  if (person.kind === 'contact') {
    const profiles = person.contact.profiles ?? [];
    return { key: person.id, kind: 'contact', name: personLabel(person), photo: person.profile.avatar ?? person.linkedAvatar,
      handle: profiles.find(profile => profile.platform === 'Instagram')?.account ?? null, place: person.contact.place?.name,
      platforms: profiles.map(profile => ({ platform: profile.platform, url: profile.url })), tie: 'In your contacts', extra,
      ...(watch ? { action: watch } : {}) };
  }
  return { key: person.id, kind: 'creator', name: personLabel(person), handle: person.profile.handle, photo: person.profile.avatar,
    place: person.profile.place?.name ?? person.profile.area?.name, knownFor: person.profile.reason, tags: person.profile.topics,
    tie: person.kind === 'found' ? 'Found by Connectly' : 'Makes work like yours', extra, ...(watch ? { action: watch } : {}) };
}

const BAR = 64;
// The globe's height once the feed is scrolled.
const SMALL = 112;
// The room Connectly's question bar needs under the top bar once the globe is hidden.
const ASK = 72;
// People this close, in degrees, count as being in the same place.
const SAME_PLACE = 0.6;

export function CreatorMapScreen({
  people, active, onboarding, status, networkError, contactError, updatingContact, contactSearch, selection, ask, nextLabel, onContinue,
  onRetry, onRemove, onSearch, onToggleSocial, onClearError, onSelect, onAsk, onDismissAsk, feed, research, locating = [],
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

  // With a feed, the globe sits under the top bar and the list's sheet slides up over it as it scrolls, the globe shrinking
  // to fit the room left above the sheet. It follows the list's offset frame by frame, on the UI thread.
  const { height: windowHeight } = useWindowDimensions();
  const [small, setSmall] = useState(false);
  const [asking, setAsking] = useState(false);
  const offset = useSharedValue(0);
  const hide = useSharedValue(0);
  const globeHeight = Math.round(Math.min(Math.max(windowHeight * 0.42, 240), 440));
  const collapse = globeHeight - SMALL;
  const barBottom = top + BAR;
  const list = useAnimatedRef<Reanimated.ScrollView>();
  const onScroll = useAnimatedScrollHandler(event => { offset.set(event.contentOffset.y); });
  useAnimatedReaction(() => offset.get() > collapse / 2, (now, before) => {
    if (now !== before) scheduleOnRN(setSmall, now);
  }, [collapse]);
  // With Connectly open, Stanley's updates take the place of the globe and the feed. A question brings the globe back to fly to its place.
  const showUpdates = asking && !!research && ask.status === 'idle';
  const working = !!research?.now;
  useEffect(() => {
    hide.value = withTiming(showUpdates ? 1 : 0, { duration: 260, easing: easeInOut, reduceMotion: ReduceMotion.System });
  }, [hide, showUpdates]);
  // Nothing is laid out again as the globe shrinks: the purple behind it moves up, and the GL surface keeps its size and is
  // only moved and scaled to fit, so it never redraws blank, clips or jumps. A pull past the top leaves it at full size.
  const backdropStyle = useAnimatedStyle(() => {
    const shrunk = Math.min(Math.max(offset.get(), 0), collapse);
    const room = (globeHeight - shrunk) * (1 - hide.get()) + ASK * hide.get();
    return { transform: [{ translateY: room - globeHeight }] };
  });
  const globeStyle = useAnimatedStyle(() => {
    const shrunk = Math.min(Math.max(offset.get(), 0), collapse);
    return { opacity: 1 - hide.get(), transform: [{ translateY: -shrunk / 2 }, { scale: (globeHeight - shrunk) / globeHeight }] };
  });
  // The notes on the globe ride down its lower edge and fade early, so they never sit over the small globe.
  const chromeStyle = useAnimatedStyle(() => {
    const shrunk = Math.min(Math.max(offset.get(), 0), collapse);
    return { opacity: interpolate(shrunk, [0, collapse * 0.4], [1, 0], 'clamp'), transform: [{ translateY: -shrunk }] };
  });
  const noticeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(offset.get(), [0, collapse * 0.4], [1, 0], 'clamp'),
  }));
  const expand = () => list.current?.scrollTo({ y: 0, animated: true });
  const scroll: StageScroll = { view: list, onScroll, top: globeHeight, collapse };
  const select = (person?: WebPerson) => {
    setFocusedVideo(undefined);
    onSelect(person);
  };
  const focus = (person: WebPerson, videoUrl?: string) => {
    expand();
    setView(personPlace(person));
    setFocusedVideo(videoUrl);
    onSelect(person);
  };
  const fly = (place: LngLat | null) => {
    expand();
    select();
    setView(place);
  };
  // With the feed, the globe sits on Stan's purple under a purple bar; alone (onboarding) it keeps the white page.
  const globe = <NetworkGlobe people={people} view={view} searching={ask.status === 'searching'} active={active} selected={selection?.id}
    onSelect={select} onFocus={setView} look={feed ? purpleGlobe : undefined} />;

  return <View style={styles.screen}>
    {active && Platform.OS !== 'web' && <StatusBar style={feed ? 'light' : 'dark'} />}
    {feed ? <>
      <View style={[styles.below, { top: barBottom }]}>
        {showUpdates && <View style={[styles.updates, { marginTop: ASK }]}><StanleyUpdates activity={research} bottom={bottom} /></View>}
        {/* The feed stays mounted so it keeps its place and what it loaded. */}
        <View style={showUpdates ? styles.hidden : styles.fill}>{feed({ focus, fly, view, scroll })}</View>
      </View>
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {/* Stan's purple behind the bar and the globe, down to where the sheet begins. It takes touches, so rows that have
            scrolled under it can't be pressed through it. */}
        <Reanimated.View style={[styles.backdrop, { height: barBottom + globeHeight }, backdropStyle]}>
          <View style={styles.cornersAt}><SheetCorners /></View>
        </Reanimated.View>
        <Reanimated.View pointerEvents={showUpdates ? 'none' : 'auto'}
          style={[styles.globe, { top: barBottom, height: globeHeight }, globeStyle]}>
          <GlobeGlow color={stan.onBrand} strength={1.3} />{globe}
        </Reanimated.View>
        {small && !showUpdates && <Pressable accessibilityRole="button" accessibilityLabel="Show the globe" onPress={expand}
          style={[styles.tap, { top: barBottom, height: SMALL }]} />}
        <View style={[styles.topBar, { marginTop: top, paddingLeft: left + 16, paddingRight: right + 16 }]}>
          {/* The More menu has nothing in it yet. */}
          <RoundButton label="More" icon={Ellipsis} tone="white" size={44} onPress={() => {}} />
          <ConnectTitle light />
          <RoundButton label={asking ? 'Close Connectly' : 'Connectly'} icon={asking ? X : Search} tone="white" size={44} onPress={() => {
            if (asking) onDismissAsk();
            else expand();
            setAsking(!asking);
          }}>
            {working && !asking && <View pointerEvents="none" style={styles.workingDot} />}
          </RoundButton>
        </View>
        {(asking || contactError) ? <View pointerEvents="box-none" style={[styles.header, { top: barBottom + 4, left: left + 16, right: right + 16 }]}>
          {/* The keyboard stays down while there are updates to read. */}
          {asking && <AskConnect state={ask} autoFocus={!research} onAsk={onAsk} onDismiss={onDismissAsk} />}
          {contactError && !showUpdates ? <Reanimated.View pointerEvents={small ? 'none' : 'auto'} style={[styles.notice, noticeStyle]}>
            <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{contactError}</Text>
            <IconButton label="Dismiss message" onPress={onClearError}><X size={17} color={stan.muted} /></IconButton>
          </Reanimated.View> : null}
        </View> : null}
        {!showUpdates ? <Reanimated.View pointerEvents="box-none" style={[styles.chrome, { top: barBottom, height: globeHeight }, chromeStyle]}>
          <View pointerEvents={small ? 'none' : 'box-none'} style={[styles.bottom, styles.bottomRow, { bottom: 12, left: left + 16, right: right + 16 }]}>
          {showNotice ? <View style={[styles.notice, styles.mapNotice]}>
            <Info size={16} color={webColors.creator} />
            <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{message}</Text>
            <Pressable accessibilityRole="button" onPress={onRetry} style={linkStyle}><Text style={styles.link}>Retry</Text></Pressable>
          </View> : <View />}
          <View style={styles.corner}><FindingPlaces people={locating} /></View>
          {view && <View style={styles.controls}>
            <IconButton label="Show the whole globe" onPress={() => { select(); setView(null); }}>
              <Focus size={18} color={stan.accent} />
            </IconButton>
          </View>}
          </View>
        </Reanimated.View> : null}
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
        <View style={styles.corner}><FindingPlaces people={locating} /></View>
        {view && <View style={styles.controls}>
          <IconButton label="Show the whole globe" onPress={() => { select(); setView(null); }}>
            <Focus size={18} color={stan.accent} />
          </IconButton>
        </View>}
      </View>
      {onContinue && <View style={styles.continue}><StanButton label={nextLabel ?? 'Continue'} size="lg" wide onPress={onContinue} /></View>}
    </View> : null}
    </>}
    {selection && <ProfileSheet key={selection.id} onClosed={() => select()} person={webProfile(selection, {
      lane: result?.lane, video: focusedVideo,
      extra: <>
        {selection.kind === 'contact' && <View style={styles.contactTools}>
          <Text style={type.eyebrow}>Their socials</Text>
          <ContactProfiles profiles={selection.contact.profiles ?? []} search={contactSearch} onSearch={onSearch}
            onToggle={onToggleSocial} disabled={updatingContact} />
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: updatingContact || contactSearch?.status === 'loading' }}
            disabled={updatingContact || contactSearch?.status === 'loading'} onPress={onRemove} style={linkStyle}>
            <Text style={styles.unlink}>Unlink contact</Text>
          </Pressable>
        </View>}
        {near.length > 0 && !!place && <View style={styles.near}>
          <Text style={type.eyebrow}>Also in {place.name} <Text style={styles.nearCount}>{near.length}</Text></Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nearList}>
            {near.slice(0, 20).map(person => <Press key={person.id} label={personLabel(person)} hint="Shows their profile"
              onPress={() => select(person)} sink={0.92} style={styles.nearPerson}>
              <MapAvatar person={person} size={48} />
              <Text numberOfLines={1} style={styles.nearName}>{personLabel(person)}</Text>
            </Press>)}
          </ScrollView>
        </View>}
      </>,
    })} />}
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

  return <View style={styles.profiles}>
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
  </View>;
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
  // Stan's purple, from the status bar down behind the globe, until the feed's white sheet.
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: brand[500] },
  cornersAt: { position: 'absolute', top: '100%', left: 0, right: 0 },
  below: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  tap: { position: 'absolute', left: 0, right: 0 },
  chrome: { position: 'absolute', left: 0, right: 0 },
  fill: { flex: 1 },
  hidden: { display: 'none' },
  workingDot: { position: 'absolute', top: 0, right: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#ffffff',
    backgroundColor: stan.accent },
  // Clipped, so people the zoom pushes off the globe don't float over the bar.
  globe: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  topBar: { height: BAR, flexDirection: 'row', alignItems: 'center', gap: 8 },
  updates: { flex: 1, overflow: 'hidden', borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS, borderCurve: 'continuous',
    backgroundColor: '#ffffff', borderTopWidth: StyleSheet.hairlineWidth, borderColor: stan.line },
  near: { gap: 8 },
  contactTools: { gap: 6 },
  profiles: { gap: 2 },
  unlink: { fontFamily: font.bold, fontSize: 15, color: stan.danger },
  nearTitle: { color: stan.ink, fontSize: 13, fontFamily: font.semibold },
  nearCount: { color: stan.muted, fontVariant: ['tabular-nums'] },
  nearList: { gap: 12 },
  nearPerson: { width: 64, alignItems: 'center', gap: 4, overflow: 'visible' },
  nearName: { maxWidth: 64, fontFamily: font.semibold, color: stan.muted, fontSize: 12 },
  header: { position: 'absolute', gap: 10 },
  legendItem: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, borderColor: stan.line, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#ffffff' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: stan.muted, fontSize: 12, fontFamily: font.semibold },
  bottom: { position: 'absolute', alignItems: 'stretch', gap: 8 },
  bottomRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  mapNotice: { flexShrink: 1 },
  // The globe's bottom-right corner, for the note on finding where people are.
  corner: { marginLeft: 'auto', alignSelf: 'flex-end' },
  controls: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: 15, borderCurve: 'continuous', borderColor: stan.line, backgroundColor: '#ffffff' },
  icon: { justifyContent: 'center', alignItems: 'center', width: 44, height: 44, borderRadius: 13 },
  mutedPress: { opacity: 0.72 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 5,
    minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderColor: stan.line, borderRadius: 14, borderCurve: 'continuous', backgroundColor: '#ffffff' },
  noticeBody: { flexShrink: 1, color: stan.muted, fontFamily: font.regular, fontSize: 12, lineHeight: 17 },
  socialRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  socialLink: { flex: 1, minWidth: 0 },
  profileLabel: { flexShrink: 1 },
  connect: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 5 },
  link: { color: stan.accent, fontFamily: font.bold, fontSize: 13 },
  continue: { width: '100%', maxWidth: 560, alignSelf: 'center' },
});
