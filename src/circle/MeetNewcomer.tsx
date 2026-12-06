import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import type { Meet } from '../../web/lib/contracts/meet';
import type { CircleDirectory, Me } from '../../web/lib/contracts/member';
import { Check, ChevronLeft, Handshake } from '../ui/glyphs';
import { Empty, ReadError } from '../ui/Kit';
import { PersonAvatar, Press, StanButton } from '../ui/StanKit';
import { brand, font, gloss, glossLocations, radius, stan, type } from '../ui/theme';
import { firstName } from './Leaderboard';
import { Ideas, PitchVideo } from './Meet';
import { RoundButton } from './MemberTabs';
import { memberProfile, useProfile } from './Profile';
import { useAction, useRead, useRuntime } from './runtime';

/**
 * Where a "just joined your Inspo Group" notification opens: the newcomer's montage, who they are, Connectly's collab
 * ideas, and Want to meet or Skip. Everyone already in the group gets that notification, from the database's join trigger.
 */
export function MeetNewcomerPage({ me, userId, active, onClose }: { me: Me; userId: string; active: boolean; onClose: () => void }) {
  const { navigate } = useRuntime();
  const meet = useRead<Meet>(active ? '/meet' : null);
  const circle = useRead<CircleDirectory>(active ? '/circle' : null);
  const openProfile = useProfile();
  const action = useAction();
  const { bottom } = useSafeAreaInsets();
  const data = meet.data;
  const joined = data?.suggested?.find(item => item.userId === userId);
  // Someone who joined and already asked to meet you: their pitch to you is the montage to watch.
  const asked = data?.received.find(item => item.userId === userId);
  const match = data?.matches.find(item => item.userId === userId);
  const member = circle.data?.members.find(item => item.userId === userId);
  const who = joined ?? asked ?? match ?? (member && { userId, name: member.displayName, handle: null });
  const pitch = joined?.pitch ?? asked?.pitch;
  const cutting = !!pitch && (pitch.video === 'pending' || !pitch.ideas);
  const refresh = meet.refresh;

  // Connectly starts the montage the first time Meet is read after they join, so it may still be on its way.
  useEffect(() => {
    if (!active || !cutting) return;
    const timer = setInterval(refresh, 6000);
    return () => clearInterval(timer);
  }, [active, cutting, refresh]);

  const answer = (want: boolean) => {
    if (!who) return;
    const name = firstName(who.name);
    void action.mutate<Meet>(`/meet/${userId}`, 'PUT', { want }).then(done => {
      if (!done) return;
      if (want) toast.success(asked ? `You and ${name} both want to meet.` : `Connectly is sending ${name} your Montage Pitch.`);
      onClose();
    });
  };

  const bar = <SafeAreaView edges={['top']} style={styles.bar}>
    <RoundButton label="Go back" icon={ChevronLeft} onPress={onClose} />
    <Text accessibilityRole="header" numberOfLines={1} style={styles.barTitle}>{joined ? 'New in your Inspo Group' : 'Meet'}</Text>
    <View style={styles.barSide} />
  </SafeAreaView>;

  if (meet.error) return <View style={styles.page}>{bar}<View style={styles.pad}><ReadError error={meet.error} retry={refresh} /></View></View>;
  if (!data) return <View style={styles.page}>{bar}<View style={styles.loading}><ActivityIndicator color={stan.accent} /></View></View>;
  if (!who || userId === me.userId) return <View style={styles.page}>{bar}
    <Empty icon={Handshake} title="This introduction has passed" description="They may have left the group, or it was more than a week ago.">
      <StanButton label="Open Meet" tone="brand" onPress={() => navigate('/meet', true)} />
    </Empty>
  </View>;

  const name = firstName(who.name);
  const sent = data.sent.includes(userId);
  const group = joined?.group;

  return <View style={styles.page}>
    <Stack.Screen options={{ title: who.name, headerShown: false, statusBarStyle: 'light' }} />
    {bar}
    <ScrollView contentContainerStyle={styles.body}>
      <View style={styles.head}>
        <Text style={type.eyebrow}>{group ? `New in @${group}’s Inspo Group` : asked ? 'A pitch for you' : 'On Stan Connect'}</Text>
        <Text style={type.title}>{group ? `${name} just joined` : asked ? `${name} wants to meet you` : who.name}</Text>
      </View>
      <Press label={`${who.name}’s profile`} hint="Opens their profile" sink={0.97} style={styles.who}
        onPress={event => openProfile(memberProfile(who, null, group ? { shared: [group], tie: `New in @${group}` } : undefined), event.nativeEvent)}>
        <PersonAvatar name={who.name} handle={who.handle} size={52} />
        <View style={styles.whoText}>
          <Text style={type.name} numberOfLines={1}>{who.name}</Text>
          <Text style={styles.muted} numberOfLines={1}>
            {[who.handle && `@${who.handle}`, group && `You’re both in @${group}`].filter(Boolean).join(' · ') || 'Tap to see their profile'}
          </Text>
        </View>
      </Press>
      {pitch?.video === 'ready' && pitch.videoUrl ? <PitchVideo url={pitch.videoUrl} name={who.name} handle={who.handle} />
        : pitch?.video === 'pending' ? <View style={styles.cutting}>
          <ActivityIndicator color={stan.accent} />
          <Text style={styles.cuttingText}>Connectly is cutting {name}’s montage…</Text>
        </View>
        : <LinearGradient colors={gloss} locations={glossLocations} style={styles.noVideo}>
          <PersonAvatar name={who.name} handle={who.handle} size={84} ring={stan.onBrand} ringWidth={3} />
          {pitch?.video === 'unavailable' && <Text style={styles.noVideoText}>
            Connectly couldn’t cut a montage of {name} this time. Here’s how you could work together.
          </Text>}
        </LinearGradient>}
      {pitch && <Ideas name={who.name} pitch={pitch} />}
    </ScrollView>
    <View style={[styles.foot, { paddingBottom: Math.max(bottom, 12) }]}>
      {!!action.error && <Text role="alert" style={styles.error}>{action.error}</Text>}
      {match ? <>
        <Text style={styles.footLine}>You and {name} both want to meet!</Text>
        <StanButton label="Plan your meetup" tone="cta" wide onPress={() => navigate('/meet', true)} />
      </> : sent ? <>
        <View style={styles.done}>
          <Check size={18} color={stan.success} weight="bold" aria-hidden />
          <Text style={styles.doneText}>You asked to meet {name}. Connectly sent your Montage Pitch.</Text>
        </View>
        <StanButton label="Done" tone="soft" wide arrow={false} onPress={onClose} />
      </> : pitch ? <View style={styles.answer}>
        <StanButton label="Skip" tone="soft" inline disabled={action.busy} accessibilityLabel={`Skip ${who.name}`} onPress={() => answer(false)} />
        <View style={styles.grow}><StanButton label="Want to meet" tone="cta" wide busy={action.busy} onPress={() => answer(true)} /></View>
      </View> : <>
        <Text style={styles.footLine}>You skipped {name}. Changed your mind?</Text>
        <StanButton label="Want to meet" tone="cta" wide busy={action.busy} onPress={() => answer(true)} />
      </>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: stan.surface },
  pad: { padding: 20 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  // Stan's purple bar, as every other pushed Meet page has it.
  bar: { minHeight: 64, paddingHorizontal: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: brand[500] },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: font.heavy, fontSize: 17, color: stan.onBrand },
  barSide: { width: 44 },
  body: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 24, gap: 18 },
  head: { gap: 2 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  whoText: { flex: 1, minWidth: 0, gap: 2 },
  muted: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: stan.muted },
  noVideo: { alignItems: 'center', gap: 14, paddingVertical: 28, paddingHorizontal: 24, borderRadius: radius.card, borderCurve: 'continuous' },
  noVideoText: { fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: stan.onBrand, textAlign: 'center' },
  cutting: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.tile, backgroundColor: stan.tint },
  cuttingText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: stan.accentInk },
  foot: { gap: 10, paddingHorizontal: 18, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line,
    backgroundColor: stan.surface },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  footLine: { fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: stan.accentInk },
  done: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  doneText: { flex: 1, fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: stan.success },
  error: { fontFamily: font.semibold, fontSize: 14, lineHeight: 19, color: stan.danger },
});
