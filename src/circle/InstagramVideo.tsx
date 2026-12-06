import { stan } from '../ui/theme';
import { requireOptionalNativeModule } from 'expo';
import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';
import { lazy, Suspense, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import type { CreatorPost } from '../../web/lib/contracts/feed';
import { Copy } from '../ui/Content';
import { Button, SourceLink } from '../ui/Kit';
import { Play } from '../ui/icons';

const InlineVideo = lazy(() => import('./InstagramInlinePlayer'));
const inlineSupported = Platform.OS === 'web' || Boolean(requireOptionalNativeModule('ExpoVideo'));

export const videoFrame = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 4 / 5, backgroundColor: stan.night, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(19, 19, 22, 0.45)' },
  // The tile is too wide to scale, so a press darkens it.
  shadePressed: { backgroundColor: 'rgba(19, 19, 22, 0.6)' },
  play: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.22)' },
});

function instagramEmbedUrl(permalink: string) {
  const path = /^https:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([\w-]{1,64})\/?$/i.exec(permalink);
  return path ? `https://www.instagram.com/${path[1].toLowerCase()}/${path[2]}/embed/` : null;
}

export function InstagramVideo({ post, poster, playing, onPlay, onStop }: {
  post: CreatorPost; poster?: string | null; playing: boolean; onPlay: () => void; onStop: () => void;
}) {
  const embed = instagramEmbedUrl(post.url);
  const videoUrl = inlineSupported ? post.videoUrl : null;
  const openingBrowser = useRef(false);
  const [embedError, setEmbedError] = useState(false);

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

  return <View>
    {playing && videoUrl ? <Suspense fallback={<View style={videoFrame.frame}><ActivityIndicator color="#fff" /></View>}>
      <InlineVideo url={videoUrl} openInstagramPlayer={embed ? openInstagramPlayer : undefined} />
    </Suspense> : (videoUrl || embed) && <Pressable accessibilityRole="button" accessibilityLabel="Play video"
      onPress={videoUrl ? onPlay : () => void openInstagramPlayer()} style={videoFrame.frame}>
      {({ pressed }) => <>
        {poster && <Image source={{ uri: poster }} blurRadius={40} resizeMode="cover" style={StyleSheet.absoluteFill} aria-hidden />}
        <View style={[videoFrame.shade, pressed && videoFrame.shadePressed]} />
        <View style={videoFrame.play}><Play size={30} color="#fff" fill="#fff" aria-hidden /></View>
      </>}
    </Pressable>}
    <View className="flex-row flex-wrap items-center px-2">
      {playing && videoUrl && <Button tone="ghost" onClick={onStop}>Close player</Button>}
      <SourceLink url={post.url}>Watch on Instagram</SourceLink>
    </View>
    {embedError && <Copy role="alert" className="px-4 pb-3">The Instagram player couldn’t open. Use Watch on Instagram to try again.</Copy>}
  </View>;
}
