const vdoOrigin = 'https://vdo.ninja';
const viewer = document.querySelector('.viewer');
const setup = document.querySelector('#setup');
const share = document.querySelector('#share');
const fullscreen = document.querySelector('#fullscreen');
const dialog = document.querySelector('#feed-setup');
const form = document.querySelector('#feed-form');
const formError = document.querySelector('#form-error');
const clearFeeds = document.querySelector('#clear-feeds');
const notice = document.querySelector('#notice');
const activityInput = document.querySelector('#activity-key');
const activityRows = Array.from(document.querySelectorAll('[data-activity]'));
const studioBadge = document.querySelector('#studio-badge');
const studioLabels = {
  queued: 'Queued',
  resolving: 'Fetching clips',
  editing: 'Editing',
  exporting: 'Preparing export',
  ready: 'Ready',
  failed: 'Failed',
};
const activityKeyPattern = /^[a-f0-9]{64}$/;
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
let activityKey = '';
let activityTimer;
let activityVersion = 0;

const feeds = Array.from(document.querySelectorAll('[data-feed]'), (section) => {
  const key = section.dataset.feed;
  const name = section.querySelector('h2, h3').textContent.trim();
  return {
    key,
    name,
    status: section.querySelector('.feed-status'),
    placeholder: section.querySelector('[data-placeholder]'),
    video: section.querySelector('.video'),
    input: document.querySelector(`#${key}-link`),
    link: null,
    frame: null,
  };
});

function viewerLink(value) {
  if (!value?.trim()) return null;

  const supplied = new URL(value.trim());
  const stream = supplied.searchParams.get('view');
  if (supplied.origin !== vdoOrigin || supplied.pathname !== '/' || supplied.username || supplied.password ||
      !stream || !/^[a-z0-9_-]{1,64}(?::s)?$/i.test(stream) || supplied.searchParams.has('push')) {
    throw new Error('Enter a VDO.Ninja Viewer Link.');
  }

  const link = new URL(vdoOrigin);
  link.searchParams.set('view', stream);
  for (const key of ['room', 'password', 'p', 'hash', 'salt', 'audience', 'wss']) {
    if (supplied.searchParams.has(key)) link.searchParams.set(key, supplied.searchParams.get(key));
  }
  return link;
}

function setStatus(feed, state) {
  const labels = {
    empty: ['No feed', 'Waiting for setup'],
    waiting: ['Waiting', 'Waiting for screen share'],
    live: ['Live', ''],
  };
  feed.status.dataset.state = state;
  [feed.status.textContent, feed.placeholder.textContent] = labels[state];
  feed.placeholder.parentElement.hidden = state === 'live';
}

function showFeeds(values) {
  feeds.forEach((feed, index) => {
    const link = values[index];
    if (feed.link?.href === link?.href) return;

    feed.link = link;
    feed.video.replaceChildren();
    feed.frame = null;
    setStatus(feed, link ? 'waiting' : 'empty');
    if (!link) return;

    const source = new URL(link);
    for (const option of ['cleanoutput', 'transparent', 'noaudio']) source.searchParams.set(option, '1');

    const frame = document.createElement('iframe');
    frame.title = `${feed.name}’s phone screen`;
    frame.allow = 'autoplay';
    frame.tabIndex = -1;
    frame.referrerPolicy = 'no-referrer';
    frame.src = source.href;
    feed.frame = frame;
    feed.video.append(frame);
  });
}

function refreshControls() {
  const configured = Boolean(activityKey || feeds.some((feed) => feed.link));
  share.hidden = !configured;
  clearFeeds.hidden = !configured;
  setup.textContent = configured ? 'Edit feeds' : 'Set up feeds';
}

function showActivity(message, studioPlaceholder, calls = {}) {
  for (const row of activityRows) {
    const call = calls[row.dataset.activity];
    row.parentElement.toggleAttribute('data-recent', Boolean(call && Date.now() - call.at < 12_000));
    const text = call ? `${call.count} ${call.count === 1 ? 'API call' : 'API calls'} · HTTP ${call.status} · ${clock.format(call.at)}` : message;
    if (row.textContent !== text) row.textContent = text;
  }

  const studio = calls.studio;
  const stage = studio?.stage;
  const label = Object.hasOwn(studioLabels, stage) ? studioLabels[stage]
    : studio ? 'Accepted' : studioPlaceholder;
  if (studioBadge.textContent !== label) studioBadge.textContent = label;
  studioBadge.dataset.tone = stage === 'ready' || stage === 'failed' ? stage : studio ? 'working' : 'idle';
}

function watchActivity(key) {
  if (key === activityKey) return;
  activityKey = key;
  const version = ++activityVersion;
  clearTimeout(activityTimer);
  if (key) showActivity('Waiting for API calls', 'Idle');
  else showActivity('Activity relay off', 'Relay off');
  if (!key) return;

  async function poll() {
    try {
      const response = await fetch('/api/activity', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error('Activity unavailable');
      const calls = await response.json();
      if (activityVersion === version) showActivity('Waiting for API calls', 'Idle', calls);
    } catch {
      if (activityVersion === version) showActivity('Activity unavailable', 'Unavailable');
    } finally {
      if (activityVersion === version) activityTimer = setTimeout(poll, 2500);
    }
  }

  void poll();
}

function readSharedLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  let invalid = false;
  const links = feeds.map((feed) => {
    try {
      return viewerLink(params.get(feed.key));
    } catch {
      invalid = true;
      return null;
    }
  });
  const key = params.get('activity') || '';
  if (key && !activityKeyPattern.test(key)) invalid = true;
  watchActivity(activityKeyPattern.test(key) ? key : '');
  showFeeds(links);
  refreshControls();
  notice.textContent = invalid ? 'A feed link or activity key is invalid. Open feed setup to update it.' : '';
}

function saveFeeds(links, key) {
  const params = new URLSearchParams();
  feeds.forEach((feed, index) => {
    if (links[index]) params.set(feed.key, links[index].href);
  });
  if (key) params.set('activity', key);
  const address = new URL(location.href);
  address.hash = params.toString();
  history.replaceState(null, '', address);
  watchActivity(key);
  showFeeds(links);
  refreshControls();
  notice.textContent = '';
  dialog.close();
}

window.addEventListener('message', (event) => {
  if (event.origin !== vdoOrigin || event.data?.action !== 'view-connection') return;
  const feed = feeds.find((candidate) => candidate.frame?.contentWindow === event.source);
  if (feed && typeof event.data.value === 'boolean') {
    setStatus(feed, event.data.value ? 'live' : 'waiting');
  }
});

setup.addEventListener('click', () => {
  for (const feed of feeds) {
    feed.input.value = feed.link?.href ?? '';
    feed.input.removeAttribute('aria-invalid');
  }
  activityInput.value = activityKey;
  activityInput.removeAttribute('aria-invalid');
  formError.hidden = true;
  dialog.showModal();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  formError.hidden = true;
  activityInput.removeAttribute('aria-invalid');
  const links = [];
  for (const feed of feeds) {
    feed.input.removeAttribute('aria-invalid');
    try {
      links.push(viewerLink(feed.input.value));
    } catch {
      formError.textContent = `Use the VDO.Ninja Viewer Link for ${feed.name}.`;
      formError.hidden = false;
      feed.input.setAttribute('aria-invalid', 'true');
      feed.input.focus();
      return;
    }
  }

  const key = activityInput.value.trim().toLowerCase();
  if (key && !activityKeyPattern.test(key)) {
    formError.textContent = 'Use the API activity key printed by the relay.';
    formError.hidden = false;
    activityInput.setAttribute('aria-invalid', 'true');
    activityInput.focus();
    return;
  }
  if (!key && !links.some(Boolean)) {
    formError.textContent = 'Add a viewer link or an activity key.';
    formError.hidden = false;
    feeds[0].input.focus();
    return;
  }
  const active = links.filter(Boolean);
  if (new Set(active.map(link => link.href)).size !== active.length) {
    formError.textContent = 'Use a different viewer link for each phone.';
    formError.hidden = false;
    return;
  }

  saveFeeds(links, key);
});

document.querySelector('#close-setup').addEventListener('click', () => dialog.close());
clearFeeds.addEventListener('click', () => saveFeeds(feeds.map(() => null), ''));

share.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    notice.textContent = 'Viewer link copied.';
  } catch {
    notice.textContent = 'Copy the viewer link from your browser’s address bar.';
  }
});

fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await viewer.requestFullscreen();
  } catch {
    notice.textContent = 'Full screen is unavailable in this browser.';
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
});

window.addEventListener('hashchange', readSharedLink);
readSharedLink();

const connectBeeper = document.querySelector('#beeper-connect');
connectBeeper.addEventListener('click', async () => {
  connectBeeper.disabled = true;
  try {
    const { openChatSettings } = await import('/beeper/beeper.js');
    openChatSettings();
  } catch {
    document.querySelector('#beeper-status').textContent = 'Could not load the Beeper connection. Try again.';
  } finally {
    connectBeeper.disabled = false;
  }
});
