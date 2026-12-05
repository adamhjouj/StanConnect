export function pastePage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Studio montage</title>
  <style>
    :root { color-scheme: dark; font-family: ui-sans-serif, system-ui, sans-serif; background: #101114; color: #f4f5f6; }
    body { margin: 0 auto; max-width: 42rem; padding: 2.5rem 1.25rem 4rem; }
    h1 { font-size: 1.6rem; font-weight: 640; margin: 0 0 .4rem; }
    p { color: #b7bdc7; line-height: 1.45; }
    label { display: block; margin: 1.1rem 0 .35rem; font-size: .92rem; }
    textarea, input { width: 100%; box-sizing: border-box; border: 1px solid #2c313a; background: #181b21; color: inherit; border-radius: 10px; padding: .75rem .8rem; font: inherit; }
    textarea { min-height: 8.5rem; resize: vertical; }
    button { margin-top: 1.2rem; background: #f4f5f6; color: #111; border: 0; border-radius: 999px; padding: .7rem 1.1rem; font: inherit; font-weight: 640; }
    button:disabled { opacity: .55; }
    #status { margin-top: 1.4rem; white-space: pre-wrap; }
    a { color: #9ec1ff; }
  </style>
</head>
<body>
  <h1>Studio montage</h1>
  <p>Paste up to four public Instagram reel or post links. This runs on Cloudflare: it downloads the clips, asks Stanley Studio to cut a short vertical montage, and gives you the MP4.</p>
  <form id="form">
    <label for="key">API key</label>
    <input id="key" type="password" autocomplete="off" required>
    <label for="links">Instagram links</label>
    <textarea id="links" required placeholder="https://www.instagram.com/reel/…"></textarea>
    <label for="name">Name, optional</label>
    <input id="name" maxlength="80">
    <label for="prompt">Prompt, optional</label>
    <textarea id="prompt" maxlength="2000"></textarea>
    <button id="submit" type="submit">Make the montage</button>
  </form>
  <div id="status"></div>
  <script>
    const status = document.querySelector('#status');
    const keyInput = document.querySelector('#key');
    const savedKey = sessionStorage.getItem('montage-api-key') || '';
    if (savedKey) keyInput.value = savedKey;
    const savedJob = sessionStorage.getItem('montage-job') || '';
    async function poll(id) {
      const response = await fetch('/v1/montages/' + id, { headers: { Authorization: 'Bearer ' + keyInput.value } });
      const body = await response.json();
      if (!response.ok) { status.textContent = body.error || 'The montage could not be read.'; return; }
      const lines = [body.status];
      if (body.editorUrl) lines.push(body.editorUrl);
      if (body.error) lines.push(body.error);
      status.textContent = lines.join('\\n');
      if (body.videoUrl) {
        const link = document.createElement('a');
        link.href = body.videoUrl;
        link.textContent = 'Download MP4';
        status.append(document.createElement('br'), link);
        return;
      }
      if (body.status !== 'failed') setTimeout(() => poll(id), 5000);
    }
    if (savedJob && savedKey) poll(savedJob);
    document.querySelector('#form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = document.querySelector('#submit');
      button.disabled = true;
      sessionStorage.setItem('montage-api-key', keyInput.value);
      const links = document.querySelector('#links').value.split(/\\s+/).map((link) => link.trim()).filter(Boolean);
      const payload = { links };
      const name = document.querySelector('#name').value.trim();
      const prompt = document.querySelector('#prompt').value.trim();
      if (name) payload.name = name;
      if (prompt) payload.prompt = prompt;
      status.textContent = 'Starting…';
      try {
        const response = await fetch('/v1/montages', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + keyInput.value,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify(payload),
        });
        const body = await response.json();
        if (!response.ok) { status.textContent = body.message || body.error || 'The montage was rejected.'; return; }
        sessionStorage.setItem('montage-job', body.id);
        await poll(body.id);
      } finally {
        button.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}
