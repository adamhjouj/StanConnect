import { stan } from '../ui/theme';
import Animated from 'react-native-reanimated';
import { riseIn } from '../ui/nativeMotion';
import { useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { LinkContact } from '../../web/lib/contracts/contacts';
import type { Me } from '../../web/lib/contracts/member';
import type { OnboardingProgress } from '../../web/lib/contracts/onboarding';
import { readOnboarding, saveOnboarding } from '../auth';
import { researchContacts } from '../creator-map/contactResearch';
import { topContacts } from '../creator-map/linkAddressBook';
import { canPickContacts } from '../creator-map/pickContact';
import { TitleBar } from '../ui/BrandLockup';
import { Block } from '../ui/Content';
import { Toggle } from '../ui/Form';
import { Button, Feedback, Loading, PageHeading, Panel, ReadError } from '../ui/Kit';
import { AccountEmailForm, StanleyCharacter, useLogOut } from './Admission';
import { ConnectInstagram } from './ConnectInstagram';
import { ProfilePage } from './Member';
import { afterInstagram, onboardingProgress } from './onboardingProgress';
import { InspoPicker, PlacementPage } from './Placement';
import { useAction, useRuntime } from './runtime';
import { StepMenu } from './StepMenu';

export function OnboardingPage({ me }: { me: Me }) {
  const [read, setRead] = useState<{ progress?: OnboardingProgress; error?: unknown; loaded?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  const { userId } = me;
  useEffect(() => {
    let active = true;
    void readOnboarding(userId).then(progress => {
      if (active) setRead({ loaded: true, progress });
    }, error => { if (active) setRead({ error }); });
    return () => { active = false; };
  }, [attempt, userId]);

  if (read.error) return <ReadError error={read.error} retry={() => { setRead({}); setAttempt(value => value + 1); }} />;
  return read.loaded ? <OnboardingFlow me={me} initial={onboardingProgress({ ...me, onboarding: read.progress })} /> : <Loading />;
}

function OnboardingFlow({ me, initial }: { me: Me; initial: OnboardingProgress }) {
  const { request, navigate, refresh, invitation, clearReturnPath, instagram, startInstagramFor, resumeInstagram } = useRuntime();
  const action = useAction();
  const { action: leaving, logOut } = useLogOut(me);
  const [progress, setProgress] = useState(initial);
  const [draftError, setDraftError] = useState('');
  // The contacts step: the contacts offered to Stanley, all selected until the member unticks some.
  const [offered, setOffered] = useState<LinkContact[]>();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const inspirations = useRef(progress.inspirations);
  const admitted = me.membership?.status === 'admitted';
  const member = admitted || me.curator;
  const invite = invitation();
  const { step } = progress;

  async function advance(next: OnboardingProgress['step'], channel?: 'telegram' | 'whatsapp') {
    const saved = { step: next, inspirations: inspirations.current };
    await saveOnboarding(me.userId, saved, channel);
    setProgress(saved);
    setDraftError('');
  }

  function savePicks(handles: string[]) {
    inspirations.current = handles;
    void saveOnboarding(me.userId, { step, inspirations: handles })
      .then(() => setDraftError(''), () => setDraftError('Your picks couldn’t be saved. Continuing will try again.'));
  }

  function finish(handles: string[], destination: string, follow = false) {
    void action.run(async () => {
      inspirations.current = handles;
      if (follow) {
        for (const handle of handles) await request('/feed/follow', 'PUT', { handle, following: true });
      }
      // Persist before navigating, so quitting between screens resumes in the app.
      await saveOnboarding(me.userId, { step: 'complete', inspirations: handles });
      clearReturnPath();
      refresh();
      navigate(destination, true);
    });
  }

  useEffect(() => {
    if (step === 'complete') navigate('/web', true);
  }, [navigate, step]);

  // Meta's business login, started from the Connect your Instagram step. Signing in on Welcome went through it
  // too when the server has no Instagram login of its own, and then this step has nothing left to do.
  const connect = instagram.phase !== 'idle' && instagram.purpose === 'connect' ? instagram : undefined;
  const connected = step === 'instagram' && instagram.phase === 'complete' && (instagram.purpose === 'connect' || instagram.via === 'meta');
  const { userId } = me;
  useEffect(() => {
    if (!connected) return;
    refresh();
    const saved = { step: afterInstagram(true), inspirations: inspirations.current };
    saveOnboarding(userId, saved).then(() => setProgress(saved),
      () => setDraftError('Your progress couldn’t be saved. Skip to try again.'));
  }, [connected, refresh, userId]);

  if (step === 'instagram') {
    if (connected && !draftError && connect?.phase !== 'complete') return <Loading />;
    const returning = connect?.phase === 'returning' || (connected && !draftError);
    const retry = connect?.phase === 'error' && connect.retry;
    return <ConnectInstagram title={returning ? 'Connecting Instagram…' : 'Connect your Instagram.'}
      description={returning ? undefined : 'In Meta, choose the business portfolio that manages your Creator or Business account.'}
      error={action.error || leaving.error || draftError || (connect?.phase === 'error' ? connect.message : undefined)}
      busy={action.busy || connect?.phase === 'starting'}
      onContinue={returning ? undefined : retry ? () => void resumeInstagram() : () => startInstagramFor('/onboarding', 'connect')}
      onSkip={returning ? undefined : () => void action.run(() => advance(afterInstagram(Boolean(me.instagramHandle))))}
      onLogOut={() => void logOut()}>
      {returning && <Loading />}
    </ConnectInstagram>;
  }

  let content;
  // What Skip in the menu does: the same as the step's own way past it. Unset on a step that has to be finished.
  let skip: (() => void) | undefined;
  if (step === 'complete') content = <Loading />;
  else if (step === 'inspirations' || step === 'placement') {
    if ((me.destination === '/placement' && !invite) || (step === 'placement' && member)) {
      skip = () => finish(inspirations.current, member ? '/profile' : '/apply');
      content = <PlacementPage me={me} onboarding={{ initial: progress.inspirations, busy: action.busy,
        onPicksChange: savePicks, onSubmit: handles => { inspirations.current = handles; return advance('placement'); },
        onJoined: () => finish(inspirations.current, '/profile'),
        onSkip: handles => finish(handles, '/apply'),
      }} />;
    } else {
      const destination = invite ?? (member ? '/web' : me.destination === '/onboarding' ? '/apply' : me.destination);
      skip = () => finish(inspirations.current, destination);
      content = <InspoPicker initial={progress.inspirations} busy={action.busy} error=""
        onPicksChange={savePicks} onContinue={handles => finish(handles, destination, admitted)}
        onSkip={handles => finish(handles, destination)} />;
    }
  } else {
    const afterProfile = me.hasVerifiedEmail || member ? 'inspirations' : 'email';
    const next = (target: OnboardingProgress['step'], channel?: 'telegram' | 'whatsapp') =>
      void action.run(() => advance(target, channel));
    const afterContacts = me.settings?.profileComplete || member ? afterProfile : 'profile';
    if (step === 'stanley') skip = () => next('contacts');
    else if (step === 'contacts') skip = () => next(afterContacts);
    else if (step === 'email') skip = () => next('inspirations');
    else if (me.settings?.profileComplete) skip = () => next(afterProfile);
    // Keyed by step so each one opens at its top, as a pushed screen would.
    content = <ScrollView key={step} contentContainerClassName="gap-5 px-5 pb-8 pt-5" keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      {step === 'stanley' && <>
        <PageHeading eyebrow="Onboarding" title="Connect Stanley"
          description="Choose where Stanley can message you." />
        <StanleyCharacter />
        <Button disabled={action.busy} onClick={() => next('contacts', 'whatsapp')}>Continue with WhatsApp</Button>
        <Button tone="secondary" disabled={action.busy} onClick={() => next('contacts', 'telegram')}>Continue with Telegram</Button>
        <Button tone="ghost" disabled={action.busy} onClick={() => next('contacts')}>Skip for now</Button>
      </>}
      {step === 'contacts' && (offered ? <>
        <PageHeading eyebrow="Onboarding" title="Choose who Stanley looks up"
          description="Stanley researches each contact you keep selected and adds the ones he finds to your Network. Their names, saved links and cities are sent to Stan CONNECT and to Stanley, and what he finds goes to OpenAI to write your progress updates." />
        <Panel description={`For now Stanley takes the first ${offered.length} of your contacts. He can take a few minutes on each, and tells you if he can’t find someone.`}>
          {offered.map(contact => <Toggle key={contact.id} checked={picked.has(contact.id)} disabled={action.busy}
            onValueChange={on => setPicked(current => new Set(on ? [...current, contact.id] : [...current].filter(id => id !== contact.id)))}>
            {contact.name}
          </Toggle>)}
        </Panel>
        <Button disabled={action.busy || !picked.size} onClick={() => void action.run(async () => {
          await researchContacts(request, offered.filter(contact => picked.has(contact.id)));
          await advance(afterContacts);
        })}>{`Add ${picked.size} contact${picked.size === 1 ? '' : 's'}`}</Button>
        <Button tone="secondary" disabled={action.busy} onClick={() => next(afterContacts)}>Skip for now</Button>
      </> : <>
        <PageHeading eyebrow="Onboarding" title="Connect your contacts"
          description="Add people you know to your Network. Your contacts help Stan Connect suggest who to meet." />
        {canPickContacts && <Button disabled={action.busy} onClick={() => void action.run(async () => {
          const contacts = await topContacts();
          setOffered(contacts);
          setPicked(new Set(contacts.map(contact => contact.id)));
        })}>Choose contacts</Button>}
        <Button tone="secondary" disabled={action.busy} onClick={() => next(afterContacts)}>Skip for now</Button>
      </>)}
      {step === 'profile' && (me.settings?.profileComplete ? <>
        <PageHeading eyebrow="Onboarding" title="Your profile is ready" />
        <Button disabled={action.busy} onClick={() => next(afterProfile)}>Continue</Button>
      </> : <ProfilePage me={me} onboarding onComplete={saved => next(saved.hasVerifiedEmail ? 'inspirations' : 'email')} />)}
      {step === 'email' && <>
        <PageHeading eyebrow="Onboarding" title="Add a recovery email"
          description="Verify your email to recover your account and let Stanley place you in a creator group." />
        {!me.hasVerifiedEmail && <Panel><AccountEmailForm /></Panel>}
        <Button tone={me.hasVerifiedEmail ? 'primary' : 'ghost'} disabled={action.busy}
          onClick={() => next('inspirations')}>{me.hasVerifiedEmail ? 'Continue' : 'Skip for now'}</Button>
      </>}
    </ScrollView>;
  }

  return <SafeAreaView style={{ flex: 1, backgroundColor: stan.page }}>
    <TitleBar left={<StepMenu onSkip={skip} onLogOut={() => void logOut()} />} />
    {/* Each step rises into place, so moving on reads as progress and not a page swap. */}
    <Animated.View key={step} entering={riseIn} style={{ flex: 1 }}>{content}</Animated.View>
    {(draftError || action.error || leaving.error) &&
      <Block className="px-5"><Feedback error={action.error || leaving.error || draftError} /></Block>}
  </SafeAreaView>;
}
