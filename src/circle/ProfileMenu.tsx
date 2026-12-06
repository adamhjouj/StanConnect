import { stan } from '../ui/theme';
import { BottomSheet, RNHostView } from '@expo/ui';
import { ActionMenu, type MenuAction } from '../ui/ActionMenu';
import { Ellipsis } from '../ui/glyphs';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Spinner } from 'heroui-native/spinner';
import { Typography } from 'heroui-native/text';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MeetPitch } from '../../web/lib/contracts/meet';
import type { Me } from '../../web/lib/contracts/member';
import { Copy } from '../ui/Content';
import { Button, Feedback } from '../ui/Kit';
import { useLogOut } from './Admission';
import { MontageService } from './MontageService';
import { useAction, useRuntime } from './runtime';

type Job = { id: string; prompt: string } & Pick<MeetPitch, 'video' | 'videoUrl'>;

export function ProfileMenu({ me, onReset }: { me: Me; onReset: () => void }) {
  const [montage, setMontage] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const { action, logOut } = useLogOut(me);

  const actions: MenuAction[] = [
    { label: me.demoReset ? 'Start over' : 'Reset onboarding', symbol: 'arrow.counterclockwise', onPress: onReset },
    { label: 'Montage', symbol: 'film.stack', onPress: () => setMontage(true) },
  ];
  if (me.membership?.status === 'admitted') actions.push({ label: 'Advanced', symbol: 'gearshape', onPress: () => setAdvanced(true) });
  actions.push({ label: 'Log out', symbol: 'rectangle.portrait.and.arrow.right', destructive: true, onPress: () => void logOut() });
  return <View className="flex-row">
    <ActionMenu label="More" icon={Ellipsis} symbol="ellipsis" actions={actions} />
    <Feedback busy={action.busy} error={action.error} />
    <MontageSheet open={montage} onClose={() => setMontage(false)} />
    {/* Like the Montage sheet: content inside an RNHostView, which also holds it to the sheet's width. */}
    <BottomSheet isPresented={advanced} onDismiss={() => setAdvanced(false)} snapPoints={['full']}>
      <RNHostView><ScrollView contentContainerClassName="gap-3 pb-6" keyboardShouldPersistTaps="handled">
        <Typography type="h3" accessibilityRole="header">Advanced</Typography>
        {advanced && <MontageService />}
      </ScrollView></RNHostView>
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
    accessibilityLabel="Montage" style={{ height: 480, aspectRatio: 9 / 16, alignSelf: 'center', borderRadius: 16, borderCurve: 'continuous', backgroundColor: stan.night }} />;
}
