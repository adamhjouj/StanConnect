import { BottomSheet, RNHostView } from '@expo/ui';
import { brand, font, stan, type } from '../ui/theme';
import { ArrowRight, Award, CalendarDays, Copy as CopyIcon, Link2, MapPin, Pencil, ShieldCheck, UsersRound, X } from '../ui/glyphs';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ContactEdges } from '../../web/lib/contracts/contacts';
import { saveOnboarding } from '../auth';
import { linkAddressBook, linkContactsConsent } from '../creator-map/linkAddressBook';
import { canPickContacts } from '../creator-map/pickContact';
import { profileCityLimit, type CircleDirectory, type Connections, type Evidence, type Me, type MemberDetail, type ProfileInput } from '../../web/lib/contracts/member';
import { Avatar, Bone, Button, Chip, Empty, EvidenceChips, Feedback, Link, LinkButton, PageHeading, Panel, PanelsPending, Pending, ReadError, SourceLink, Tags } from '../ui/Kit';
import { AccountEmailForm, SignOut } from './Admission';
import { HoloCard, HoloLookPicker, useHoloLook } from './HoloCard';
import { RoundButton } from './MemberTabs';
import { memberProfile, platformOf, useProfile } from './Profile';
import { ConnectTitle } from '../ui/BrandLockup';
import { ProfileMenu } from './ProfileMenu';
import { initialOnboarding, onboardingProgress } from './onboardingProgress';
import { StanleyCard } from './StanleyChat';
import { dateTime, titleCase, TORONTO, useAction, useRead, useRuntime, inputList, stringValue } from './runtime';
import { Block, Copy, Disclosure } from '../ui/Content';
import { Field, FieldGroup, Form, Input, Option, Select, Toggle } from '../ui/Form';
import { confirmAction, copyInvitation, pageVisible } from '../ui/environment';
import type { FormValues } from '../ui/primitives.types';

type Reference = { evidenceId: string; quote: string };
type Summary = {
  status?: string;
  origin?: 'ai' | 'template';
  result?: { claims: { text: string; evidence: Reference[] }[]; limitations: string[] };
  inputHash?: string;
  approvedAt?: string | null;
  version?: number;
  sources?: { id: string; kind: string; sourceUrl: string | null }[];
};

function SummaryText({ value }: { value: Summary }) {
  const summary = value.result ?? (('claims' in value ? value : null) as Summary['result']);
  if (!summary) return <Copy className="muted">A summary is not available yet.</Copy>;
  return <Block className="stack">
    {value.origin && <Chip>{value.origin === 'ai' ? 'AI-assisted summary' : 'From your profile'}</Chip>}
    {summary.claims?.map(claim => <Block key={claim.text}><Copy>{claim.text}</Copy><EvidenceChips evidence={claim.evidence ?? []} sources={value.sources} /></Block>)}
    {summary.limitations?.map(note => <Copy key={note} className="muted">{note}</Copy>)}
  </Block>;
}

/**
 * The Profile tab: your player card on Stan's deepest purple, lit from behind in their purple so its foil catches the eye as the phone tilts.
 * Edit, top right, opens the profile itself.
 */
export function ProfileCardPage({ me, active }: { me: Me; active: boolean }) {
  const { navigate, refresh, request } = useRuntime();
  const cardLook = useHoloLook(me.userId, active);
  const [look] = cardLook;
  const [editing, setEditing] = useState(false);
  const reset = useAction();
  if (!active && editing) setEditing(false);
  return <View style={cardPage.page}>
    {/* Light status text only while this tab shows; the other tabs are light pages. */}
    {active && <StatusBar style="light" />}
    <Svg style={StyleSheet.absoluteFill} aria-hidden pointerEvents="none">
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="46%" rx="70%" ry="48%">
          <Stop offset="0" stopColor={stan.accent} stopOpacity={0.55} />
          <Stop offset="0.55" stopColor={brand[700]} stopOpacity={0.3} />
          <Stop offset="1" stopColor={stage} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#glow)" />
    </Svg>
    <SafeAreaView style={cardPage.grow} edges={['top', 'left', 'right', 'bottom']}>
      <View style={cardPage.bar}>
        <View style={cardPage.side}>
          <ProfileMenu me={me} onReset={() => void reset.run(async () => {
            if (me.demoReset) {
              // Where the API offers it, starting over is done there: it leaves your Inspo Groups and clears Meet too.
              if (!await confirmAction('Start over? You leave your Inspo Groups, and your contacts, chats, meetups and XP are cleared. What Stanley found is kept.')) return;
              await request('/me/reset', 'POST', {});
            } else {
              if (!await confirmAction('Restart onboarding? Your profile, linked contacts and groups will be kept.')) return;
              await saveOnboarding(me.userId, initialOnboarding(me));
            }
            refresh();
            navigate('/onboarding', true);
          })} />
        </View>
        <ConnectTitle light />
        <View style={[cardPage.side, cardPage.end]}>
          <RoundButton label="Edit profile" icon={Pencil} onPress={() => setEditing(true)} />
        </View>
      </View>
      <Feedback error={reset.error} />
      <View style={cardPage.card}><View style={cardPage.halo}><HoloCard me={me} look={look} active={active && !editing} full /></View></View>
      <ProfileEditSheet me={me} open={active && editing} onClose={() => setEditing(false)} cardLook={cardLook} />
    </SafeAreaView>
  </View>;
}

function ProfileEditSheet({ me, open, onClose, cardLook }: {
  me: Me; open: boolean; onClose: () => void; cardLook: ReturnType<typeof useHoloLook>;
}) {
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const show = Keyboard.addListener('keyboardWillShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // An auto-sized iOS sheet moves up for the keyboard. Leave room for its close button.
  const sheetHeight = Math.min(height * 0.77, Math.max(height * 0.3, height - top - keyboardHeight - 32));

  return <BottomSheet isPresented={open} onDismiss={onClose} containerColor={stan.page}
    contentPadding={{ top: 8, left: 20, right: 20 }} testID="profile-edit-sheet">
    <RNHostView matchContents={{ vertical: true }}>
      <View style={{ height: sheetHeight }} accessibilityViewIsModal>
        <View style={cardPage.sheetClose}>
          <RoundButton label="Close profile editor" icon={X} onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingBottom: Math.max(24, bottom) }}>
          {open && <ProfilePage me={me} cardLook={cardLook} />}
        </ScrollView>
      </View>
    </RNHostView>
  </BottomSheet>;
}

// Stan's purple scale at its darkest, so the stage is still Stan's colour.
const stage = brand[950];
const cardPage = StyleSheet.create({
  page: { flex: 1, backgroundColor: stage },
  grow: { flex: 1 },
  // Feed's top bar: the same height and edges, with the title centred between two equal sides.
  bar: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  side: { flex: 1, flexDirection: 'row' },
  end: { justifyContent: 'flex-end' },
  card: { flex: 1, paddingHorizontal: 22, paddingTop: 10, paddingBottom: 22 },
  // The card glows off the stage in its own indigo.
  sheetClose: { alignItems: 'flex-end', paddingBottom: 8 },
  halo: { flex: 1, borderRadius: 20, borderCurve: 'continuous', boxShadow: '0 10px 60px 0 rgba(79, 86, 246, 0.5)' },
});

export function ProfilePage({ me, onboarding = false, active = true, onComplete, cardLook }: {
  me: Me; onboarding?: boolean; active?: boolean; onComplete?: (saved: Me) => void;
  cardLook?: ReturnType<typeof useHoloLook>;
}) {
  const [savedNotice, setSavedNotice] = useState('');
  const savedLook = useHoloLook(me.userId, !onboarding && !cardLook);
  const [look, chooseLook] = cardLook ?? savedLook;
  const accountActions = !onboarding;
  const resume = accountActions && onboardingProgress(me).step !== 'complete';
  const canJoin = accountActions && me.membership?.status !== 'admitted' && !me.curator;
  return <Block className="narrow">
    <PageHeading eyebrow={onboarding ? 'Creator profile' : undefined}
      title={onboarding ? 'Tell us what you make.' : 'Profile'}
      description={onboarding ? 'A few details help your circle find a good reason to meet you.' : 'Ordinary profile edits apply to future rounds. Changing sharing permissions can affect current participation.'} />
    {!onboarding && <Panel title="Player card" description="Pick the foil and finish of the card on your Profile tab.">
      <HoloCard me={me} look={look} active={active} />
      <HoloLookPicker look={look} onChange={chooseLook} />
    </Panel>}
    {me.instagramHandle && <Copy className="badge-row"><ShieldCheck size={17} aria-hidden /> Instagram connected · @{me.instagramHandle}</Copy>}
    {!onboarding && <StanleyCard me={me} />}
    {!onboarding && <ContactsPanel />}
    {!onComplete && <Link to="/web">Open your web</Link>}
    {resume ? <Link to="/onboarding">Resume onboarding</Link>
      : canJoin && <Link to={me.destination}>Join the circle</Link>}
    {onboarding && <Panel className="info-panel" description={<><ShieldCheck size={17} aria-hidden /> Your sharing choices</>}>
      <Copy>Circle members can see the card you share. Pair-only excerpts stay with your match. Curators can review material for moderation and audited troubleshooting.</Copy>
      <Copy>Pilot retention is 30 days for raw messages and evidence snapshots and 90 days for minimal match and safety records.</Copy>
    </Panel>}
    <Feedback success={savedNotice} />
    <ProfileForm key={me.profile?.version ?? 0} me={me} onboarding={onboarding} onSaved={setSavedNotice} onComplete={onComplete} />
    <Panel title="Supplied excerpts" description="Optional. Add up to three captions, transcript excerpts or notes you wrote. These are the sources that can support introductions.">
      {me.evidence.map(evidence => <EvidenceEditor key={`${evidence.id}:${evidence.revision}`} evidence={evidence} />)}
      {me.evidence.length < 3 && <EvidenceEditor key={me.evidence.map(evidence => evidence.id).join(':')} />}
    </Panel>
    {!onboarding && <>
      <CreatorSummary value={me.summary as Summary | null} />
      <Panel title="Account and privacy">
        <Disclosure className="disclosure" title="Your account ID"><Copy>Share this ID privately with a curator for a founding admission.</Copy>
          <Copy as="code">{me.userId}</Copy></Disclosure>
        {me.circle && <ReportForm circleId={me.circle.id} category="deletion" label="Request account deletion" />}
        {me.hasVerifiedEmail === false ? <Disclosure className="disclosure" title="Add a recovery email">
          <Copy>Add an email to sign in again after signing out or switching devices.</Copy>
          <AccountEmailForm />
        </Disclosure> : <SignOut />}
      </Panel>
    </>}
  </Block>;
}

/** Links the whole address book as Contact Edges and shows how far the background lookup has got. */
function ContactsPanel() {
  const { request } = useRuntime();
  const action = useAction();
  const { data, error, refresh } = useRead<ContactEdges>('/me/contacts');
  const pending = data ? data.total - data.done : 0;

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => { if (pageVisible()) refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [pending, refresh]);

  if (error || (!canPickContacts && !data?.total)) return null;
  const link = () => action.run(async () => {
    if (!await confirmAction(linkContactsConsent)) return;
    await linkAddressBook(request);
    refresh();
  });
  const unlink = () => action.run(async () => {
    if (!await confirmAction('Unlink all your contacts? They leave your web and stop counting towards who you meet.')) return;
    await request('/me/contacts', 'DELETE', {});
    refresh();
  });

  return <Panel title="Contacts" description="Link your contacts to put the people you know on your web. Stan CONNECT uses them, and the creators who inspire you, to suggest who to meet.">
    <Feedback {...action} />
    {!!data?.total && <Copy aria-live="polite">{pending
      ? `Looking up your contacts… ${data.done} of ${data.total} placed on your web. You can leave this page.`
      : `${data.total} contact${data.total === 1 ? '' : 's'} on your web.`}</Copy>}
    {canPickContacts && <Button disabled={action.busy} onClick={() => void link()}>{data?.total ? 'Link new contacts' : 'Link all contacts'}</Button>}
    {!!data?.total && <Button tone="ghost" disabled={action.busy} onClick={() => void unlink()}>Unlink all contacts</Button>}
  </Panel>;
}

function ProfileForm({ me, onboarding, onSaved, onComplete }: {
  me: Me; onboarding: boolean; onSaved: (notice: string) => void; onComplete?: (saved: Me) => void;
}) {
  const { invitation, navigate, accountPath } = useRuntime();
  const action = useAction();
  const [notice, setNotice] = useState('');
  const { profile, settings } = me;
  const currentZone = profile?.timezone ?? TORONTO;
  const zones = [TORONTO, 'America/Halifax', 'America/Winnipeg', 'America/Edmonton', 'America/Vancouver', 'UTC'];
  if (!zones.includes(currentZone)) zones.push(currentZone);
  async function submit(data: FormValues, next: string | null) {
    setNotice('');
    onSaved('');
    const stages = ['emerging', 'building', 'established'];
    const tags = (key: string) => [...new Set(inputList(data.get(key)).map(tag => tag.toLowerCase()))];
    const stage = stringValue(data, 'stage');
    const field = (key: string) => stringValue(data, key);
    const followerCount = field('followerCount') ? Number(field('followerCount')) : null;
    const body: ProfileInput = {
      expectedVersion: profile?.version ?? 0,
      displayName: field('displayName'), bio: field('bio'), city: field('city'),
      timezone: field('timezone'), links: inputList(data.get('links'), '\n'),
      nicheTags: tags('nicheTags'), formatTags: tags('formatTags'),
      stage: stages.includes(stage) ? stage as ProfileInput['stage'] : null,
      strengthTags: tags('strengthTags'), needTags: tags('needTags'),
      cardShare: data.has('cardShare'), aiConsent: data.has('aiConsent'), pairEvidenceConsent: data.has('pairEvidenceConsent'),
      followerCount, followerReportedAt: followerCount === null ? null :
        followerCount === settings?.followerCount && settings?.followerReportedAt ? settings.followerReportedAt : new Date().toISOString(),
      travelNote: field('travelNote') || null,
    };
    if (!body.city && (!onboarding || next !== 'draft')) {
      setNotice('Enter the city where you’re based.');
      return;
    }
    const tagLists = [body.nicheTags, body.formatTags, body.strengthTags, body.needTags];
    if (tagLists.some(items => items.length > 5 || items.some(item => item.length > 40))) {
      setNotice('Enter at most five tags per field, up to 40 characters each.');
      return;
    }
    if (body.links.length > 3 || body.links.some(url => !/^https?:\/\//i.test(url))) {
      setNotice('Enter up to three complete HTTP or HTTPS links.');
      return;
    }
    if (onboarding && next === 'complete' && (!body.displayName || !body.bio || !body.stage ||
      !(body.nicheTags.length || body.formatTags.length) || !body.strengthTags.length || !body.needTags.length || !body.cardShare)) {
      setNotice('Add your name, bio, stage, at least one niche or format, a strength and a need. Choose to share your card with the circle.');
      return;
    }
    const saved = await action.mutate<Me>('/me/profile', 'PUT', body);
    if (saved) onSaved(onboarding && next === 'draft' ? 'Draft saved.' : 'Profile saved.');
    if (saved && onboarding && next === 'complete') {
      if (saved.settings?.profileComplete) {
        if (onComplete) onComplete(saved);
        else navigate(invitation() ?? accountPath(saved.destination));
      }
      else setNotice('Your draft is saved. Complete the profile fields and circle sharing to continue.');
    }
  }
  return <Panel title="Profile essentials" description="Your bio and tags help people decide what to talk about.">
    <Form className="form" onSubmit={submit}>
      <Block className="grid two">
        <Field label="Display name"><Input name="displayName" autoComplete="name" placeholder="Your name" maxLength={80} defaultValue={profile?.displayName} /></Field>
        <Field label="Creator stage"><Select name="stage" defaultValue={profile?.stage ?? ''}><Option value="">Choose your stage</Option>
          {['emerging', 'building', 'established'].map(stage => <Option key={stage} value={stage}>{titleCase(stage)}</Option>)}
        </Select></Field>
      </Block>
      <Field label="Short bio"><Input name="bio" placeholder="What do you make, and what do you care about?" rows={4} maxLength={500} defaultValue={profile?.bio} /></Field>
      <Field label="Social and portfolio links (optional)" hint="Add up to three links, one per line.">
        <Input name="links" rows={3} maxLength={6200} defaultValue={profile?.links.join('\n')} placeholder="https://" />
      </Field>
      <Block className="grid two">
        <Field label="City" hint="Weekly matches are for Toronto-based creators.">
          <Input name="city" maxLength={profileCityLimit} defaultValue={profile?.city} />
        </Field>
        <Field label="Timezone"><Select name="timezone" defaultValue={currentZone}>{zones.map(zone => <Option key={zone}>{zone}</Option>)}</Select></Field>
      </Block>
      <Block className="grid two">
        <Field label="Niches" hint="Comma-separated, up to five"><Input name="nicheTags" placeholder="Design, food" defaultValue={profile?.nicheTags.join(', ')} /></Field>
        <Field label="Formats" hint="Comma-separated, up to five"><Input name="formatTags" placeholder="Short video, newsletter" defaultValue={profile?.formatTags.join(', ')} /></Field>
        <Field label="Strengths" hint="What could you share with someone?"><Input name="strengthTags" placeholder="Editing, lighting" defaultValue={profile?.strengthTags.join(', ')} /></Field>
        <Field label="Needs and interests" hint="What would you like help with or make next?"><Input name="needTags" placeholder="Storytelling, interviewing" defaultValue={profile?.needTags.join(', ')} /></Field>
      </Block>
      <Disclosure className="disclosure" title="Optional private details">
        <Block className="form">
          <Field label="Self-reported follower count"><Input name="followerCount" type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1"
            defaultValue={settings?.followerCount ?? ''} /></Field>
          <Field label="Travel note"><Input name="travelNote" maxLength={500} rows={2} defaultValue={settings?.travelNote ?? ''} /></Field>
        </Block>
      </Disclosure>
      <FieldGroup className="consent-stack" title="Sharing choices">
        <Toggle name="cardShare" defaultChecked={profile?.cardShare}>Share my profile card with admitted members of the circle.</Toggle>
        <Toggle name="pairEvidenceConsent" defaultChecked={settings?.pairEvidenceConsent}>Allow selected work excerpts to be shared with my match.</Toggle>
        <Toggle name="aiConsent" defaultChecked={settings?.aiConsent}>Allow AI to use my shared text for summaries and introduction reasons.</Toggle>
        <Copy as="small">Withdrawing a sharing permission can end current participation. AI is optional.</Copy>
      </FieldGroup>
      <Block className="actions">
        <Button type="submit" value="complete" disabled={action.busy}>{onboarding ? 'Complete profile' : 'Save profile'} <ArrowRight size={16} color="#fff" aria-hidden /></Button>
        {onboarding && <Button type="submit" value="draft" tone="secondary" disabled={action.busy}>Save draft</Button>}
      </Block>
      <Feedback busy={action.busy} success={action.success} error={notice || action.error} />
    </Form>
  </Panel>;
}

function EvidenceEditor({ evidence }: { evidence?: Evidence }) {
  const action = useAction();
  return <Disclosure className="disclosure" title={<>{evidence ? `${titleCase(evidence.kind)} · ${evidence.text.slice(0, 38)}${evidence.text.length > 38 ? '…' : ''}` : 'Add an excerpt'}</>}>
    <Form className="form" onSubmit={data => {
      const body = {
        kind: stringValue(data, 'kind'), text: stringValue(data, 'text'), sourceUrl: stringValue(data, 'sourceUrl') || null,
        pairShare: data.has('pairShare'), circleShare: data.has('circleShare'),
      };
      void action.mutate(evidence ? `/me/evidence/${evidence.id}` : '/me/evidence', evidence ? 'PUT' : 'POST',
        evidence ? { ...body, expectedRevision: evidence.revision } : body, 'Excerpt saved.');
    }}>
      <Field label="Type"><Select name="kind" defaultValue={evidence?.kind ?? 'caption'}>
        <Option value="caption">Caption</Option><Option value="transcript">Transcript excerpt</Option><Option value="profile_note">Creator note</Option>
      </Select></Field>
      <Field label="Excerpt"><Input name="text" rows={4} maxLength={2000} defaultValue={evidence?.text} required /></Field>
      <Field label="Source link (optional)"><Input name="sourceUrl" type="url" maxLength={2048} defaultValue={evidence?.sourceUrl ?? ''} /></Field>
      <Toggle name="pairShare" defaultChecked={evidence?.pairShare ?? true}>Share with a matched creator when pair sharing is enabled.</Toggle>
      <Toggle name="circleShare" defaultChecked={evidence?.circleShare}>Also display this excerpt on my circle profile.</Toggle>
      <Block className="actions"><Button type="submit" disabled={action.busy}>Save excerpt</Button>
        {evidence && <Button tone="danger" disabled={action.busy} onClick={async () => {
          if (await confirmAction('Remove this excerpt and withdraw its sharing permissions?')) {
            void action.mutate(`/me/evidence/${evidence.id}`, 'DELETE', { expectedRevision: evidence.revision }, 'Excerpt removed.');
          }
        }}>Remove excerpt</Button>}</Block>
      <Feedback {...action} />
    </Form>
  </Disclosure>;
}

function CreatorSummary({ value }: { value: Summary | null }) {
  const action = useAction();
  const { refresh } = useRuntime();
  const generating = value?.status === 'generating';
  useEffect(() => {
    if (!generating) return;
    const timer = setInterval(() => { if (pageVisible()) refresh(); }, 5000);
    return () => clearInterval(timer);
  }, [generating, refresh]);
  return <Panel title="Profile summary" description="Review your summary before sharing it on your circle card.">
    {value && <SummaryText value={value} />}
    {value?.approvedAt && <Copy className="muted">Approved for your circle card.</Copy>}
    {generating && <Copy role="status" className="muted">Preparing your summary.</Copy>}
    <Block className="actions">
      {!generating && !value?.approvedAt && value?.inputHash && value.version && <Button disabled={action.busy}
        onClick={() => void action.mutate('/me/summary/approve', 'POST', { inputHash: value.inputHash, expectedVersion: value.version },
          'Summary approved.')}>Approve summary</Button>}
      <Button tone="secondary" disabled={action.busy || generating} onClick={() => void action.mutate('/me/summary', 'POST', value ? { retry: true } : {},
        'Summary requested.')}>{value ? 'Refresh summary' : 'Prepare summary'}</Button>
    </Block>
    <Feedback {...action} />
  </Panel>;
}

export function CirclePage({ me, roundOnly = false }: { me: Me; roundOnly?: boolean }) {
  const read = useRead<CircleDirectory>('/circle');
  const openProfile = useProfile();
  if (read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!read.data) return <CirclePending roundOnly={roundOnly} />;
  const { circle, currentRound, members } = read.data;
  const zone = me.profile?.timezone ?? circle.timezone;
  const group = me.membership?.inspirationHandle;
  const visibleMembers = group ? members.filter(member => read.data?.groupMemberIds?.includes(member.userId)) : members;
  const showPeople = visibleMembers.some(member => member.userId !== me.userId);
  return <>
    <PageHeading eyebrow={roundOnly ? 'Creator circle' : `Creator circle · ${circle.city}`}
      title={roundOnly ? 'This round.' : group ? `@${group} Inspo Group` : circle.name}
      description={roundOnly ? 'Make time for a new introduction when it works for you.'
        : group ? `Meet Toronto creators in ${circle.name} who share this inspiration.`
        : `A private circle for Toronto creators with ${circle.cadenceDays === 14 ? 'biweekly' : 'weekly'} rounds.`} />
    {/* The round as one grouped row: what's open, when it closes, and the way in. On its own page with nothing open,
        the page says so in the middle, as iOS does when there's nothing to show. */}
    {roundOnly && !currentRound ? <Empty icon={CalendarDays} title="No round is open"
      description="Curators open each round when the circle is ready." /> : <View style={circleStyles.group}>
      <View style={circleStyles.round}>
        <View style={[circleStyles.roundMark, currentRound && circleStyles.roundMarkOn]}>
          <CalendarDays size={22} color={currentRound ? '#ffffff' : stan.accent} aria-hidden />
        </View>
        <View style={circleStyles.grow}>
          <Text style={circleStyles.name} accessibilityRole="header">{currentRound ? 'Current round' : 'No round is open'}</Text>
          <Text style={circleStyles.detail}>{currentRound ? `Opt-in cutoff ${dateTime(currentRound.optInCutoff, zone)}`
            : 'Curators open each round when the circle is ready.'}</Text>
        </View>
      </View>
      {currentRound && <View style={circleStyles.roundAction}>
        <LinkButton to={`/rounds/${currentRound.id}`}>Open this round <ArrowRight size={17} aria-hidden /></LinkButton>
      </View>}
    </View>}
    {!roundOnly && (showPeople ? <View style={circleStyles.section}>
      <View style={circleStyles.sectionHead}>
        <Text style={type.section} accessibilityRole="header">{group ? 'Creators in your group' : 'Creators in your circle'}</Text>
        <Text style={[circleStyles.detail, circleStyles.figures]}>{visibleMembers.length}</Text>
      </View>
      <View style={circleStyles.group} accessibilityRole="list">
        {visibleMembers.map((member, index) => {
          const tags = [...new Set([...member.nicheTags, ...member.formatTags])].filter(Boolean).map(tag => tag.replaceAll('_', ' '));
          return <Pressable key={member.userId} accessibilityRole="button" accessibilityHint="Opens their profile"
            accessibilityLabel={[member.displayName, member.provenance.label, ...tags, member.completedMeeting ? 'Mutually reported meeting' : '']
              .filter(Boolean).join(', ')}
            onPress={event => openProfile(memberProfile({ userId: member.userId, name: member.displayName }, me.userId, {
              knownFor: member.bio || null, place: member.city || null, tags,
              platforms: member.links.map(url => ({ platform: platformOf(url), url })) }), event.nativeEvent)}
            style={({ pressed }) => [circleStyles.member, pressed && circleStyles.pressed]}>
            <Avatar name={member.displayName} size={50} />
            <View style={[circleStyles.grow, circleStyles.memberText, index > 0 && circleStyles.divider]}>
              <View style={circleStyles.nameRow}>
                <Text style={[circleStyles.name, circleStyles.shrink]} numberOfLines={1}>{member.displayName}</Text>
                {member.completedMeeting && <Award size={15} color={stan.accent} aria-hidden />}
              </View>
              <Text style={circleStyles.detail} numberOfLines={1}>{member.provenance.label}</Text>
              {tags.length > 0 && <Text style={circleStyles.tags} numberOfLines={1}>{tags.join(' · ')}</Text>}
            </View>
          </Pressable>;
        })}
      </View>
    </View> : <Empty icon={UsersRound} title={group ? 'You’re the first visible member of this group' : 'Your founding circle is being formed'}
      description="Member profiles will appear here when they join and choose to share their card.">
      {me.membership?.status === 'admitted' && <LinkButton to="/connections" secondary>View connections & invites</LinkButton>}
    </Empty>)}
  </>;
}

const pendingMembers = [[46, 70, 58], [58, 54, 40], [40, 64, 66], [52, 48, 50]] as const;

/** The circle while it loads: its opening line, the round's row, then the group of creators. */
function CirclePending({ roundOnly }: { roundOnly: boolean }) {
  return <Pending style={circleStyles.pending}>
    <View><Bone width="90%" height={12} line={24} /><Bone width="52%" height={12} line={24} /></View>
    <View style={circleStyles.group}>
      <View style={circleStyles.round}>
        <Bone size={44} radius={14} />
        <View style={circleStyles.grow}><Bone width="48%" height={13} line={22} /><Bone width="76%" height={11} line={19} /></View>
      </View>
    </View>
    {!roundOnly && <View style={circleStyles.section}>
      <View style={circleStyles.sectionHead}><Bone width={190} height={16} line={25} /></View>
      <View style={circleStyles.group}>
        {pendingMembers.map(([name, detail, tags], index) => <View key={name} style={circleStyles.member}>
          <Bone size={50} />
          <View style={[circleStyles.grow, circleStyles.memberText, index > 0 && circleStyles.divider]}>
            <Bone width={`${name}%`} height={13} line={22} />
            <Bone width={`${detail}%`} height={11} line={19} />
            <Bone width={`${tags}%`} height={10} line={18} />
          </View>
        </View>)}
      </View>
    </View>}
  </Pending>;
}

/** A creator's page while it loads: their face, name and where they are, their bio, and what they can share. */
function MemberPending() {
  return <Pending style={circleStyles.pending}>
    <View style={circleStyles.hero}>
      <Bone size={96} />
      <View style={circleStyles.heroText}>
        <Bone width={180} height={20} line={31} />
        <Bone width={140} height={11} line={19} />
        <Bone width={170} height={11} line={19} />
      </View>
    </View>
    <View><Bone width="94%" height={13} line={25} /><Bone width="88%" height={13} line={25} /><Bone width="56%" height={13} line={25} /></View>
    <View style={circleStyles.group}>
      {[72, 58].map((width, index) => <View key={width} style={[circleStyles.fact, index > 0 && circleStyles.factDivider]}>
        <Bone width={84} height={9} line={14} />
        <Bone width={`${width}%`} height={12} line={22} />
      </View>)}
    </View>
  </Pending>;
}

export function MemberPage({ me, memberId }: { me: Me; memberId: string }) {
  const read = useRead<MemberDetail>(`/circle/members/${memberId}`);
  const data = read.data;
  if (read.error) return <ReadError error={read.error} retry={read.refresh} publicMissing />;
  if (!data) return <MemberPending />;
  const facts = [data.city, data.stage && titleCase(data.stage)].filter(Boolean).join(' · ');
  return <Block className="narrow">
    <PageHeading back="/circle" eyebrow="Creator circle" title={data.displayName} />
    {/* Who they are first, the way a contact card opens: face, name, where and how far along. */}
    <View style={circleStyles.hero}>
      <Avatar name={data.displayName} size={96} />
      <View style={circleStyles.heroText}>
        <Text style={[type.title, circleStyles.center]} accessibilityRole="header">{data.displayName}</Text>
        {!!facts && <View style={circleStyles.factRow}>
          {data.city && <MapPin size={14} color={stan.muted} aria-hidden />}
          <Text style={circleStyles.detail}>{facts}</Text>
        </View>}
        <Text style={[circleStyles.detail, circleStyles.center]}>{data.provenance.label}</Text>
      </View>
      {data.completedMeeting && <View style={circleStyles.met}>
        <Award size={15} color={stan.accent} aria-hidden /><Text style={circleStyles.metText}>Mutually reported meeting</Text>
      </View>}
    </View>
    {!!data.bio && <Text style={circleStyles.bio}>{data.bio}</Text>}
    <Tags values={[...new Set([...data.nicheTags, ...data.formatTags])]} />
    {(data.strengthTags.length > 0 || data.needTags.length > 0) && <View style={circleStyles.group}>
      {data.strengthTags.length > 0 && <View style={circleStyles.fact}>
        <Text style={type.overline}>Can share</Text>
        <Text style={circleStyles.factValue}>{data.strengthTags.map(tag => titleCase(tag.replaceAll('_', ' '))).join(', ')}</Text>
      </View>}
      {data.needTags.length > 0 && <View style={[circleStyles.fact, data.strengthTags.length > 0 && circleStyles.factDivider]}>
        <Text style={type.overline}>Interested in</Text>
        <Text style={circleStyles.factValue}>{data.needTags.map(tag => titleCase(tag.replaceAll('_', ' '))).join(', ')}</Text>
      </View>}
    </View>}
    {data.links.length > 0 && <Panel title="Creator references"><Block className="tags">{data.links.map(url => <SourceLink key={url} url={url} />)}</Block></Panel>}
    {data.summary !== null && <Panel title="Approved summary"><SummaryText value={data.summary as Summary} /></Panel>}
    {data.evidence.length > 0 && <Panel title="Circle-shared excerpts">
      {data.evidence.map(excerpt => <Block key={excerpt.id}><Copy as="h3">{titleCase(excerpt.kind)}</Copy><Copy as="blockquote">{excerpt.text}</Copy>
        <SourceLink url={excerpt.sourceUrl}>Source reference</SourceLink></Block>)}
    </Panel>}
    {data.userId !== me.userId && me.circle && <Panel title="Existing connection">
      {data.connection?.status === 'active' || data.connection?.status === 'pending'
        ? <><Copy>{data.connection.status === 'active' ? 'You’ve both acknowledged this connection.' : 'An acknowledgement is pending.'}</Copy><LinkButton to="/connections" secondary>Manage connections</LinkButton></>
        : <AssertConnection member={data} />}
      <ReportForm circleId={me.circle.id} subjectId={data.userId} />
    </Panel>}
  </Block>;
}

function AssertConnection({ member }: { member: MemberDetail }) {
  const action = useAction();
  const [knows, setKnows] = useState(false);
  const [attributionConsent, setAttribution] = useState(false);
  return <Block className="form">
    <Toggle checked={knows} onValueChange={checked => setKnows(checked)}>I already know {member.displayName} personally.</Toggle>
    <Toggle checked={attributionConsent} onValueChange={checked => setAttribution(checked)}>Allow attribution if we both agree.</Toggle>
    <Block><Button disabled={!knows || action.busy} onClick={() => void action.mutate('/connections', 'POST',
      { memberId: member.userId, knows: true, attributionConsent }, 'Acknowledgement requested.')}>Request acknowledgement</Button></Block>
    <Feedback {...action} />
  </Block>;
}

type ReportCategory = 'safety' | 'incorrect_evidence' | 'attendance_correction' | 'deletion' | 'other';

export function ReportForm({ circleId, subjectId, matchId, category, label }: {
  circleId: string; subjectId?: string; matchId?: string; category?: ReportCategory; label?: string;
}) {
  const action = useAction();
  const [sent, setSent] = useState(false);
  return <Disclosure className="disclosure" title={label ?? 'Report or block privately'}>
    {sent ? <Copy role="status" className="feedback success">Your report was sent privately to the curators.</Copy> : <Form className="form" onSubmit={data => {
      void action.mutate('/reports', 'POST', {
        circleId, subjectId: subjectId ?? null, matchId: matchId ?? null, category: category ?? stringValue(data, 'category'),
        note: stringValue(data, 'note'), block: data.has('block'),
      }, 'Report submitted.').then(result => { if (result) setSent(true); });
    }}>
      {!category && <Field label="Category"><Select name="category">
        <Option value="safety">Safety</Option><Option value="incorrect_evidence">Incorrect introduction reason</Option>
        {matchId && <Option value="attendance_correction">Attendance correction</Option>}<Option value="other">Other</Option>
      </Select></Field>}
      <Field label={category === 'deletion' ? 'Deletion request' : 'Private note'} hint="Only the curators can see what you write here.">
        <Input name="note" rows={3} required maxLength={2000} />
      </Field>
      {(subjectId || matchId) && (!category || category === 'safety') && <Toggle name="block">Also block this person and cancel any active match with them.</Toggle>}
      <Block><Button type="submit" tone="secondary" disabled={action.busy}>Send private request</Button></Block>
      <Feedback {...action} />
    </Form>}
  </Disclosure>;
}

type Invite = Connections['invites'][number];
type IssuedInvite = { link: string | null; linkReissueRequired: boolean };

export function ConnectionsPage({ me }: { me: Me }) {
  const read = useRead<Connections>('/connections');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const data = read.data;
  if (read.error) return <ReadError error={read.error} retry={read.refresh} />;
  if (!data) return <PanelsPending panels={3} />;
  const { allowance } = data;
  const circleId = me.membership?.circleId ?? me.circle?.id;
  function issued(result?: IssuedInvite) {
    if (!result) return;
    setLink(result.link);
    setCopied(false);
    setLinkError(result.linkReissueRequired && !result.link);
  }
  return <>
    <PageHeading eyebrow="Your circle" title="Connections & invites." description="Record people you already know or invite a creator you know personally." />
    <Block className="columns">
      <Block className="stack">
        <Panel title="Personal invitations" description={me.membership?.inspirationHandle
          ? `Invite someone you know to the @${me.membership.inspirationHandle} Inspo Group. Each unused link reserves an invite until it expires or is revoked.`
          : 'Redeemed invitations use an allowance slot. Unused links reserve one until expiry or revocation.'}>
          <Allowance {...allowance} />
          {circleId && (allowance.available > 0 ? <InviteForm circleId={circleId} onIssue={issued} />
            : <Copy className="muted">There’s no available invitation capacity right now.</Copy>)}
          {linkError && <Copy role="status" className="feedback">This link was already issued. Reissue it below if you need a fresh copy.</Copy>}
          {link && <Block className="link-box"><Field label="Copy the invitation link now" hint="This link is only shown here. Share it personally with the intended recipient.">
            <Input value={link} readOnly selectOnFocus />
          </Field><Button tone="secondary" onClick={async () => {
            const copied = await copyInvitation(link);
            setCopied(copied);
            if (!copied) setLinkError(false);
          }}><CopyIcon size={16} aria-hidden /> {copied ? 'Link copied' : 'Copy invitation link'}</Button></Block>}
        </Panel>
        <Panel title="Your sent invitations">
          {data.invites.length > 0 ? data.invites.map(invite =>
            <InviteRow key={invite.id} invite={invite} onIssue={issued} zone={me.profile?.timezone} onRevoke={() => setLink(null)} />)
            : <Copy className="muted">You haven’t sent any invitations yet.</Copy>}
        </Panel>
      </Block>
      <Panel title="Known connections" description="Attribution is possible only after two people acknowledge the relationship and agree to share it.">
        {data.connections.length ? data.connections.map(connection => <ConnectionRow key={connection.id} connection={connection} />)
          : <Copy className="muted">No connections to review. You can request an acknowledgement on a member’s profile.</Copy>}
      </Panel>
    </Block>
  </>;
}

/** What's left of your invitations, as a figure and a bar of used, reserved and available slots. */
function Allowance({ used, reserved, available }: Connections['allowance']) {
  const total = Math.max(1, used + reserved + available);
  return <View style={circleStyles.allowance} accessible
    accessibilityLabel={`${available} available, ${used} used, ${reserved} reserved`}>
    <View style={circleStyles.allowanceHead}>
      <Text style={circleStyles.allowanceFigure}>{available}</Text>
      <View style={circleStyles.grow}>
        <Text style={circleStyles.name}>Available</Text>
        <Text style={[circleStyles.detail, circleStyles.figures]}>{used} used · {reserved} reserved</Text>
      </View>
    </View>
    <View style={circleStyles.meter}>
      {used > 0 && <View style={[circleStyles.meterPart, { flex: used / total, backgroundColor: stan.accent }]} />}
      {reserved > 0 && <View style={[circleStyles.meterPart, { flex: reserved / total, backgroundColor: stan.tintLine }]} />}
      <View style={[circleStyles.meterPart, { flex: available / total }]} />
    </View>
  </View>;
}

function InviteForm({ circleId, onIssue }: { circleId: string; onIssue: (result?: IssuedInvite) => void }) {
  const action = useAction();
  return <Form className="form" onSubmit={data => {
    void action.mutate<IssuedInvite>('/invites', 'POST', {
      circleId, recipientEmail: stringValue(data, 'recipientEmail'), knows: true, attributionConsent: data.has('attributionConsent'),
    }, 'Invitation prepared.').then(onIssue);
  }}>
    <Field label="Recipient’s email"><Input required type="email" name="recipientEmail" placeholder="creator@example.com" maxLength={254} /></Field>
    <Toggle required name="knows">I know this person personally.</Toggle>
    <Toggle name="attributionConsent">Allow this connection to be named when we both agree.</Toggle>
    <Button type="submit" disabled={action.busy}><Link2 size={17} aria-hidden /> Create invitation link</Button>
    <Feedback {...action} />
  </Form>;
}

export function InviteRow({ invite, onIssue, onRevoke, zone }: {
  invite: Invite; onIssue: (result?: IssuedInvite) => void; onRevoke?: () => void; zone?: string;
}) {
  const action = useAction();
  return <Block className="list-row">
    <Block className="spread"><Copy as="strong">{invite.recipientEmail}</Copy><Chip>{titleCase(invite.status)}</Chip></Block>
    <Copy className="muted">{invite.status === 'redeemed' && invite.redeemedAt ? 'Redeemed ' + dateTime(invite.redeemedAt, zone)
      : 'Expires ' + dateTime(invite.expiresAt, zone)}</Copy>
    {['issued', 'expired', 'revoked'].includes(invite.status) && <Block className="actions">
      <Button tone="secondary" disabled={action.busy} onClick={async () => {
        if (await confirmAction('Issue a new link for this recipient? The previous link will stop working.')) {
          void action.mutate<IssuedInvite>(`/invites/${invite.id}/reissue`, 'POST',
            { expectedStatus: invite.status }, 'New invitation link created.').then(onIssue);
        }
      }}>Reissue link</Button>
      {invite.status === 'issued' && <Button tone="ghost" disabled={action.busy} onClick={async () => {
        if (await confirmAction('Revoke this unused invitation?')) void action.mutate(`/invites/${invite.id}/revoke`, 'POST',
          { expectedStatus: invite.status }, 'Invitation revoked.').then(result => { if (result) onRevoke?.(); });
      }}>Revoke</Button>}
    </Block>}
    <Feedback {...action} />
  </Block>;
}

function ConnectionRow({ connection }: { connection: Connections['connections'][number] }) {
  const action = useAction();
  const [checked, setChecked] = useState(false);
  const path = `/connections/${connection.id}`;
  const expectedVersion = connection.version;
  return <Block className="list-row">
    <Block className="spread"><Link to={`/circle/members/${connection.member.userId}`}>{connection.member.displayName}</Link>
      <Chip>{titleCase(connection.status)}</Chip></Block>
    {connection.status === 'pending' && !connection.acknowledged && <Block className="form">
      <Copy>Do you already know each other?</Copy>
      <Toggle checked={checked} onValueChange={checked => setChecked(checked)}>Allow attribution if we both agree.</Toggle>
      <Block className="actions"><Button disabled={action.busy} onClick={() => void action.mutate(`${path}/respond`, 'POST',
        { expectedVersion, action: 'acknowledge', attributionConsent: checked }, 'Connection acknowledged.')}>I know this person</Button>
        <Button tone="secondary" disabled={action.busy} onClick={() => void action.mutate(`${path}/respond`, 'POST',
          { expectedVersion, action: 'decline', attributionConsent: false }, 'Request declined.')}>Decline</Button></Block>
    </Block>}
    {connection.status === 'pending' && connection.acknowledged && <Copy className="muted">Waiting for their acknowledgement.</Copy>}
    {connection.status === 'active' && <Toggle checked={connection.attributionConsent} disabled={action.busy}
      onValueChange={checked => void action.mutate(path, 'PUT', { expectedVersion, action: 'set_attribution', attributionConsent: checked },
        'Attribution preference updated.')}>Allow my connection to be named.</Toggle>}
    {['pending', 'active'].includes(connection.status) && connection.acknowledged &&
      <Button tone="ghost" disabled={action.busy} onClick={async () => {
        if (await confirmAction('Withdraw your acknowledgement for this connection?')) {
          void action.mutate(path, 'PUT', { expectedVersion, action: 'withdraw' }, 'Connection withdrawn.');
        }
      }}>Withdraw acknowledgement</Button>}
    <Feedback {...action} />
  </Block>;
}

const circleStyles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
  // An inset grouped list, as in Settings: white, rounded, no outline.
  group: { overflow: 'hidden', borderRadius: 22, borderCurve: 'continuous', backgroundColor: '#ffffff' },
  round: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  roundMark: { width: 44, height: 44, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    backgroundColor: stan.tint },
  roundMarkOn: { backgroundColor: stan.accent },
  roundAction: { paddingHorizontal: 16, paddingBottom: 16 },
  section: { gap: 10, paddingTop: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 4 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16 },
  pressed: { backgroundColor: stan.soft },
  memberText: { gap: 2, paddingVertical: 14, paddingRight: 16 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: stan.ink, fontSize: 17, lineHeight: 22, fontFamily: font.semibold },
  detail: { color: stan.muted, fontFamily: font.regular, fontSize: 14, lineHeight: 19 },
  tags: { color: stan.accent, fontSize: 13, lineHeight: 18, fontFamily: font.medium },
  hero: { alignItems: 'center', gap: 14, paddingTop: 8, paddingBottom: 4 },
  heroText: { alignItems: 'center', gap: 4 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  met: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: stan.tint },
  metText: { color: stan.accent, fontSize: 13, fontFamily: font.semibold },
  bio: { color: stan.ink, fontFamily: font.regular, fontSize: 17, lineHeight: 25 },
  fact: { gap: 4, padding: 16 },
  factDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: stan.line },
  factValue: { color: stan.ink, fontFamily: font.regular, fontSize: 16, lineHeight: 22 },
  allowance: { gap: 12, paddingBottom: 6 },
  allowanceHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  allowanceFigure: { ...type.largeTitle, color: stan.accent, fontVariant: ['tabular-nums'], minWidth: 34 },
  meter: { height: 6, flexDirection: 'row', gap: 2, overflow: 'hidden', borderRadius: 3, backgroundColor: stan.soft },
  meterPart: { borderRadius: 3 },
  // A page's parts sit 16 apart.
  pending: { gap: 16 },
});
