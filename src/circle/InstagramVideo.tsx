import { requireOptionalNativeModule } from 'expo';
import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';
import { lazy, Suspense, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { CreatorPost } from '../../web/lib/contracts/feed';
import { Block, Copy } from '../ui/Content';
import { Button, SourceLink } from '../ui/Kit';
import { Play } from '../ui/icons';

const InlineVideo = lazy(() => import('./InstagramInlinePlayer'));
const inlineSupported = Platform.OS === 'web' || Boolean(requireOptionalNativeModule('ExpoVideo'));

function instagramEmbedUrl(permalink: string) {
  const path = /^https:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([\w-]{1,64})\/?$/i.exec(permalink);
  return path ? `https://www.instagram.com/${path[1].toLowerCase()}/${path[2]}/embed/` : null;
}

export function InstagramVideo({ post, playing, onPlay, onStop }: {
  post: CreatorPost; playing: boolean; onPlay: () => void; onStop: () => void;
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

  return <Block>
    {playing && videoUrl && <Suspense fallback={<Copy role="status">Loading video…</Copy>}>
      <InlineVideo url={videoUrl} openInstagramPlayer={embed ? openInstagramPlayer : undefined} />
    </Suspense>}
    <Block className="actions">
      {playing && videoUrl ? <Button tone="secondary" onClick={onStop}>Close player</Button> :
        (videoUrl || embed) && <Button onClick={videoUrl ? onPlay : () => void openInstagramPlayer()}>
          <Play size={16} color="#fff" aria-hidden />Play in app
        </Button>}
      <SourceLink url={post.url}>Watch on Instagram</SourceLink>
    </Block>
    {embedError && <Copy role="alert">The Instagram player couldn’t open. Use Watch on Instagram to try again.</Copy>}
  </Block>;
}
