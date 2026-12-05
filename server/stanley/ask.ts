import { createHmac } from 'node:crypto';

export type StanleyConnection = { apiKey: string; baseUrl?: string };
/** One teammate's own Stanley worker on their Beeper, usable only by the Instagram handles that own it. */
export type StanleyChannel = StanleyConnection & { owners: string[] };
export type StanleyChannels = { telegram?: StanleyChannel; whatsapp?: StanleyChannel };

/** The member's chosen channel, or undefined unless their verified Instagram handle owns it. */
export function memberStanley(channels: StanleyChannels, choice: unknown, handle?: string | null): StanleyConnection | undefined {
  const channel = choice === 'telegram' || choice === 'whatsapp' ? channels[choice] : undefined;
  if (channel && handle && channel.owners.includes(handle.toLowerCase())) return { apiKey: channel.apiKey, baseUrl: channel.baseUrl };
}

/** Stanley requires UUID v4 and shares one request namespace across members, so scope IDs by purpose and actor. */
export function stanleyRequestId(apiKey: string, scope: string) {
  const bytes = createHmac('sha256', apiKey).update(scope).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function stanleyRequest(options: StanleyConnection, id: string, prompt?: string, timeout = 30_000) {
  const base = options.baseUrl ?? 'https://stanleyapi.leonsilicon.com';
  const headers = { Authorization: 'Bearer ' + options.apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': id };
  const response = await fetch(base.replace(/\/+$/, '') + '/v1/requests' + (prompt === undefined ? '/' + id : ''), {
    headers, method: prompt === undefined ? 'GET' : 'POST', redirect: 'error',
    body: prompt === undefined ? undefined : JSON.stringify({ prompt }), signal: AbortSignal.timeout(timeout),
  });
  const job = await response.json() as { error?: string; id?: string; status?: string; answer?: string };
  return { ok: response.ok, httpStatus: response.status, job };
}

// Server-side client. Pass the same requestId when retrying a logical prompt.
export async function askStanley(prompt: string, options: StanleyConnection & { requestId?: string }) {
  const id = options.requestId ?? crypto.randomUUID();
  let submitted = false;
  const deadline = Date.now() + 6 * 60_000;
  while (Date.now() < deadline) {
    let result: Awaited<ReturnType<typeof stanleyRequest>>;
    try {
      result = await stanleyRequest(options, id, submitted ? undefined : prompt);
    } catch {
      await new Promise(resolve => setTimeout(resolve, 2000));
      continue;
    }
    const { ok, httpStatus, job } = result;
    if (ok && job.id === id.toLowerCase()) {
      if (job.status === 'completed' && typeof job.answer === 'string') return job.answer;
      if (job.status !== 'pending') throw new Error('Stanley request ' + id + ' ended with ' + job.status);
      submitted = true;
    } else if (job.error !== 'stanley_busy' && job.error !== 'beeper_unavailable') {
      throw new Error('Stanley API returned ' + (job.error ?? httpStatus) + ' for request ' + id);
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Timed out waiting. Check /v1/requests/' + id + ' before starting another request.');
}

export const creatorResearch = [
  'Based on my latest public videos, recommend up to three creators I could learn from or meet in person.',
  'Include only creators currently based in the City of Toronto, Ontario, Canada.',
  'For each creator, link to public evidence that explicitly identifies their current base, such as their bio or website.',
  'Toronto followers, geotagged posts and event appearances alone are insufficient. Omit anyone whose base is unclear, even if that leaves no results.',
  'Give each creator’s public profile link, a specific similarity to one of my videos and one technique I could ask them about over coffee.',
  'If you need my handle or video links, ask for them.',
].join('\n');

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
