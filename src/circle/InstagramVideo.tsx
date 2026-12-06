import { font, palette, shadow, stan, type } from '../ui/theme';
import { requireOptionalNativeModule } from 'expo';
import { LinearGradient } from 'expo-linear-gradient';
import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';
import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { CreatorPost } from '../../web/lib/contracts/feed';
import { useAvatar } from '../ui/avatar';
import { Copy } from '../ui/Content';
import { ArrowUpRight, Play, X } from '../ui/glyphs';

const InlineVideo = lazy(() => import('./InstagramInlinePlayer'));
const inlineSupported = Platform.OS === 'web' || Boolean(requireOptionalNativeModule('ExpoVideo'));

export const videoFrame = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 4 / 5, backgroundColor: stan.night, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    borderRadius: 22, borderCurve: 'continuous' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(19, 19, 22, 0.45)' },
  // The tile is too wide to scale, so a press darkens it.
  shadePressed: { backgroundColor: 'rgba(19, 19, 22, 0.6)' },
  // Stan's play button: a white disc with a purple triangle, lifted off the picture.
  play: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: stan.surface,
    boxShadow: shadow.onBrand },
});

function instagramEmbedUrl(permalink: string) {
  const path = /^https:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([\w-]{1,64})\/?$/i.exec(permalink);
  return path ? `https://www.instagram.com/${path[1].toLowerCase()}/${path[2]}/embed/` : null;
}

/**
 * A video as its cover: the creator's picture, blown up and softened, under the post's first line set in the brand face.
 * Instagram gives no frame of its own to show, so the cover is made of what we have.
 */
export function InstagramVideo({ post, poster, posterHandle, hue = stan.accent, title, playing, onPlay, onStop, children }: {
  post: CreatorPost; poster?: string | null; title?: string; playing: boolean; onPlay: () => void; onStop: () => void;
  /** The creator's Instagram handle, so an expired `poster` link falls back to the API's copy of their photo. */
  posterHandle?: string | null;
  /** The creator's colour (`creatorHue`), which tints the cover so each creator's videos look like theirs. */
  hue?: string;
  /** Sits between the video and its links. */
  children?: ReactNode;
}) {
  const embed = instagramEmbedUrl(post.url);
  const videoUrl = inlineSupported ? post.videoUrl : null;
  const openingBrowser = useRef(false);
  const [embedError, setEmbedError] = useState(false);
  const cover = useAvatar(poster, posterHandle);

  async function openInstagramPlayer() {
    if (!embed || openingBrowser.current) return;
    openingBrowser.current = true;
    setEmbedError(false);
    onStop();
    try {
      await openBrowserAsync(embed, { presentationStyle: WebBrowserPresentationStyle.FULL_SCREEN });
    } catch {
      setEmbedError(true);
    } finally {
      openingBrowser.current = false;
    }
  }

  return <View style={styles.stack}>
    {playing && videoUrl ? <Suspense fallback={<View style={videoFrame.frame}><ActivityIndicator color="#fff" /></View>}>
      <InlineVideo url={videoUrl} openInstagramPlayer={embed ? openInstagramPlayer : undefined} />
    </Suspense> : (videoUrl || embed) && <Pressable accessibilityRole="button" accessibilityLabel={title ? `Play video: ${title}` : 'Play video'}
      onPress={videoUrl ? onPlay : () => void openInstagramPlayer()} style={videoFrame.frame}>
      {({ pressed }) => <>
        <LinearGradient colors={[hue, palette.navy, stan.ink]} locations={[0, 0.6, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill} />
        {cover.uri && <Image key={cover.uri} source={{ uri: cover.uri }} blurRadius={22} resizeMode="cover" onError={cover.onError}
          style={[StyleSheet.absoluteFill, styles.poster]} aria-hidden />}
        {/* Tints the picture to one of Stan's colours, the creator's own, so covers belong to the app and still differ. */}
        {cover.uri && <View style={[StyleSheet.absoluteFill, styles.duotone, { backgroundColor: hue }]} />}
        {/* Light at the top, dark at the foot, so the title reads on any picture. */}
        <LinearGradient colors={['rgba(17,13,36,0.05)', 'rgba(17,13,36,0.25)', 'rgba(17,13,36,0.82)']} locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill} />
        {pressed && <View style={[videoFrame.shade, videoFrame.shadePressed]} />}
        <View style={videoFrame.play}>
          <Play size={26} color={stan.accent} weight="fill" aria-hidden style={styles.playIcon} />
        </View>
        {!!title && <View style={styles.caption} pointerEvents="none">
          <Text style={styles.title} numberOfLines={3}>{title}</Text>
        </View>}
      </>}
    </Pressable>}
    {children}
    <View style={styles.links}>
      {playing && videoUrl && <Pressable accessibilityRole="button" hitSlop={10} onPress={onStop}
        style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}>
        <X size={14} color={stan.muted} aria-hidden /><Text style={styles.linkText}>Close player</Text>
      </Pressable>}
      <Pressable accessibilityRole="link" hitSlop={10} onPress={() => void Linking.openURL(post.url).catch(() => {})}
        style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}>
        <Text style={[styles.linkText, styles.linkAccent]}>Watch on Instagram</Text><ArrowUpRight size={14} color={stan.accent} aria-hidden />
      </Pressable>
    </View>
    {embedError && <Copy role="alert">The Instagram player couldn’t open. Use Watch on Instagram to try again.</Copy>}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  // Blown up past the edges so the blur has no soft border.
  poster: { transform: [{ scale: 1.25 }] },
  duotone: { mixBlendMode: 'color' },
  playIcon: { marginLeft: 3 },
  caption: { position: 'absolute', left: 20, right: 20, bottom: 20 },
  title: { ...type.section, fontSize: 22, lineHeight: 27, color: '#fff' },
  links: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 24 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24 },
  linkPressed: { opacity: 0.6 },
  linkText: { fontSize: 14, fontFamily: font.semibold, color: stan.muted },
  linkAccent: { color: stan.accent },
});
