# Personal Stanley API

Call `https://stanleyapi.leonsilicon.com` from a trusted backend to ask Stanley a question and get the answer as text. The Cloudflare Worker calls the owner's verified Jaws Beeper device through a private binding. It prefers the pinned Telegram chat and falls back to the pinned WhatsApp chat when Telegram is unconfigured, the prompt exceeds Telegram's length limit, or the transport confirms that Telegram could not accept the message.

## Ask Stanley

Set `STANLEY_API_KEY` in the caller's environment or in the ignored `.env.stanley.local` file. Run these commands from the repository root.

When `APP_ENV=local`, the Stan Connect API also loads `.env.stanley.local` at startup. Values already set in the API environment take precedence.

```sh
bun run stanley:ask
bun run stanley:ask "Based on my latest videos at <profile URL>, find up to three creators based in the City of Toronto. Give me their profiles, a public source for each location and something we could talk about in person."
```

The default research prompt asks for up to three creators based in the City of Toronto. Each suggestion needs public evidence of their current city, a specific similarity to one of your videos and a technique you could ask them about in person. Include your handle or the video links so Stanley can identify your work.

The TypeScript client polls for the reply and returns its text. Persist and reuse a UUID for a logical request if the calling backend retries it.

```ts
import { askStanley } from './server/stanley/ask';

const answer = await askStanley('Which creators use a storytelling style like my latest videos?', {
  apiKey: process.env.STANLEY_API_KEY!,
  requestId,
});
```

## Harness

Stanley answers in free text and can miss the question, so [harness.ts](harness.ts) never trusts one answer. `pursue` sends a prompt, checks the answer, and sends what failed the check back in the next prompt, up to `MAX_ATTEMPTS` times. Two answers in a row with the same fault end it early, since a third ask gets the same answer. A rejected API key stops the job without using an attempt. The caller saves the attempt count between prompts, and request IDs come from the job and the attempt number, so a restarted API resumes the same attempt without prompting Stanley twice.

Contact research in [connections.ts](../connections.ts) runs on it. A contact passes with one real profile link and a city. A profile found without a city is kept if later answers are worse. When no attempt finds a profile, the contact is marked `failed` and the member gets a notification.

`bun run stanley:bench` sends the research prompts in [bench.ts](bench.ts) to the live Stanley for a set of contacts with known answers and prints how each prompt did. Add a challenger there before changing `researchPrompt`. Stanley takes one prompt at a time for everyone, so a full run holds up the app's prompts while it lasts.

The cases are address-book entries: full names, nicknames, misspellings, cards with one saved handle, and names nobody should be found for, such as "Mom", "Sarah Chen" in Toronto and a friend who shares a celebrity's name. On 5 December 2026 four prompts were run against the live Stanley, and the one now in `researchPrompt` gave the right outcome on all 23 cases.

Six address books of eight contacts then went through the whole loop. Of the 37 small creators (2,000 to 100,000 followers) known only by name and sometimes a city, taken from public creator lists, Stanley found 35 and reported 2 as not found. The same 2 were missed in three runs, and he turned their accounts down even when handed them: he accepts an account only when a public page ties the name to the handle. A handle saved on the contact card is what finds those people. He returned a stranger as someone's main profile in no run.

An independent audit of 33 of the results, done without the answer key, confirmed 30 main Instagram accounts as the right person from the person's own site or a third-party page. Two more came from the card itself, and one no longer existed: it came from a 2023 page. Cities were supported for 27 of the 30 it could check. One was out of date and two had no public support, so treat the city as approximate. Check a new case's answer against the creator's own pages before trusting it: five handles taken from memory or from an old list were wrong or out of date, and Stanley was right.

His extra links are less sure than his Instagram handles. Of the links the platforms could be asked about, 1 of 21 on YouTube and 2 of 10 on X did not exist, one X account existed and was not the contact's, and one contact's second Instagram link was a stranger's. So the answer is checked before it is saved:

- `checkResearch` keeps one account a platform.
- `confirmResearch` asks YouTube, TikTok, X and Bluesky whether each link exists and drops the ones that do not.
- An Instagram account that does not open goes back to Stanley, who can give the renamed handle or leave it out. This only counts while Instagram is opening accounts for the server at all.
- His X link is kept only when the same handle is theirs on another platform.

LinkedIn and Threads give a server no answer, so those links are kept as he gave them. The audit could open 2 of 19 LinkedIn links, both right, and found 3 more linked from the person's own site.

## HTTP interface

Every `/v1/` endpoint requires `Authorization: Bearer <STANLEY_API_KEY>`.

```sh
request_id=$(uuidgen | tr '[:upper:]' '[:lower:]')
curl -sS https://stanleyapi.leonsilicon.com/v1/requests \
  -H "Authorization: Bearer $STANLEY_API_KEY" \
  -H "Idempotency-Key: $request_id" \
  -H 'Content-Type: application/json' \
  --data '{"prompt":"Which creators use a storytelling style like my latest videos?"}'
curl -sS "https://stanleyapi.leonsilicon.com/v1/requests/$request_id" \
  -H "Authorization: Bearer $STANLEY_API_KEY"
```

- `GET /health` checks the Worker. `GET /v1/status` returns the first reachable channel in `network` after checking the pinned chat with Jaws.
- `POST /v1/requests` accepts a `prompt` of up to 6,000 characters and an `Idempotency-Key` UUID v4. Set `"allowFallback": false` to request Telegram only. A pending request returns HTTP 202 and includes `Location` and `Retry-After` headers.
- `GET /v1/requests/{id}` returns `{"id":"…","status":"completed","answer":"…","network":"telegram"}` when Stanley replies. A request becomes `failed` if neither channel can accept it and `timed_out` if no matched reply arrives within five minutes. Requests and answers expire after seven days.
- One prompt can be active at a time. Retry `stanley_busy` with the same idempotency key after the indicated delay. Reusing a key with different text returns `key_reused`.
- Stanley can reply with a unique reference on the final line or quote the outgoing message. The API strips the reference from the answer. If delivery is uncertain, the Worker keeps checking the original channel to avoid sending the prompt twice.

## Deploy

The Worker configuration lives in [worker/wrangler.jsonc](worker/wrangler.jsonc). It binds to the `JawsAccount` Durable Object in the existing `jaws` Worker. That deployment must export the `stanley` RPC and its verified Beeper device must have access to the DM. Beeper credentials stay in Jaws.

Set `STANLEY_API_KEY` for callers and pin the WhatsApp DM with the Worker secrets `STANLEY_CHAT_ID` and `STANLEY_PEER_ID`. To enable the preferred channel, connect Telegram to Beeper Cloud, open Stanley’s direct chat from Stanley’s Integrations page, and set `STANLEY_TELEGRAM_CHAT_ID` and `STANLEY_TELEGRAM_PEER_ID` to that chat’s exact Beeper room ID and Stanley participant ID. Deploy with Wrangler using the same Cloudflare account as Jaws.

```sh
wrangler types --config server/stanley/worker/wrangler.jsonc server/stanley/worker/worker-configuration.d.ts
wrangler deploy --config server/stanley/worker/wrangler.jsonc
```
