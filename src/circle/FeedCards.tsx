import { Image, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { MessagesSquare, Search } from '../ui/glyphs';
import { PersonAvatar, Press } from '../ui/StanKit';
import { font, palette, personTone, stan } from '../ui/theme';
import { StanleyMood } from '../ui/StanleyMood';

/**
 * A member's post in one of your Inspo Groups, between the videos: who, where and when, what they said in their own
 * colour, the XP it earned, and the way to answer. Opens the group's posts.
 */
export function PostCard({ name, handle, text, xp, when, photo, authorHandle, onOpen, onPerson }: {
  name: string; handle: string; text: string; xp: number; when: string; onOpen: () => void;
  /** The author's Instagram handle, for their photo. `handle` is the group's. */
  authorHandle?: string | null;
  /** A meetup photo, shown under the words. */
  photo?: string | null;
  /** Opens the author's profile card from their face or name. */
  onPerson?: (event?: GestureResponderEvent) => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${name} posted in @${handle}, ${when}: ${text}`}
    accessibilityHint="Opens the group’s posts" onPress={onOpen} style={({ pressed }) => [styles.post, pressed && styles.pressed]}
    // VoiceOver reads the post as one element, so the author's card is one of its actions.
    accessibilityActions={onPerson ? [{ name: 'profile', label: `Open ${name}’s profile` }] : undefined}
    onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'profile') onPerson?.(); }}>
    <View style={styles.head}>
      <Press onPress={onPerson} disabled={!onPerson} label={`${name}’s profile`} sink={0.95} style={styles.author}>
        <PersonAvatar name={name} handle={authorHandle} size={40} />
        <View style={styles.headText}>
          <Text numberOfLines={1} style={styles.who}>{name}<Text style={styles.when}>  {when}</Text></Text>
          <Text numberOfLines={1} style={styles.where}>posted in @{handle}</Text>
        </View>
      </Press>
      {xp > 0 && <View style={styles.xp}><Text style={styles.xpText}>+{xp} XP</Text></View>}
    </View>
    <View style={[styles.bubble, { backgroundColor: personTone(name).fill }]}>
      <Text lineBreakStrategyIOS="push-out" style={styles.bubbleText}>{text}</Text>
    </View>
    {!!photo && <Image source={{ uri: photo }} accessibilityLabel={`${name}’s meetup photo`} style={styles.photo} />}
    <View style={styles.reply}>
      <MessagesSquare size={15} color={stan.accent} aria-hidden />
      <Text style={styles.replyText}>Reply in the group</Text>
    </View>
  </Pressable>;
}

/** The foot of the Feed: Stanley waving you off, and somewhere to find more. */
export function CaughtUp({ onFind }: { onFind?: () => void }) {
  return <View style={styles.caught}>
    <StanleyMood mood="waving" size={80} />
    <Text style={styles.caughtTitle} accessibilityRole="header">You’re all caught up</Text>
    <Text lineBreakStrategyIOS="push-out" style={styles.caughtBody}>New videos and posts from your groups land here.</Text>
    {onFind && <Pressable accessibilityRole="button" onPress={onFind}
      style={({ pressed }) => [styles.find, pressed && styles.findPressed]}>
      <Search size={15} color={stan.accent} aria-hidden />
      <Text style={styles.findText}>Find another group</Text>
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  post: { gap: 10 },
  pressed: { opacity: 0.7 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  author: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  headText: { flex: 1, minWidth: 0 },
  who: { fontSize: 15, lineHeight: 20, fontFamily: font.semibold, color: stan.ink },
  when: { fontFamily: font.regular, color: stan.faint },
  where: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: stan.muted },
  xp: { height: 24, paddingHorizontal: 9, borderRadius: 12, justifyContent: 'center', backgroundColor: palette.goldLight },
  xpText: { fontSize: 12, fontFamily: font.bold, color: palette.navy, fontVariant: ['tabular-nums'] },
  // Starts under the name, as a reply in a thread would.
  bubble: { marginLeft: 50, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18, borderTopLeftRadius: 6,
    borderCurve: 'continuous' },
  bubbleText: { fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: stan.ink },
  // The photo sits where the words do, turned a little, as Stan lays its pictures.
  photo: { marginLeft: 50, width: 220, aspectRatio: 3 / 4, borderRadius: 22, borderCurve: 'continuous', borderWidth: 4, borderColor: stan.surface,
    backgroundColor: stan.soft, transform: [{ rotate: '-1.5deg' }] },
  reply: { marginLeft: 50, flexDirection: 'row', alignItems: 'center', gap: 6 },
  replyText: { fontSize: 14, fontFamily: font.semibold, color: stan.accent },
  caught: { alignItems: 'center', gap: 6, paddingHorizontal: 32, paddingTop: 28, paddingBottom: 12 },
  caughtTitle: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 19, lineHeight: 24, letterSpacing: -0.4, color: stan.ink,
    marginTop: 4 },
  caughtBody: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: stan.muted, textAlign: 'center' },
  find: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, marginTop: 8, paddingHorizontal: 16, borderRadius: 20,
    backgroundColor: palette.primaryLight },
  findPressed: { backgroundColor: palette.iris300 },
  findText: { fontSize: 15, fontFamily: font.semibold, color: stan.accent },
});
