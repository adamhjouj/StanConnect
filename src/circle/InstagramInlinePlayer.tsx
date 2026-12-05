import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { View } from 'react-native';
import { Block, Copy } from '../ui/Content';
import { Button } from '../ui/Kit';
import { videoFrame } from './InstagramVideo';

export default function InstagramInlinePlayer({ url, openInstagramPlayer }: { url: string; openInstagramPlayer?: () => Promise<void> }) {
  const player = useVideoPlayer(url, instance => instance.play());
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  if (status === 'error') return <Block>
    <Copy role="alert">The video couldn’t load in the inline player.</Copy>
    {openInstagramPlayer && <Button onClick={() => void openInstagramPlayer()}>Play with Instagram</Button>}
  </Block>;

  return <View style={videoFrame.frame}>
    <VideoView player={player} nativeControls playsInline contentFit="cover" style={{ width: '100%', height: '100%' }}
      fullscreenOptions={{ enable: true }} accessibilityLabel="Instagram video player" />
  </View>;
}
