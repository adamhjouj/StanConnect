import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, View } from 'react-native';
import { Block, Copy } from '../ui/Content';
import { Button } from '../ui/Kit';

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 270, alignSelf: 'center', borderRadius: 12, overflow: 'hidden' },
  video: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#131316' },
});

export default function InstagramInlinePlayer({ url, openInstagramPlayer }: { url: string; openInstagramPlayer?: () => Promise<void> }) {
  const player = useVideoPlayer(url, instance => instance.play());
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  if (status === 'error') return <Block>
    <Copy role="alert">The video couldn’t load in the inline player.</Copy>
    {openInstagramPlayer && <Button onClick={() => void openInstagramPlayer()}>Play with Instagram</Button>}
  </Block>;

  return <View style={styles.frame}>
    <VideoView player={player} nativeControls playsInline contentFit="contain" style={styles.video}
      fullscreenOptions={{ enable: true }} accessibilityLabel="Instagram video player" />
  </View>;
}
