const escape = (text: string) => text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

const style = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px;
    padding: 24px; background: #6355ff; color: #fff; font: 17px/1.4 -apple-system, system-ui, sans-serif; text-align: center; }
  h1 { margin: 0; font-size: 34px; line-height: 1.1; font-weight: 800; letter-spacing: -1px; }
  p { margin: 0; max-width: 320px; opacity: 0.86; }
  img { display: none; width: min(100%, 340px); aspect-ratio: 3 / 4; object-fit: cover; border-radius: 28px; border: 4px solid #fff;
    box-shadow: 0 18px 40px rgba(19, 31, 96, 0.35); transform: rotate(-2deg); }
  input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  label, button { display: block; width: min(100%, 340px); min-height: 56px; padding: 16px 24px; border: 0; border-radius: 999px;
    font: inherit; font-weight: 800; color: #131f60; background: #30ffb4; cursor: pointer; }
  button { display: none; }
  .quiet { background: rgba(255, 255, 255, 0.16); color: #fff; }
  [aria-busy="true"] { opacity: 0.6; pointer-events: none; }
`;

// Shrinks the photo on the phone, so what is sent is a few hundred kilobytes whatever the camera took.
const script = `
  const pick = document.getElementById('pick'), again = document.getElementById('again'), post = document.getElementById('post');
  const file = document.getElementById('file'), shot = document.getElementById('shot'), note = document.getElementById('note');
  let blob;
  async function shrink(source) {
    const image = await createImageBitmap(source, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.55, 0.4]) {
      const made = await new Promise(done => canvas.toBlob(done, 'image/jpeg', quality));
      if (made && made.size <= 500000) return made;
    }
    throw new Error('too large');
  }
  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    try {
      blob = await shrink(file.files[0]);
      shot.src = URL.createObjectURL(blob);
      shot.style.display = post.style.display = again.style.display = 'block';
      pick.style.display = 'none';
      note.textContent = 'Looking good. Post it to your Inspo Group?';
    } catch { note.textContent = 'That photo couldn’t be read. Try another.'; }
  });
  post.addEventListener('click', async () => {
    post.setAttribute('aria-busy', 'true');
    post.textContent = 'Posting…';
    try {
      const sent = await fetch(location.href, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
      if (!sent.ok) throw new Error((await sent.json()).error);
      document.querySelector('h1').textContent = 'Posted!';
      note.textContent = 'Your meetup is in your Inspo Group. Head back to Stan Connect.';
      post.style.display = again.style.display = 'none';
      location.href = 'stanconnect://meet?selfie=done';
    } catch (error) {
      post.removeAttribute('aria-busy');
      post.textContent = 'Post it';
      note.textContent = error.message === 'expired' || error.message === 'not_planned'
        ? 'This page has expired. Go back to Stan Connect and open it again.' : 'That didn’t post. Try again.';
    }
  });
`;

/** The page a meetup photo is taken on, or the page that says the link has run out. `name` is who is taking it. */
export function selfiePage(name: string | null) {
  const body = name === null
    ? '<h1>This link has expired</h1><p>Go back to Stan Connect and tap “We met up” again.</p>'
    : `<h1>You met up!</h1><p id="note">Nice one, ${escape(name)}. Take a photo together and it goes in your Inspo Group.</p>
      <img id="shot" alt="Your meetup photo">
      <input id="file" type="file" accept="image/*" capture="user">
      <label id="pick" for="file">Take the photo</label>
      <button id="post" type="button">Post it</button>
      <label id="again" for="file" class="quiet" style="display:none">Retake</label>
      <script>${script}</script>`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Your meetup photo</title>
    <style>${style}</style></head><body>${body}</body></html>`, {
    status: name === null ? 410 : 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; img-src blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'" },
  });
}
