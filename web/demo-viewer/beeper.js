import { createClient, ClientEvent, Filter, MatrixEventEvent, RoomEvent, SyncState } from 'matrix-js-sdk';
import { decodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api/index.js';
import { logger } from 'matrix-js-sdk/lib/logger.js';

const homeserver = 'https://matrix.beeper.com';
const dialog = document.querySelector('#beeper-dialog');
const signIn = document.querySelector('#beeper-sign-in');
const choose = document.querySelector('#beeper-choose');
const unlock = document.querySelector('#beeper-unlock');
const roomSelect = document.querySelector('#beeper-room');
const notice = document.querySelector('#beeper-notice');
const status = document.querySelector('#beeper-status');
const empty = document.querySelector('#beeper-empty');
const chat = document.querySelector('#beeper-chat');
const messages = document.querySelector('#beeper-messages');
const thread = document.querySelector('#beeper-thread');
const controls = document.querySelector('#beeper-controls');
const accountActions = document.querySelector('#beeper-account-actions');
const connect = document.querySelector('#beeper-connect');
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

let session;
let client;
let selectedRoom;
let selectedTitle;
let recovery;
let busy = false;

// SDK diagnostic logs can carry room or account identifiers.
logger.setLevel('silent', false);

export function openChatSettings() {
  if (!dialog.open) dialog.showModal();
}

function showSettings() {
  signIn.hidden = Boolean(session);
  accountActions.hidden = !session;
  choose.hidden = !session || !roomSelect.options.length;
  unlock.hidden = !selectedRoom || !client?.getCrypto();
  connect.hidden = Boolean(selectedRoom);
  connect.textContent = session ? 'Chat settings' : 'Connect Beeper';
  if (!selectedRoom) status.textContent = session ? 'Beeper is connected.'
    : 'Sign in to see the Stanley chat here.';
}

async function withStatus(message, action) {
  if (busy) return;
  busy = true;
  const buttons = dialog.querySelectorAll('button:not(#beeper-close)');
  for (const button of buttons) button.disabled = true;
  notice.textContent = message;
  try {
    notice.textContent = await action() || '';
  } catch (error) {
    notice.textContent = error instanceof Error && error.name === 'BeeperViewError'
      ? error.message : 'Could not reach Beeper. Try again.';
  } finally {
    busy = false;
    for (const button of buttons) button.disabled = false;
    showSettings();
  }
}

function feedback(message) {
  return Object.assign(new Error(message), { name: 'BeeperViewError' });
}

async function matrixRead(path) {
  const response = await fetch(homeserver + path, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw feedback('Could not load your Beeper chats.');
  return response.json();
}

async function discoverRooms() {
  // Fetch full member state without message history so we can match unnamed chats.
  const filter = {
    presence: { types: [] },
    account_data: { types: ['m.direct'] },
    room: {
      timeline: { types: [], limit: 0 },
      state: { types: ['m.room.name', 'm.room.member', 'm.bridge', 'uk.half-shot.bridge'] },
      ephemeral: { types: [] },
      account_data: { types: [] },
    },
  };
  const data = await matrixRead('/_matrix/client/v3/sync?' + new URLSearchParams({
    filter: JSON.stringify(filter),
    set_presence: 'offline',
  }));
  const direct = data.account_data?.events?.find(event => event.type === 'm.direct')?.content ?? {};
  const directRooms = new Set(Object.values(direct).filter(Array.isArray).flat());
  const options = [];
  for (const [id, room] of Object.entries(data.rooms?.join ?? {})) {
    const state = room.state?.events ?? [];
    const bridge = (state.find(event => event.type === 'm.bridge') ??
      state.find(event => event.type === 'uk.half-shot.bridge'))?.content;
    const members = state.filter(event => event.type === 'm.room.member' && event.content?.membership === 'join');
    const peers = members.filter(event => event.state_key !== session.user_id && event.state_key !== bridge?.bridgebot);
    const bridgeBotJoined = members.some(event => event.state_key === bridge?.bridgebot);
    const memberCount = room.summary?.['m.joined_member_count'] ?? members.length;
    const bridgeRoomType = bridge?.['com.beeper.room_type.v2'];
    const isDirect = bridgeRoomType ? bridgeRoomType === 'dm'
      : directRooms.has(id) || memberCount - Number(bridgeBotJoined) <= 2;
    if (!isDirect) continue;

    const name = state.find(event => event.type === 'm.room.name')?.content?.name;
    const title = [name, bridge?.channel?.displayname, ...peers.map(event => event.content.displayname)]
      .find(candidate => /\bstanley(?:ai)?\b/i.test(candidate ?? ''));
    if (!title) continue;

    const network = bridge?.protocol?.displayname;
    options.push(new Option(network ? `${title} · ${network}` : title, id));
  }
  roomSelect.replaceChildren(...options);
  if (options.some(option => option.value === selectedRoom)) roomSelect.value = selectedRoom;
  return options.length ? '' : 'Open your direct chat with Stanley in Beeper, then refresh chats here.';
}

function renderMessages() {
  if (!selectedRoom || !client) return;
  const events = client.getRoom(selectedRoom)?.getLiveTimeline().getEvents() ?? [];
  const recent = events.filter(event => !event.isRedacted() && event.getType() === 'm.room.message' &&
    typeof event.getContent().body === 'string' && ['m.text', 'm.notice'].includes(event.getContent().msgtype)).slice(-20);
  const encrypted = events.some(event => event.isDecryptionFailure());
  thread.textContent = encrypted ? `${selectedTitle} · Encrypted history` : selectedTitle;
  chat.hidden = recent.length === 0;
  empty.hidden = recent.length > 0;
  status.textContent = encrypted ? 'Open Chat settings to unlock encrypted replies.'
    : 'Waiting for messages from Stanley.';

  const follow = messages.children.length === 0 || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 30;
  const rows = recent.map(event => {
    const mine = event.getSender() === session.user_id;
    const item = document.createElement('li');
    const label = document.createElement('span');
    const body = document.createElement('p');
    item.className = mine ? 'beeper-message mine' : 'beeper-message';
    label.textContent = `${mine ? 'You' : 'Stanley'} · ${time.format(event.getTs())}`;
    body.textContent = event.getContent().body;
    item.append(label, body);
    return item;
  });
  messages.replaceChildren(...rows);
  if (follow) chat.scrollTop = chat.scrollHeight;
}

async function openRoom(id) {
  if (!client) {
    const activeClient = createClient({
      baseUrl: homeserver,
      accessToken: session.access_token,
      userId: session.user_id,
      deviceId: session.device_id,
      localTimeoutMs: 35_000,
      cryptoCallbacks: {
        getSecretStorageKey: async ({ keys }) => recovery && recovery.id in keys ? [recovery.id, recovery.key] : null,
      },
    });
    await activeClient.initRustCrypto({ useIndexedDB: false });
    const filter = new Filter(session.user_id);
    filter.setDefinition({
      presence: { limit: 0 },
      room: {
        rooms: Array.from(roomSelect.options, option => option.value),
        timeline: { limit: 20 },
        ephemeral: { limit: 0 },
      },
    });
    activeClient.on(RoomEvent.Timeline, renderMessages);
    activeClient.on(MatrixEventEvent.Decrypted, renderMessages);
    activeClient.on(ClientEvent.Sync, state => {
      if (state === SyncState.Prepared || state === SyncState.Syncing) renderMessages();
      if (state === SyncState.Error && chat.hidden) status.textContent = 'Waiting to reconnect to Beeper.';
    });
    await activeClient.startClient({ filter, initialSyncLimit: 20, lazyLoadMembers: true, disablePresence: true });
    client = activeClient;
  }
  selectedRoom = id;
  selectedTitle = roomSelect.selectedOptions[0]?.textContent ?? 'Stanley';
  controls.hidden = false;
  renderMessages();
  dialog.close();
}

async function disconnect() {
  const accessToken = session?.access_token;
  client?.stopClient();
  client = undefined;
  session = undefined;
  selectedRoom = undefined;
  selectedTitle = undefined;
  recovery?.key.fill(0);
  recovery = undefined;
  roomSelect.replaceChildren();
  messages.replaceChildren();
  controls.hidden = true;
  chat.hidden = true;
  empty.hidden = false;
  const response = await fetch(homeserver + '/_matrix/client/v3/logout', {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: '{}', redirect: 'error', signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!response?.ok) return 'Disconnected here. Remove the viewer device from Beeper if it is still listed.';
  dialog.close();
}

signIn.addEventListener('submit', event => {
  event.preventDefault();
  void withStatus('Signing in to Beeper…', async () => {
    const user = document.querySelector('#beeper-user').value.trim();
    const passwordField = document.querySelector('#beeper-password');
    const password = passwordField.value;
    passwordField.value = '';
    const identifier = !user.startsWith('@') && user.includes('@')
      ? { type: 'm.id.thirdparty', medium: 'email', address: user }
      : { type: 'm.id.user', user };
    try {
      session = await createClient({ baseUrl: homeserver, localTimeoutMs: 15_000 }).loginRequest({
        type: 'm.login.password', identifier, password, initial_device_display_name: 'Stan Connect demo viewer',
      });
    } catch (error) {
      if (error?.httpStatus === 403 || error?.httpStatus === 401) {
        throw feedback('Beeper declined the login. Check your Matrix password and try again.');
      }
      throw error;
    }
    return discoverRooms();
  });
});

choose.addEventListener('submit', event => {
  event.preventDefault();
  void withStatus('Connecting to the Stanley chat…', () => openRoom(roomSelect.value));
});

unlock.addEventListener('submit', event => {
  event.preventDefault();
  void withStatus('Unlocking replies…', async () => {
    const input = document.querySelector('#beeper-recovery');
    const value = input.value.trim();
    input.value = '';
    let key;
    try {
      key = decodeRecoveryKey(value);
    } catch {
      throw feedback('Enter the Beeper recovery key for this account.');
    }
    const entry = await client.secretStorage.getKey();
    if (!entry || !await client.secretStorage.checkKey(key, entry[1])) {
      throw feedback('That recovery key does not match this Beeper account.');
    }
    recovery?.key.fill(0);
    recovery = { id: entry[0], key };
    try {
      await client.getCrypto().loadSessionBackupPrivateKeyFromSecretStorage();
    } catch {
      throw feedback('Beeper has no matching message backup for this recovery key.');
    }
    renderMessages();
    dialog.close();
  });
});

document.querySelector('#beeper-close').addEventListener('click', () => dialog.close());
document.querySelector('#beeper-settings').addEventListener('click', openChatSettings);
document.querySelector('#beeper-reload').addEventListener('click', () => void withStatus('Looking for Stanley…', discoverRooms));
document.querySelector('#beeper-disconnect').addEventListener('click', () => void withStatus('Disconnecting…', disconnect));
