'use dom';

import * as Dialog from '@radix-ui/react-dialog';
import { Asset } from 'expo-asset';
import type { DOMProps } from 'expo/dom';
import {
  ArrowLeft, ArrowRight, Bookmark, CalendarDays, Camera, Clapperboard, Code2, Compass,
  MapPin, Mic, Music2, Palette, Paintbrush, PenLine, Shirt, Sparkles, UserRound,
  UserRoundPlus, UsersRound, Utensils, X, type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { interests, sharedInterests, type Interest, type MeetupAction, type MeetupDraft,
  type Network, type Profile, type ProfileDraft } from '../model';
import { Button, Chip, CreatorCard, Empty, Portrait, SaveButton, Tags } from './Components';
import { getError, MeetupForm, ProfileForm } from './Forms';
import { Meetups } from './Meetups';
import './styles.css';

const tabs = [
  { title: 'Discover', icon: Compass }, { title: 'Saved', icon: Bookmark },
  { title: 'Meetups', icon: CalendarDays }, { title: 'Profile', icon: UserRound },
] as const;
type Tab = (typeof tabs)[number]['title'];

const filters: Record<Interest, LucideIcon> = {
  Photography: Camera, Film: Clapperboard, Design: Palette, Music: Music2,
  Illustration: Paintbrush, Writing: PenLine, Fashion: Shirt, Food: Utensils,
  Podcasts: Mic, Technology: Code2,
};

const fontAssets = [
  ['DM Sans', 400, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2')],
  ['DM Sans', 500, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2')],
  ['DM Sans', 600, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff2')],
  ['DM Sans', 700, 'normal', require('@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2')],
  ['Instrument Serif', 400, 'normal', require('@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2')],
  ['Instrument Serif', 400, 'italic', require('@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2')],
] as const;

const fontStyles = fontAssets.map(([family, weight, style, source]) => {
  const uri = JSON.stringify(Asset.fromModule(source).uri);
  return `@font-face { font-family: '${family}'; font-weight: ${weight}; font-style: ${style}; font-display: swap; src: url(${uri}) format('woff2'); }`;
}).join('\n');

type Props = {
  dom?: DOMProps;
  network: Network;
  demo: boolean;
  ready: boolean;
  savedIds: string[];
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  saveProfile: (profile: ProfileDraft) => Promise<void>;
  toggleSaved: (id: string) => Promise<void>;
  submitMeetup: (draft: MeetupDraft) => Promise<void>;
  updateMeetup: (id: string, action: MeetupAction) => Promise<void>;
};

export default function StanConnect({
  network, demo, ready, savedIds, error, refreshing, refresh, saveProfile, toggleSaved, submitMeetup, updateMeetup,
}: Props) {
  const [tab, setTab] = useState<Tab>('Discover');
  const [filter, setFilter] = useState<Interest | null>(null);
  const [detail, setDetail] = useState<{ creator: Profile; plan: boolean } | null>(null);
  const [actionError, setActionError] = useState('');
  const scroller = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLElement | null>(null);

  const { profile, creators, meetups } = network;
  const selected = profile?.interests ?? [];
  const matches = creators
    .map((creator) => ({ creator, shared: sharedInterests(creator, selected).length }))
    .filter(({ creator, shared }) => filter ? creator.interests.includes(filter) : shared > 0)
    .sort((a, b) => b.shared - a.shared || a.creator.name.localeCompare(b.creator.name))
    .map(({ creator }) => creator);
  const saved = creators.filter((creator) => savedIds.includes(creator.id));

  function navigate(next: Tab) {
    setTab(next);
    setActionError('');
    if (next !== tab) scroller.current?.scrollTo({ top: 0 });
    if (!demo && (next === 'Discover' || next === 'Meetups')) void refresh();
  }

  function saveCreator(id: string) {
    setActionError('');
    void toggleSaved(id).catch((cause) => setActionError(getError(cause)));
  }

  function openCreator(creator: Profile) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDetail({ creator, plan: false });
  }

  function cards(people: Profile[]) {
    return (
      <div className="creator-grid">
        {people.map((creator) => (
          <CreatorCard key={creator.id} creator={creator} interests={selected} saved={savedIds.includes(creator.id)}
            onOpen={() => openCreator(creator)} onSave={() => saveCreator(creator.id)} />
        ))}
      </div>
    );
  }

  async function submit(draft: MeetupDraft) {
    await submitMeetup(draft);
    setDetail(null);
    navigate('Meetups');
  }

  return (
    <div className="app-shell">
      <style>{fontStyles}</style>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="wordmark"><span className="brand-mark" aria-hidden="true">✦<i>✦</i></span><span>stan<b>connect</b></span></div>
          {profile?.city && (
            <button type="button" className="city" aria-label={`Change city, ${profile.city}`} onClick={() => navigate('Profile')}>
              <MapPin size={15} aria-hidden="true" /><span>{profile.city}</span>
            </button>
          )}
        </div>
      </header>
      <main className="scroller" ref={scroller}>
        <div className="page">
          {ready && (error || actionError) && (
            <div className="error-banner" role="alert">
              <span>{error || actionError}</span>
              {error && !demo && <Button variant="quiet" disabled={refreshing} onClick={() => void refresh()}>Retry</Button>}
            </div>
          )}
          {!ready && <div className="loading" role="status"><span className="spinner" />Loading StanConnect</div>}
          {ready && tab === 'Discover' && (
            <>
              <section className="hero">
                <div className="orbit" aria-hidden="true"><span>✦</span><i>✧</i><b /></div>
                <h1>Find your<br /><em>creative people.</em></h1>
                <p>Meet creators who share your interests and make something together.</p>
              </section>
              {profile ? (
                <>
                  <div className="filter-rail" role="group" aria-label="Filter creators by interest">
                    <Chip label="For you" icon={Sparkles} selected={!filter} onClick={() => setFilter(null)} />
                    {interests.map((interest) => (
                      <Chip key={interest} label={interest} icon={filters[interest]} selected={filter === interest}
                        onClick={() => setFilter(filter === interest ? null : interest)} />
                    ))}
                  </div>
                  <div className="section-head">
                    <h2>Creators nearby</h2>
                    <span aria-live="polite">{matches.length} {demo ? 'demo ' : ''}{matches.length === 1 ? 'creator' : 'creators'}</span>
                  </div>
                  {matches.length > 0 ? cards(matches) : (
                    <Empty icon={UsersRound} title={filter ? `No local matches for ${filter}` : 'No matches nearby yet'}
                      description={filter ? 'Try another interest to find local creators.' : 'Try another interest or add more to your profile.'}>
                      {filter
                        ? <Button variant="secondary" onClick={() => setFilter(null)}>Show my matches</Button>
                        : <Button variant="secondary" onClick={() => navigate('Profile')}>Edit interests</Button>}
                    </Empty>
                  )}
                </>
              ) : (
                <Empty icon={UserRoundPlus} title="Join your local creative community" description="Add your city and creative interests to see who’s nearby.">
                  <Button icon={ArrowRight} onClick={() => navigate('Profile')}>Create your profile</Button>
                </Empty>
              )}
            </>
          )}
          {ready && tab === 'Saved' && (
            <>
              <div className="page-title"><h1>Saved creators</h1><p>Keep track of people you’d like to meet.</p></div>
              {saved.length > 0 ? cards(saved) : (
                <Empty icon={Bookmark} title="No saved creators yet" description="Use the bookmark on a creator’s card to save them here.">
                  <Button variant="secondary" onClick={() => navigate('Discover')}>Discover creators</Button>
                </Empty>
              )}
            </>
          )}
          {ready && tab === 'Meetups' && (
            <Meetups meetups={meetups} profileId={profile?.id} demo={demo} onDiscover={() => navigate('Discover')}
              onAction={updateMeetup} refreshing={refreshing} onRefresh={refresh} />
          )}
          {ready && tab === 'Profile' && (
            <ProfileForm key={profile?.id || 'new'} profile={profile} demo={demo} onSave={async (draft) => {
              await saveProfile(draft);
              setFilter(null);
              navigate('Discover');
            }} />
          )}
        </div>
      </main>
      <nav className="tabbar" aria-label="Main navigation">
        <div className="tabbar-inner">
          {tabs.map(({ title, icon: Icon }) => (
            <button key={title} type="button" aria-label={title} aria-current={tab === title ? 'page' : undefined} onClick={() => navigate(title)}>
              <span><Icon size={21} strokeWidth={tab === title ? 2.3 : 1.7} aria-hidden="true" /></span>{title}
            </button>
          ))}
        </div>
      </nav>
      <Dialog.Root open={Boolean(detail)} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        {detail && (
          <Dialog.Portal>
            <Dialog.Overlay className="dialog-overlay" />
            <Dialog.Content className="dialog" onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}>
              <div className="dialog-top">
                {detail.plan
                  ? <button type="button" className="icon-button" aria-label="Back to creator" onClick={() => setDetail({ ...detail, plan: false })}><ArrowLeft size={20} /></button>
                  : <SaveButton creator={detail.creator} saved={savedIds.includes(detail.creator.id)} onSave={() => saveCreator(detail.creator.id)} />}
                <Dialog.Close className="icon-button" aria-label={detail.plan ? 'Close planner' : 'Close profile'}><X size={20} /></Dialog.Close>
              </div>
              {detail.plan ? (
                <div className="dialog-body" key="planner">
                  <Dialog.Title>Plan a meetup</Dialog.Title>
                  <Dialog.Description className="dialog-subtitle">Make a plan with {detail.creator.name} in {detail.creator.city}.</Dialog.Description>
                  <MeetupForm creator={detail.creator} demo={demo} onSubmit={submit} />
                </div>
              ) : (
                <div className="dialog-body" key="creator">
                  <div className="profile-portrait"><Portrait creator={detail.creator} /></div>
                  <Dialog.Title>{detail.creator.name}</Dialog.Title>
                  <Dialog.Description className="dialog-subtitle">{detail.creator.role}</Dialog.Description>
                  <p className="profile-location"><MapPin size={16} aria-hidden="true" />{[detail.creator.neighborhood, detail.creator.city].filter(Boolean).join(', ')}</p>
                  {detail.creator.bio && <p className="bio">{detail.creator.bio}</p>}
                  <h3>Creative interests</h3>
                  <Tags all={detail.creator.interests} shared={sharedInterests(detail.creator, selected)} />
                  {actionError && <p className="error" role="alert">{actionError}</p>}
                  <Button icon={ArrowRight} onClick={() => setDetail({ ...detail, plan: true })}>Plan a meetup</Button>
                </div>
              )}
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </Dialog.Root>
    </div>
  );
}
