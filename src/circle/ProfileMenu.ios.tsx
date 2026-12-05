import { BottomSheet, RNHostView } from '@expo/ui';
import { Button as MenuButton, Host, Menu } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, labelStyle, menuIndicator, menuStyle } from '@expo/ui/swift-ui/modifiers';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Spinner } from 'heroui-native/spinner';
import { Typography } from 'heroui-native/text';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MeetPitch } from '../../web/lib/contracts/meet';
import type { Me } from '../../web/lib/contracts/member';
import { Copy } from '../ui/Content';
import { confirmAction } from '../ui/environment';
import { Button, Feedback } from '../ui/Kit';
import { useSignOut } from './Admission';
import { MontageService } from './MontageService';
import { useAction, useRuntime } from './runtime';

type Job = { id: string; prompt: string } & Pick<MeetPitch, 'video' | 'videoUrl'>;

export function ProfileMenu({ me, onReset }: { me: Me; onReset: () => void }) {
  const [montage, setMontage] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const { action, signOut } = useSignOut();
  const logOut = async () => {
    const warning = me.hasVerifiedEmail === false
      ? 'You haven’t added a recovery email, so you may not be able to sign back in to this account. Log out anyway?'
      : 'Log out of Stan Connect?';
    if (await confirmAction(warning)) await signOut();
  };

  return <View className="flex-row">
    <Host matchContents>
      <Menu label="More" systemImage="ellipsis"
        modifiers={[menuStyle('button'), menuIndicator('hidden'), labelStyle('iconOnly'), buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large')]}>
        <MenuButton label="Reset onboarding" systemImage="arrow.counterclockwise" onPress={onReset} />
        <MenuButton label="Montage" systemImage="film.stack" onPress={() => setMontage(true)} />
        {me.membership?.status === 'admitted' && <MenuButton label="Advanced" systemImage="gearshape" onPress={() => setAdvanced(true)} />}
        <MenuButton label="Log out" systemImage="rectangle.portrait.and.arrow.right" role="destructive" onPress={() => void logOut()} />
      </Menu>
    </Host>
    <Feedback busy={action.busy} error={action.error} />
    <MontageSheet open={montage} onClose={() => setMontage(false)} />
    <BottomSheet isPresented={advanced} onDismiss={() => setAdvanced(false)} snapPoints={['full']}>
      <View className="gap-3 pb-6">
        <Typography type="h3" accessibilityRole="header">Advanced</Typography>
        {advanced && <MontageService />}
      </View>
    </BottomSheet>
  </View>;
}

/** Debug: cuts your own Montage Pitch with Meet's brief and your inspo theme, without anyone on the other end. */
function MontageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { request } = useRuntime();
  const action = useAction();
  const [job, setJob] = useState<Job | null>(null);
  const pending = job?.video === 'pending';

  useEffect(() => {
    if (!open || !pending || !job) return;
    const timer = setInterval(() => void request<Pick<Job, 'video' | 'videoUrl'>>(`/meet/montage/${job.id}`)
      .then(status => setJob(current => current?.id === job.id ? { ...current, ...status } : current), () => {}), 5_000);
    return () => clearInterval(timer);
  }, [job, open, pending, request]);

  // A sheet's content only takes touches inside an RNHostView, and scrolls so the video and button fit a small phone.
  return <BottomSheet isPresented={open} onDismiss={onClose} snapPoints={['full']}>
    <RNHostView><ScrollView contentContainerClassName="gap-3 pb-6" keyboardShouldPersistTaps="handled">
      <Typography type="h3" accessibilityRole="header">Montage</Typography>
      <Copy className="muted">Cuts your latest reels with the Meet pitch brief, themed on your inspo groups and niches. Only you see it.</Copy>
      {job?.video === 'ready' && job.videoUrl ? <MontageVideo url={job.videoUrl} />
        : pending ? <View className="flex-row items-center gap-2"><Spinner size="sm" /><Copy role="status">Studio is cutting it. This takes a few minutes.</Copy></View>
        : job?.video === 'unavailable' && <Copy role="alert">Studio couldn’t cut this one.</Copy>}
      <Button disabled={action.busy || pending} onClick={() => void action.run(async () => {
        setJob(await request<Job>('/meet/montage', 'POST', {}));
      })}>{job ? 'Cut another' : 'Generate montage'}</Button>
      <Feedback {...action} />
      {job && <Typography type="body-sm" color="muted" selectable>{job.prompt}</Typography>}
    </ScrollView></RNHostView>
  </BottomSheet>;
}

function MontageVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, instance => { instance.loop = true; instance.play(); });
  return <VideoView player={player} nativeControls contentFit="contain" fullscreenOptions={{ enable: true }}
    accessibilityLabel="Montage" style={{ height: 480, aspectRatio: 9 / 16, alignSelf: 'center', borderRadius: 16, borderCurve: 'continuous', backgroundColor: '#131316' }} />;
}
