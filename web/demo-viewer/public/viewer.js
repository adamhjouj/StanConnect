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
const activityRow = document.querySelector('#stanley-activity');
const studioRow = document.querySelector('#studio-row');
const studioActivity = document.querySelector('#studio-activity');
const studioLabels = {
  queued: 'Queued',
  resolving: 'Fetching clips',
  editing: 'Editing',
  exporting: 'Preparing export',
  ready: 'Ready',
  failed: 'Failed',
};
const setupInvite = document.querySelector('#setup-invite');
const stanley = document.querySelector('#stanley');
const stanleyArt = document.querySelector('#stanley-art');
const stanleyTitle = document.querySelector('#stanley-title');
const callCount = document.querySelector('#call-count');
const callFigure = callCount.querySelector('.count-figure');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const showHere = document.querySelector('#show-here');
const activityKeyPattern = /^[a-f0-9]{64}$/;
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
let activityKey = '';
let activityTimer;
let activityVersion = 0;
let activityPrimed = false;
let configured = false;
let activityMood = 'off';
let shownCount = 0;
let countFrame;
let noticeTimer;
let idleTimer;

// Stanley's moods, from his own animations (src/ui/StanleyMood.tsx), for what the API activity says he is doing.
const moods = {
  invite: { art: 'waving', title: 'Hi, I’m Stanley 👋' },
  off: { art: 'sleeping', title: 'Resting for now' },
  waiting: { art: 'idle', title: 'Ready for the first call' },
  working: { art: 'scrolling-phone', title: 'Working on it' },
  done: { art: 'idle', title: 'All caught up' },
  lost: { art: 'idle', title: 'I can’t reach the relay' },
};
// Whether this page shows the feeds: 'pending' until the display lock (display.js) answers, then 'here' or 'elsewhere'.
let display = 'pending';
let displaySocket = null;
let displayTimer;
let displayRetries = 0;

const feeds = Array.from(document.querySelectorAll('[data-feed]'), (section) => {
  const key = section.dataset.feed;
  return {
    key,
    name: section.dataset.name,
    screen: section.dataset.screen,
    section,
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
    elsewhere: ['Paused', 'Showing on another screen'],
    live: ['Live', ''],
  };
  feed.status.dataset.state = state;
  feed.section.dataset.state = state;
  [feed.status.textContent, feed.placeholder.textContent] = labels[state];
  feed.placeholder.parentElement.hidden = state === 'live';
}

function showFeeds(values) {
  feeds.forEach((feed, index) => {
    feed.link = values[index];
  });
  if (feeds.some((feed) => feed.link)) connectDisplay();
  else disconnectDisplay();
  loadFrames();
}

/** Loads each feed's VDO.Ninja viewer while this page shows the feeds, and removes them while it doesn't. */
function loadFrames() {
  for (const feed of feeds) {
    const href = display === 'here' && feed.link ? feed.link.href : '';
    if (feed.loaded !== href) {
      feed.loaded = href;
      feed.frame = null;
      feed.video.replaceChildren();
      if (href) {
        const source = new URL(href);
        // lowlatency shows each frame as soon as it arrives, instead of holding about 100 ms of video in a buffer.
        for (const option of ['cleanoutput', 'transparent', 'noaudio', 'lowlatency']) source.searchParams.set(option, '1');

        const frame = document.createElement('iframe');
        frame.title = feed.screen;
        frame.allow = 'autoplay';
        frame.tabIndex = -1;
        frame.referrerPolicy = 'no-referrer';
        frame.src = source.href;
        feed.frame = frame;
        feed.video.append(frame);
        setStatus(feed, 'waiting');
      }
    }
    if (!href) setStatus(feed, !feed.link ? 'empty' : display === 'elsewhere' ? 'elsewhere' : 'waiting');
  }
}

function setDisplay(state) {
  clearTimeout(displayTimer);
  if (display === state) return;
  display = state;
  showHere.hidden = state !== 'elsewhere';
  loadFrames();
}

// Every VDO.Ninja viewer is another stream each phone encodes and uploads, so one page at a time loads the feeds. The
// page keeps an id for its tab, so a reload keeps the display. If the lock can't be reached, the page shows the feeds.
const displayId = (() => {
  try {
    const saved = sessionStorage.getItem('display-id');
    if (saved) return saved;
    const id = crypto.randomUUID();
    sessionStorage.setItem('display-id', id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
})();

function connectDisplay() {
  if (displaySocket) return;
  const address = new URL('/api/display', location.href);
  address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  address.searchParams.set('id', displayId);
  let socket;
  try {
    socket = new WebSocket(address);
  } catch {
    setDisplay('here');
    return;
  }
  displaySocket = socket;
  if (display === 'pending') displayTimer = setTimeout(() => setDisplay('here'), 3000);
  const keepalive = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) socket.send('ping');
  }, 30_000);
  socket.addEventListener('open', () => {
    displayRetries = 0;
  });
  socket.addEventListener('message', ({ data }) => {
    if (data === 'pong') return;
    try {
      const { showing } = JSON.parse(data);
      if (typeof showing === 'boolean') setDisplay(showing ? 'here' : 'elsewhere');
    } catch {
      // Not a display message.
    }
  });
  socket.addEventListener('close', () => {
    clearInterval(keepalive);
    if (displaySocket !== socket) return;
    displaySocket = null;
    // A page keeps what it was showing while it reconnects.
    if (display === 'pending') setDisplay('here');
    displayTimer = setTimeout(connectDisplay, Math.min(30_000, 1000 * 2 ** displayRetries++));
  });
}

function disconnectDisplay() {
  clearTimeout(displayTimer);
  const socket = displaySocket;
  displaySocket = null;
  socket?.close();
  display = 'pending';
  showHere.hidden = true;
}

function refreshControls() {
  configured = Boolean(activityKey || feeds.some((feed) => feed.link));
  share.hidden = !configured;
  clearFeeds.hidden = !configured;
  setup.textContent = configured ? 'Edit feeds' : 'Set up feeds';
  stanley.toggleAttribute('data-configured', configured);
  setMood(activityMood);
}

/** Replays a one-off animation, such as a bump when a call comes in. */
function replay(element, className, animation) {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
  element.addEventListener('animationend', function done(event) {
    if (event.animationName !== animation) return;
    element.classList.remove(className);
    element.removeEventListener('animationend', done);
  });
}

function setMood(name) {
  const mood = moods[configured ? name : 'invite'];
  stanley.dataset.mood = configured ? name : 'invite';
  const art = reducedMotion.matches ? '/stanley/still.png' : `/stanley/${mood.art}.gif`;
  if (stanleyArt.getAttribute('src') !== art) stanleyArt.src = art;
  if (stanleyTitle.textContent !== mood.title) {
    stanleyTitle.textContent = mood.title;
    replay(stanleyTitle, 'said', 'said');
  }
}

/** The number of calls counts up to its value, and a new call makes Stanley hop. */
function showCount(value) {
  callCount.hidden = value === null;
  cancelAnimationFrame(countFrame);
  if (value === null) {
    shownCount = 0;
    callFigure.textContent = '0';
    return;
  }
  const from = shownCount;
  shownCount = value;
  if (activityPrimed && value > from) {
    replay(callCount, 'bumped', 'bump');
    replay(stanleyArt.parentElement, 'hop', 'hop');
  }
  if (reducedMotion.matches || value <= from) {
    callFigure.textContent = String(value);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / 900);
    callFigure.textContent = String(Math.round(from + (value - from) * (1 - (1 - progress) ** 3)));
    if (progress < 1) countFrame = requestAnimationFrame(step);
  };
  countFrame = requestAnimationFrame(step);
}

function showActivity(message, call) {
  const recent = Boolean(call && Date.now() - call.at < 12_000);
  activityRow.parentElement.toggleAttribute('data-recent', recent);
  const text = call ? `${call.count} ${call.count === 1 ? 'API call' : 'API calls'} · HTTP ${call.status} · ${clock.format(call.at)}` : message;
  if (activityRow.textContent !== text) activityRow.textContent = text;
  activityMood = !activityKey ? 'off' : call ? (recent ? 'working' : 'done')
    : message === 'Activity unavailable' ? 'lost' : 'waiting';
  setMood(activityMood);
  showCount(activityKey ? call?.count ?? 0 : null);
}

/** Stanley Studio's latest montage job, shown only once the relay has seen one. */
function showStudio(job) {
  studioRow.hidden = !job;
  if (!job) return;
  const stage = Object.hasOwn(studioLabels, job.stage) ? job.stage : null;
  const text = `Studio · ${stage ? studioLabels[stage] : 'Accepted'}`;
  if (studioActivity.textContent !== text) studioActivity.textContent = text;
  studioRow.dataset.tone = stage === 'ready' || stage === 'failed' ? stage : 'working';
}

function announce(text, fleeting = false) {
  clearTimeout(noticeTimer);
  notice.textContent = text;
  if (fleeting) noticeTimer = setTimeout(() => { if (notice.textContent === text) notice.textContent = ''; }, 4000);
}

function watchActivity(key) {
  if (key === activityKey) return;
  activityKey = key;
  const version = ++activityVersion;
  activityPrimed = false;
  clearTimeout(activityTimer);
  showActivity(key ? 'Waiting for API calls' : 'Activity relay off');
  showStudio(null);
  if (!key) return;

  async function poll() {
    try {
      const response = await fetch('/api/activity', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error('Activity unavailable');
      const { stanley, studio } = await response.json();
      if (activityVersion === version) {
        showActivity('Waiting for API calls', stanley);
        showStudio(studio);
        activityPrimed = true;
      }
    } catch {
      if (activityVersion === version) showActivity('Activity unavailable');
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
  announce(invalid ? 'A feed link or activity key is invalid. Open feed setup to update it.' : '');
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
  announce('');
  dialog.close();
}

// A screen share from the VDO.Ninja app never reports `view-connection: true`, so a feed goes live when its video
// track arrives, and waits again when VDO.Ninja reports the connection closed.
window.addEventListener('message', (event) => {
  if (event.origin !== vdoOrigin) return;
  const feed = feeds.find((candidate) => candidate.frame?.contentWindow === event.source);
  const { action, value } = event.data ?? {};
  if (!feed) return;
  if (action === 'new-video-track-added' || (action === 'view-connection' && value === true)) {
    setStatus(feed, 'live');
  } else if (action === 'end-view-connection' || (action === 'view-connection' && value === false)) {
    setStatus(feed, 'waiting');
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
    formError.textContent = 'Use a different viewer link for each device.';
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
    announce('Viewer link copied.', true);
  } catch {
    announce('Copy the viewer link from your browser’s address bar.');
  }
});

showHere.addEventListener('click', () => {
  if (displaySocket?.readyState === WebSocket.OPEN) displaySocket.send('claim');
  else setDisplay('here');
});

fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await viewer.requestFullscreen();
  } catch {
    announce('Full screen is unavailable in this browser.');
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  wake();
});

// On the projector the exit control and pointer hide once the pointer rests.
function wake() {
  viewer.removeAttribute('data-idle');
  clearTimeout(idleTimer);
  if (document.fullscreenElement) idleTimer = setTimeout(() => viewer.setAttribute('data-idle', ''), 2500);
}
viewer.addEventListener('pointermove', wake);
document.addEventListener('keydown', wake);

setupInvite.addEventListener('click', () => setup.click());
reducedMotion.addEventListener('change', () => setMood(activityMood));

window.addEventListener('hashchange', readSharedLink);
readSharedLink();

// Reset demo: takes Leon back to contacts through the Worker (reset.js). It asks for the passcode every time and keeps
// nothing, so a copied viewer link can't reset.
const resetDialog = document.querySelector('#reset-dialog');
const resetForm = document.querySelector('#reset-form');
const resetPasscode = document.querySelector('#reset-passcode');
const resetStatus = document.querySelector('#reset-status');
const resetSubmit = document.querySelector('#reset-submit');

function showResetStatus(text, state = '') {
  resetStatus.textContent = text;
  resetStatus.dataset.state = state;
}

document.querySelector('#reset-open').addEventListener('click', () => {
  resetPasscode.value = '';
  resetPasscode.removeAttribute('aria-invalid');
  showResetStatus('');
  resetDialog.showModal();
  resetPasscode.focus();
});
document.querySelector('#reset-cancel').addEventListener('click', () => resetDialog.close());

resetForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const passcode = resetPasscode.value.trim();
  if (!passcode) {
    showResetStatus('Enter the passcode.', 'error');
    resetPasscode.setAttribute('aria-invalid', 'true');
    resetPasscode.focus();
    return;
  }
  resetSubmit.disabled = true;
  resetPasscode.removeAttribute('aria-invalid');
  showResetStatus('Resetting…');
  try {
    const response = await fetch('/api/reset', {
      method: 'POST',
      headers: { Authorization: `Bearer ${passcode}` },
      signal: AbortSignal.timeout(45_000),
    });
    if (response.status === 401) {
      resetPasscode.value = '';
      resetPasscode.setAttribute('aria-invalid', 'true');
      resetPasscode.focus();
      showResetStatus('That passcode isn’t right.', 'error');
      return;
    }
    if (!response.ok) throw new Error('Reset failed');
    resetPasscode.value = '';
    const { live, remembered } = await response.json();
    const research = live ? ` Stanley remembers ${remembered} contacts and researches ${live} live.` : '';
    // Some locales end the time with a period ("1:05 p.m."), so it sits in parentheses rather than ending a sentence.
    showResetStatus(`Leon is back at Connect your contacts (reset at ${clock.format(Date.now())}).${research} ` +
      'Close Stan Connect on Leon’s phone and open it again.');
  } catch {
    showResetStatus('The reset didn’t go through. Try again.', 'error');
  } finally {
    resetSubmit.disabled = false;
  }
});
