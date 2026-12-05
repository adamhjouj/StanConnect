// Server-side client. Pass the same requestId when retrying a logical prompt.
export async function askStanley(prompt: string, options: { apiKey: string; baseUrl?: string; requestId?: string }) {
  const base = options.baseUrl ?? 'https://stanleyapi.leonsilicon.com';
  const id = options.requestId ?? crypto.randomUUID();
  const headers = { Authorization: 'Bearer ' + options.apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': id };
  let submitted = false;
  const deadline = Date.now() + 6 * 60_000;
  while (Date.now() < deadline) {
    let response: Response;
    try {
      response = await fetch(base + '/v1/requests' + (submitted ? '/' + id : ''), {
        headers, method: submitted ? 'GET' : 'POST', redirect: 'error',
        body: submitted ? undefined : JSON.stringify({ prompt }), signal: AbortSignal.timeout(30_000),
      });
    } catch {
      await new Promise(resolve => setTimeout(resolve, 2000));
      continue;
    }
    const job = await response.json() as { error?: string; id?: string; status?: string; answer?: string };
    if (response.ok && job.id === id.toLowerCase()) {
      if (job.status === 'completed' && typeof job.answer === 'string') return job.answer;
      if (job.status !== 'pending') throw new Error('Stanley request ' + id + ' ended with ' + job.status);
      submitted = true;
    } else if (job.error !== 'stanley_busy' && job.error !== 'beeper_unavailable') {
      throw new Error('Stanley API returned ' + (job.error ?? response.status) + ' for request ' + id);
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Timed out waiting. Check /v1/requests/' + id + ' before starting another request.');
}

export const creatorResearch = 'Based on my latest public videos, recommend three creators I could learn from. ' +
  'For each, give their handle or profile link, cite a specific similarity to one of my videos, and suggest one technique I can try. ' +
  'If you need my handle or video links, ask for them.';

if (import.meta.main) {
  const apiKey = Bun.env.STANLEY_API_KEY;
  if (!apiKey) throw new Error('Set STANLEY_API_KEY.');
  const prompt = Bun.argv.slice(2).join(' ').trim() || creatorResearch;
  try {
    console.log(await askStanley(prompt, { apiKey, baseUrl: Bun.env.STANLEY_API_URL, requestId: Bun.env.STANLEY_REQUEST_ID }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Stanley request failed.');
    process.exitCode = 1;
  }
}
