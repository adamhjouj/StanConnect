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
import { ownMontage, savedMontages } from './savedMontages';
import { Segments } from './TabPage';

type Job = { id: string; prompt: string } & Pick<MeetPitch, 'video' | 'videoUrl'>;
/** GET /meet/montage: your newest montage that plays on iPhone (see `latestMontage` in server/meet.ts), or null. */
type Latest = { videoUrl: string; cutAt: string | null; to: string | null };

const isLatest = (value: unknown): value is Latest => typeof value === 'object' && value !== null
  && typeof (value as Latest).videoUrl === 'string' && (value as Latest).videoUrl.startsWith('https://');

function cutTime(at: string | null) {
  const date = at ? new Date(at) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
}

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
    <MontageSheet open={montage} onClose={() => setMontage(false)} handle={me.instagramHandle} />
    {/* Like the Montage sheet: content inside an RNHostView, which also holds it to the sheet's width. */}
    <BottomSheet isPresented={advanced} onDismiss={() => setAdvanced(false)} snapPoints={['full']}>
      <RNHostView><ScrollView contentContainerClassName="gap-3 pb-6" keyboardShouldPersistTaps="handled">
        <Typography type="h3" accessibilityRole="header">Advanced</Typography>
        {advanced && <MontageService />}
      </ScrollView></RNHostView>
    </BottomSheet>
  </View>;
}

/**
 * Plays the montages Studio already cut for Leon and Parth, your own first. Debug: also cuts your own Montage Pitch with
 * Meet's brief and your inspo theme, without anyone on the other end.
 */
function MontageSheet({ open, onClose, handle }: { open: boolean; onClose: () => void; handle?: string | null }) {
  const { request } = useRuntime();
  const action = useAction();
  const [job, setJob] = useState<Job | null>(null);
  const own = ownMontage(handle);
  // Your own tab plays the newest montage Studio finished for you, read when the sheet opens. `undefined` while reading.
  const [latest, setLatest] = useState<Latest | null | undefined>(undefined);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = picked ?? own?.key ?? (latest ? 'you' : savedMontages[0].key);
  const pending = job?.video === 'pending';
  const saved = savedMontages.find(item => item.key === shown);
  const mine = shown === 'you' || (saved && saved === own);
  const clip = mine ? latest === undefined ? undefined : latest ? { url: latest.videoUrl, latest } : saved && { url: saved.url, latest: null }
    : saved && { url: saved.url, latest: null };
  const options = [...(latest && !own ? [{ value: 'you', label: 'You' }] : []),
    ...savedMontages.map(item => ({ value: item.key as string, label: item.name })),
    ...(job ? [{ value: 'new', label: 'New cut' }] : [])];
  const when = clip?.latest ? cutTime(clip.latest.cutAt) : null;

  useEffect(() => {
    if (!open) return;
    let live = true;
    request<unknown>('/meet/montage').then(found => live && setLatest(isLatest(found) ? found : null), () => live && setLatest(null));
    // Closing forgets it, so the next opening reads again and can find a cut that finished meanwhile.
    return () => { live = false; setLatest(undefined); };
  }, [open, request]);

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
      <Copy className="muted">The Montage Pitches Studio cut for Leon and Parth. Generate montage cuts a new one from your latest reels with the Meet pitch brief, themed on your inspo groups and niches. Only you see it.</Copy>
      <Segments value={shown} options={options} onChange={setPicked} />
      {/* Mounted only while the sheet is open, so a closed sheet never plays. A new key starts a fresh player. */}
      {!open ? null : clip ? <>
        <MontageVideo key={clip.url} url={clip.url} label={mine ? 'Your latest montage' : `${saved?.name}’s montage`} />
        {clip.latest && <Copy className="muted">
          {[clip.latest.to && `Cut for @${clip.latest.to}`, when && `started in Studio at ${when}`].filter(Boolean).join(', ') || 'Your latest montage'}
        </Copy>}
      </>
        : clip === undefined && mine ? <View className="flex-row items-center gap-2"><Spinner size="sm" /><Copy role="status">Finding your latest montage.</Copy></View>
        : job?.video === 'ready' && job.videoUrl ? <MontageVideo key={job.videoUrl} url={job.videoUrl} label="Your new montage" />
        : pending ? <View className="flex-row items-center gap-2"><Spinner size="sm" /><Copy role="status">Studio is cutting it. This takes a few minutes.</Copy></View>
        : job?.video === 'unavailable' && <Copy role="alert">Studio couldn’t cut this one.</Copy>}
      <Button disabled={action.busy || pending} onClick={() => void action.run(async () => {
        setJob(await request<Job>('/meet/montage', 'POST', {}));
        setPicked('new');
      })}>{job ? 'Cut another' : 'Generate montage'}</Button>
      <Feedback {...action} />
      {job && shown === 'new' && <Typography type="body-sm" color="muted" selectable>{job.prompt}</Typography>}
    </ScrollView></RNHostView>
  </BottomSheet>;
}

function MontageVideo({ url, label }: { url: string; label: string }) {
  const player = useVideoPlayer(url, instance => { instance.loop = true; instance.play(); });
  return <VideoView player={player} nativeControls contentFit="contain" fullscreenOptions={{ enable: true }}
    accessibilityLabel={label} style={{ height: 480, aspectRatio: 9 / 16, alignSelf: 'center', borderRadius: 16, borderCurve: 'continuous', backgroundColor: stan.night }} />;
}
