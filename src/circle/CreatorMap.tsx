import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { contactSearchInput, socialProfiles, type SocialProfile } from '../../web/lib/contracts/contact-socials';
import type { ContactEdges } from '../../web/lib/contracts/contacts';
import type { AskCreators, AskPlace, CreatorMapStatus, CreatorMatch } from '../../web/lib/contracts/creator-map';
import type { Me } from '../../web/lib/contracts/member';
import type { AskState } from '../creator-map/AskConnect';
import { contactPhotoUri } from '../creator-map/contactPhotos';
import { loadContacts, saveContact, toggleContactSocial } from '../creator-map/contacts';
import { unnamedContact, type ContactSearch, type WebContact, type WebPerson } from '../creator-map/people';
import { canPickContacts, pickContact } from '../creator-map/pickContact';
import { CreatorMapScreen } from '../creator-map/Screen';
import { pageVisible } from '../ui/environment';
import { Loading } from '../ui/Kit';
import { errorMessage, RequestError, useRead, useRuntime } from './runtime';

const noContacts: WebContact[] = [];
const noMatches: CreatorMatch[] = [];

export function CreatorMapPage({ me, active, onboarding = false }: { me: Me; active: boolean; onboarding?: boolean }) {
  const { request, navigate, accountPath, invitation, returnPath, clearReturnPath, instagram, startInstagramFor } = useRuntime();
  const [status, setStatus] = useState<CreatorMapStatus>({ status: 'pending' });
  const [retry, setRetry] = useState<{ retryOf?: string }>();
  const [networkError, setNetworkError] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contacts, setContacts] = useState(noContacts);
  const [searches, setSearches] = useState<Record<string, ContactSearch | undefined>>({});
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [ask, setAsk] = useState<AskState>({ status: 'idle' });
  const [found, setFound] = useState(noMatches);
  // Contact Edges saved on the server: the whole address book, with the place and socials found for each.
  const linked = useRead<ContactEdges>(active ? '/me/contacts' : null);
  const { refresh: refreshLinked } = linked;
  const lookingUp = linked.data ? linked.data.total > linked.data.done : false;
  const asking = useRef(0);
  const contactAction = useRef(false);
  const pendingSearches = useRef(new Set<string>());
  const { instagramHandle: handle, userId } = me;
  const displayName = me.profile?.displayName;
  const destination = accountPath(me.destination);
  const target = onboarding ? returnPath() ?? invitation() : null;
  // Members land on their profile first, where Stanley fills it in and asks for location.
  const next = target && target !== '/creator-map' ? target : me.destination === '/circle' ? '/profile' : destination;

  useEffect(() => {
    if (onboarding && !handle) navigate(destination, true);
  }, [destination, handle, navigate, onboarding]);

  useEffect(() => {
    if (!handle || !active) return;
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    let payload = retry ?? {};
    async function poll() {
      if (pageVisible()) {
        try {
          const result = await request<CreatorMapStatus>('/me/creator-map', 'POST', payload);
          if (!mounted) return;
          payload = {};
          setStatus(result);
          setNetworkError(false);
          if (result.status !== 'pending') return;
        } catch {
          if (!mounted) return;
          setNetworkError(true);
        }
      }
      timer = setTimeout(poll, 5000);
    }
    void poll();
    return () => { mounted = false; clearTimeout(timer); };
  }, [active, handle, request, retry]);

  useEffect(() => {
    if (!canPickContacts || !active) return;
    let mounted = true;
    void loadContacts(userId).then(entries => {
      if (mounted) setContacts(entries);
    }, () => {
      if (mounted) setContactError('Your saved contacts couldn’t be loaded.');
    });
    return () => { mounted = false; };
  }, [active, userId]);

  useEffect(() => {
    if (!active || !lookingUp) return;
    const timer = setInterval(() => { if (pageVisible()) refreshLinked(); }, 5000);
    return () => clearInterval(timer);
  }, [active, lookingUp, refreshLinked]);

  const allContacts = useMemo<WebContact[]>(() => {
    const saved = linked.data?.contacts ?? [];
    const edges = new Map(saved.map(contact => [contact.id, contact]));
    const picked = new Set(contacts.map(contact => contact.id));
    return [
      ...contacts.map(contact => ({ ...contact, place: edges.get(contact.id)?.place, avatar: edges.get(contact.id)?.avatar })),
      ...saved.filter(contact => !picked.has(contact.id))
        .map(({ id, name, profiles, place, avatar }) => ({ id, name, profiles, place, avatar, linked: true })),
    ];
  }, [contacts, linked.data]);

  const result = handle && status.status === 'ready' ? status.result : undefined;
  const ownAvatar = handle ? status.status === 'ready' ? status.result.avatar : status.avatar : undefined;
  const people = useMemo<WebPerson[]>(() => {
    const instagramHandles = (contact: WebContact) => (contact.profiles ?? [])
      .filter(profile => profile.platform === 'Instagram').map(profile => profile.account.toLowerCase());
    const linkedHandles = new Set(allContacts.flatMap(instagramHandles));
    const matchAvatars = new Map(result?.matches.map(match => [match.handle.toLowerCase(), match.avatar]));
    return [
      { id: 'you', kind: 'you', profile: { handle: handle ?? '', name: displayName || handle || 'You', avatar: ownAvatar } },
      ...(result?.matches ?? []).filter(match => !linkedHandles.has(match.handle.toLowerCase()))
        .map(match => ({ id: `creator:${match.handle}`, kind: 'creator' as const, profile: match })),
      ...allContacts.map(contact => ({
        id: `contact:${contact.id}`, kind: 'contact' as const, contact,
        profile: { handle: '', name: contact.name, avatar: contactPhotoUri(userId, contact.photoFile) ?? contact.avatar },
        linkedAvatar: instagramHandles(contact).map(username => matchAvatars.get(username)).find(avatar => !!avatar) ?? undefined,
      })),
      ...found.filter(match => !matchAvatars.has(match.handle) && !linkedHandles.has(match.handle))
        .map(match => ({ id: `found:${match.handle}`, kind: 'found' as const, profile: match })),
    ];
  }, [allContacts, displayName, found, handle, ownAvatar, result, userId]);
  const selection = people.find(person => person.id === selected);

  /** Finds the place in the question first so the globe can fly there while the slower web search runs. */
  async function askConnect(query: string) {
    const attempt = ++asking.current;
    setAsk({ status: 'locating', query });
    try {
      const { place } = await request<AskPlace>('/me/ask/place', 'POST', { query });
      if (attempt !== asking.current) return;
      setAsk({ status: 'searching', query, place });
      const exclude = people.flatMap(person => person.kind === 'creator' || person.kind === 'found' ? [person.profile.handle] : [])
        .slice(-100);
      const { creators } = await request<AskCreators>('/me/ask/creators', 'POST', { query, place, exclude });
      if (attempt !== asking.current) return;
      setFound(previous => [...previous, ...creators.filter(creator => !previous.some(match => match.handle === creator.handle))]);
      setAsk({ status: 'done', query, place, count: creators.length });
    } catch (error) {
      if (attempt !== asking.current) return;
      const message = error instanceof RequestError && error.code === 'setup_required' ? 'Ask Connect isn’t set up yet.' : errorMessage(error);
      setAsk({ status: 'error', query, message });
    }
  }

  async function changeContact(remove?: WebContact) {
    if (contactAction.current || (remove && pendingSearches.current.has(remove.id))) return;
    contactAction.current = true;
    setAdding(true);
    setContactError('');
    try {
      const contact = remove ?? await pickContact();
      if (!contact) return;
      const linked = contacts.find(entry => entry.id === contact.id);
      if (!remove?.linked) setContacts(await saveContact(userId, contact, Boolean(remove)));
      // The server keeps the Contact Edge, so matching sees it and the lookup can place it on the globe.
      const edge = remove ? request('/me/contacts', 'DELETE', { id: contact.id })
        : request('/me/contacts', 'POST', { contacts: [{ id: contact.id, name: contact.name.slice(0, 100),
          urls: (contact.profiles ?? []).map(profile => profile.url).slice(0, 8) }] });
      if (remove?.linked) await edge;
      void edge.then(refreshLinked, () => {});
      if (remove) setSearches(previous => ({ ...previous, [remove.id]: undefined }));
      setSelected(remove ? undefined : `contact:${contact.id}`);
      if (!remove && !linked && contact.name !== unnamedContact && contactSearchInput.safeParse({ name: contact.name }).success) {
        Alert.alert('Find public socials?', 'Search shares this contact’s name with OpenAI to find public profiles.', [
          { text: 'Skip', style: 'cancel' },
          { text: 'Search', onPress: () => void findSocials(contact) },
        ]);
      }
    } catch {
      setContactError(remove ? 'That contact couldn’t be removed. Try again.' : 'That contact couldn’t be added. Try again.');
    } finally {
      contactAction.current = false;
      setAdding(false);
    }
  }

  async function findSocials(contact: WebContact) {
    if (pendingSearches.current.has(contact.id)) return;
    const input = contactSearchInput.safeParse({ name: contact.name });
    if (!input.success) {
      setSearches(previous => ({ ...previous, [contact.id]: { status: 'invalid-name' } }));
      return;
    }
    pendingSearches.current.add(contact.id);
    setSearches(previous => ({ ...previous, [contact.id]: { status: 'loading' } }));
    try {
      const profiles = await request<SocialProfile[]>('/me/contact-socials', 'POST', input.data);
      setSearches(previous => ({ ...previous, [contact.id]: { status: 'ready', profiles: socialProfiles(profiles.map(profile => profile.url)) } }));
    } catch (error) {
      const status = error instanceof RequestError && error.code === 'setup_required' ? 'unavailable' : 'error';
      setSearches(previous => ({ ...previous, [contact.id]: { status } }));
    } finally {
      pendingSearches.current.delete(contact.id);
    }
  }

  async function toggleSocial(contact: WebContact, profile: SocialProfile) {
    if (contactAction.current) return;
    contactAction.current = true;
    setAdding(true);
    setContactError('');
    try {
      setContacts(await toggleContactSocial(userId, contact.id, profile));
    } catch {
      setContactError('That profile couldn’t be updated. Try again.');
    } finally {
      contactAction.current = false;
      setAdding(false);
    }
  }

  if (onboarding && !handle) return <Loading />;
  return <CreatorMapScreen people={people} active={active} status={handle ? status : undefined}
    networkError={networkError} contactError={contactError} adding={adding} selection={selection} ask={ask}
    onAsk={query => void askConnect(query)}
    onDismissAsk={() => { asking.current++; setAsk({ status: 'idle' }); }}
    onClearError={() => setContactError('')}
    onSelect={person => setSelected(person?.id)}
    onAdd={canPickContacts ? () => void changeContact() : undefined}
    contactSearch={selection?.kind === 'contact' ? searches[selection.contact.id] : undefined}
    onSearch={selection?.kind === 'contact' && !selection.contact.linked && selection.contact.name !== unnamedContact ? () => void findSocials(selection.contact) : undefined}
    onToggleSocial={selection?.kind === 'contact' && !selection.contact.linked ? profile => void toggleSocial(selection.contact, profile) : undefined}
    onRemove={selection?.kind === 'contact' ? () => void changeContact(selection.contact) : undefined}
    onConnect={!handle && instagram.phase !== 'starting' ? () => startInstagramFor('/web') : undefined}
    nextLabel={next === '/onboarding' || next === '/profile' ? 'Continue to profile' : 'Continue'}
    onContinue={onboarding ? () => { clearReturnPath(); navigate(next, true); } : undefined}
    onRetry={() => {
      setNetworkError(false);
      setStatus({ status: 'pending', avatar: ownAvatar });
      setRetry(status.status === 'failed' ? { retryOf: status.attemptId } : {});
    }} />;
}
