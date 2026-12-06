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

const feeds = Array.from(document.querySelectorAll('[data-feed]'), (section) => {
  const key = section.dataset.feed;
  return {
    key,
    name: section.querySelector('h2').textContent,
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
      !stream || !/^[a-z0-9_-]{1,64}$/i.test(stream) || supplied.searchParams.has('push')) {
    throw new Error('Enter the Viewer Link from the VDO.Ninja app.');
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

  const count = feeds.filter((feed) => feed.link).length;
  share.hidden = count === 0;
  clearFeeds.hidden = count === 0;
  setup.textContent = count ? 'Edit feeds' : 'Set up feeds';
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
  showFeeds(links);
  notice.textContent = invalid ? 'A viewer link is invalid. Open feed setup to update it.' : '';
}

function saveFeeds(links) {
  const params = new URLSearchParams();
  feeds.forEach((feed, index) => {
    if (links[index]) params.set(feed.key, links[index].href);
  });
  const address = new URL(location.href);
  address.hash = params.toString();
  history.replaceState(null, '', address);
  showFeeds(links);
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
  formError.hidden = true;
  dialog.showModal();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  formError.hidden = true;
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

  if (!links.some(Boolean)) {
    formError.textContent = 'Add at least one viewer link.';
    formError.hidden = false;
    feeds[0].input.focus();
    return;
  }
  if (links[0] && links[0].href === links[1]?.href) {
    formError.textContent = 'Use a different viewer link for each phone.';
    formError.hidden = false;
    feeds[1].input.setAttribute('aria-invalid', 'true');
    feeds[1].input.focus();
    return;
  }

  saveFeeds(links);
});

document.querySelector('#close-setup').addEventListener('click', () => dialog.close());
clearFeeds.addEventListener('click', () => saveFeeds(feeds.map(() => null)));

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
