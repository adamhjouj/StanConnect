import { font, stan, type } from '../ui/theme';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { riseIn } from '../ui/nativeMotion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { LinkContact } from '../../web/lib/contracts/contacts';
import type { Me } from '../../web/lib/contracts/member';
import type { OnboardingProgress } from '../../web/lib/contracts/onboarding';
import { readOnboarding, saveOnboarding } from '../auth';
import { researchContacts } from '../creator-map/contactResearch';
import { contactsToOffer } from '../creator-map/linkAddressBook';
import { canPickContacts } from '../creator-map/pickContact';
import { Block } from '../ui/Content';
import { Toggle } from '../ui/Form';
import { Button, Feedback, Panel, ReadError, Waiting } from '../ui/Kit';
import { Mail, Plus, Search, type Glyph } from '../ui/glyphs';
import { StanArt, type ArtName } from '../ui/StanArt';
import { BubbleBadge, emphasise, type BubbleTone } from '../ui/StanKit';
import { AccountEmailForm, StanleyCharacter, useLogOut } from './Admission';
import { ConnectInstagram } from './ConnectInstagram';
import { afterContacts, afterInstagram, onboardingProgress } from './onboardingProgress';
import { InspoPicker, PlacementPage } from './Placement';
import { demoEnabled } from '../demoFlow';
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
  return read.loaded ? <OnboardingFlow me={me} initial={onboardingProgress({ ...me, onboarding: read.progress })} /> : <Waiting />;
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
  // The rest of the address book, which the member searches to add someone the list didn't offer.
  const [others, setOthers] = useState<LinkContact[]>([]);
  const [pickLimit, setPickLimit] = useState(0);
  const [search, setSearch] = useState('');
  const wanted = search.trim().toLowerCase();
  const matches = wanted ? others.filter(contact => contact.name.toLowerCase().includes(wanted)).slice(0, 6) : [];
  const full = picked.size >= pickLimit;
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
    if (step === 'stanley') refresh();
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
    // Switching tabs can leave onboarding on the Profile stack after completion.
    if (step === 'complete') router.dismissTo('/profile');
  }, [step]);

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
    if (connected && !draftError && connect?.phase !== 'complete') return <Waiting />;
    const returning = connect?.phase === 'returning' || (connected && !draftError);
    const retry = connect?.phase === 'error' && connect.retry;
    return <ConnectInstagram title={returning ? 'Connecting Instagram…' : 'Connect your Instagram.'}
      description={returning ? undefined : 'In Meta, choose the business portfolio that manages your Creator or Business account.'}
      error={action.error || leaving.error || draftError || (connect?.phase === 'error' ? connect.message : undefined)}
      busy={action.busy || connect?.phase === 'starting'}
      onContinue={returning ? undefined : retry ? () => void resumeInstagram() : () => startInstagramFor('/onboarding', 'connect')}
      onSkip={returning ? undefined : () => void action.run(() => advance(afterInstagram(Boolean(me.instagramHandle))))}
      onLogOut={() => void logOut()}>
      {returning && <Waiting inline />}
    </ConnectInstagram>;
  }

  let content;
  // What Skip in the menu does: the same as the step's own way past it. Unset on a step that has to be finished.
  let skip: (() => void) | undefined;
  if (step === 'complete') content = <Waiting />;
  else if (step === 'inspirations' || step === 'placement') {
    if ((me.destination === '/placement' && !invite) || (step === 'placement' && member)) {
      skip = () => finish(inspirations.current, member ? '/profile' : '/web');
      content = <PlacementPage me={me} onboarding={{ initial: progress.inspirations, busy: action.busy,
        onPicksChange: savePicks, onSubmit: handles => { inspirations.current = handles; return advance('placement'); },
        onJoined: () => finish(inspirations.current, '/profile'),
        onSkip: handles => finish(handles, '/web'),
      }} />;
    } else {
      const destination = invite ?? '/web';
      skip = () => finish(inspirations.current, destination);
      content = <InspoPicker initial={progress.inspirations} busy={action.busy} error=""
        onPicksChange={savePicks} onContinue={handles => finish(handles, destination, admitted)}
        onSkip={handles => finish(handles, destination)} />;
    }
  } else {
    const next = (target: OnboardingProgress['step'], channel?: 'telegram' | 'whatsapp') =>
      void action.run(() => advance(target, channel));
    const afterLinking = afterContacts(me);
    if (step === 'stanley') skip = () => next('contacts');
    else if (step === 'contacts') skip = () => next(afterLinking);
    else if (step === 'email') skip = () => next('inspirations');
    // Keyed by step so each one opens at its top, as a pushed screen would.
    content = <View key={step} style={styles.grow}>
      {step === 'stanley' && <Step mark={<StanleyCharacter />} title="Connect Stanley"
        description="Choose where Stanley can message you. He’ll start a profile from your public Instagram posts that you can edit later."
        footer={<>
          <Button disabled={action.busy} onClick={() => next('contacts', 'whatsapp')}>Continue with WhatsApp</Button>
          <Button tone="secondary" disabled={action.busy} onClick={() => next('contacts', 'telegram')}>Continue with Telegram</Button>
          <Button tone="ghost" disabled={action.busy} onClick={() => next('contacts')}>Skip for now</Button>
        </>} />}
      {step === 'contacts' && (offered ? <Step title="Choose who Stanley looks up"
        description="Stanley researches each contact you keep selected and adds the ones he finds to your Network."
        footer={<>
          <Button disabled={action.busy || !picked.size} onClick={() => void action.run(async () => {
            await researchContacts(request, offered.filter(contact => picked.has(contact.id)));
            await advance(afterLinking);
          })}>{`Add ${picked.size} contact${picked.size === 1 ? '' : 's'}`}</Button>
          <Button tone="ghost" disabled={action.busy} onClick={() => next(afterLinking)}>Skip for now</Button>
        </>}>
        <Panel>
          {offered.map(contact => <Toggle key={contact.id} checked={picked.has(contact.id)} disabled={action.busy || (full && !picked.has(contact.id))}
            onValueChange={on => setPicked(current => new Set(on ? [...current, contact.id] : [...current].filter(id => id !== contact.id)))}>
            {contact.name}
          </Toggle>)}
        </Panel>
        {/* Anyone else in the address book: search by name and add them to the list. */}
        {others.length > 0 && <View style={styles.find}>
          <View style={styles.search}>
            <Search size={18} color={stan.muted} aria-hidden />
            <TextInput value={search} onChangeText={setSearch} placeholder="Search your contacts to add someone" placeholderTextColor={stan.faint}
              accessibilityLabel="Search your contacts" editable={!action.busy} autoCorrect={false} returnKeyType="search" style={styles.searchInput} />
          </View>
          {matches.map(contact => <Pressable key={contact.id} accessibilityRole="button" accessibilityLabel={`Add ${contact.name}`} disabled={action.busy || full}
            onPress={() => {
              setOffered(list => [...list ?? [], contact]);
              setOthers(list => list.filter(item => item.id !== contact.id));
              setPicked(current => new Set([...current, contact.id]));
              setSearch('');
            }} style={({ pressed }) => [styles.match, (pressed || full) && styles.dim]}>
            <Text style={styles.matchName} numberOfLines={1}>{contact.name}</Text>
            <Plus size={18} color={stan.accent} aria-hidden />
          </Pressable>)}
          {!!wanted && !matches.length && <Text style={styles.fine}>Nobody in your contacts matches “{search.trim()}”.</Text>}
          {full && <Text style={styles.fine}>That’s as many as Stanley takes at once. Untick someone to add another.</Text>}
        </View>}
        <Text style={styles.fine}>
          For now Stanley takes a few of your contacts at a time. He can take a few minutes on each, and tells you if he can’t
          find someone. Their names, saved links and cities are sent to Stan CONNECT and to Stanley, and what he finds goes to OpenAI to
          write your progress updates.
        </Text>
      </Step> : <Step mark={<Mark art="group" />} title="Connect your *contacts*"
        description="Add people you know to your Network. Your contacts help Stan Connect suggest who to meet."
        footer={<>
          {(canPickContacts || demoEnabled) && <Button disabled={action.busy} onClick={() => void action.run(async () => {
            const book = await contactsToOffer(request);
            setOffered(book.offered);
            setOthers(book.others);
            setPickLimit(book.limit);
            setPicked(new Set(book.offered.map(contact => contact.id)));
          })}>Choose contacts</Button>}
          <Button tone="ghost" disabled={action.busy} onClick={() => next(afterLinking)}>Skip for now</Button>
        </>} />)}
      {step === 'email' && <Step mark={<Mark icon={Mail} tone="sky" />} title="Add a *recovery* email"
        description="Add a verified email so you can recover your account."
        footer={<Button tone={me.hasVerifiedEmail ? 'primary' : 'ghost'} disabled={action.busy}
          onClick={() => next('inspirations')}>{me.hasVerifiedEmail ? 'Continue' : 'Skip for now'}</Button>}>
        {!me.hasVerifiedEmail && <Panel><AccountEmailForm /></Panel>}
      </Step>}
    </View>;
  }

  return <SafeAreaView style={styles.page}>
    {/* The menu, then how far along you are, where the other screens have their title. */}
    <View style={styles.bar}>
      <View style={styles.side}><StepMenu onSkip={skip} onLogOut={() => void logOut()} /></View>
      <Progress step={step} />
      <View style={styles.side} />
    </View>
    {/* Each step rises into place, so moving on reads as progress and not a page swap. Picking inspirations and joining
        their groups are one screen: remounting it between the two would drop the answer to the join it had just sent. */}
    <Animated.View key={step === 'placement' ? 'inspirations' : step} entering={riseIn} style={styles.grow}>{content}</Animated.View>
    {(draftError || action.error || leaving.error) &&
      <Block className="px-5"><Feedback error={action.error || leaving.error || draftError} /></Block>}
  </SafeAreaView>;
}

// The steps in the order they come. Placement stands in the inspirations step's place.
const order: OnboardingProgress['step'][] = ['instagram', 'stanley', 'contacts', 'email', 'inspirations'];

/** How far along onboarding is, as a row of short bars that fill in indigo. */
function Progress({ step }: { step: OnboardingProgress['step'] }) {
  const at = Math.max(0, order.indexOf(step === 'placement' ? 'inspirations' : step));
  return <View style={styles.progress} accessible accessibilityRole="progressbar"
    accessibilityLabel={`Step ${at + 1} of ${order.length}`} accessibilityValue={{ min: 1, max: order.length, now: at + 1 }}>
    {order.map((item, index) => <View key={item} style={[styles.tick, index <= at && styles.tickOn]} />)}
  </View>;
}

/** A step's mark: Stan CONNECT's own glossy art, or a glyph, in Stan's bubble badge, turned a little. */
function Mark({ art, icon, tone = 'brand' }: { art?: ArtName; icon?: Glyph; tone?: BubbleTone }) {
  return <View style={styles.mark}>
    <BubbleBadge size={88} tone={tone} tilt={-6} icon={art ? undefined : icon}>{art && <StanArt name={art} size={54} />}</BubbleBadge>
  </View>;
}

/** One step: its mark and title at the top, what it asks in the middle, and its buttons held at the bottom within reach. */
function Step({ mark, title, description, footer, children }: {
  mark?: ReactNode; title: string; description?: string; footer: ReactNode; children?: ReactNode;
}) {
  return <View style={styles.grow}>
    <ScrollView style={styles.grow} contentContainerStyle={styles.stepBody} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {mark}
      <View style={styles.stepHead}>
        <Text style={styles.title} accessibilityRole="header">{emphasise(title)}</Text>
        {description && <Text style={styles.lead}>{description}</Text>}
      </View>
      {children}
    </ScrollView>
    <View style={styles.footer}>{footer}</View>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: stan.page },
  grow: { flex: 1 },
  bar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  side: { width: 48, flexDirection: 'row' },
  progress: { flex: 1, flexDirection: 'row', gap: 5 },
  tick: { flex: 1, height: 6, borderRadius: 3, backgroundColor: stan.fieldLine },
  tickOn: { backgroundColor: stan.accent },
  stepBody: { gap: 20, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 24 },
  stepHead: { gap: 10 },
  title: { ...type.title, fontSize: 32, lineHeight: 37, letterSpacing: -1 },
  lead: { fontFamily: font.regular, fontSize: 17, lineHeight: 24, color: stan.muted },
  fine: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: stan.faint },
  find: { gap: 8 },
  // Stan's field: white, a soft outline, their input radius, as the inspiration picker's search has.
  search: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: stan.surface, borderWidth: 1.5, borderColor: stan.fieldLine },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: stan.ink, fontFamily: font.regular, fontSize: 17 },
  match: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: stan.tint },
  matchName: { flex: 1, minWidth: 0, fontFamily: font.semibold, fontSize: 16, color: stan.ink },
  dim: { opacity: 0.5 },
  mark: { alignSelf: 'flex-start' },
  footer: { gap: 6, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
});
