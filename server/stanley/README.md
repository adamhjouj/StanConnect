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

The cases are address-book entries: full names, nicknames, misspellings, cards with one saved handle, a card whose saved handle is out of date, and names nobody should be found for, such as "Mom", "Sarah Chen" in Toronto and a friend who shares a celebrity's name. On 5 December 2026 four prompts were run against the live Stanley. The one now in `researchPrompt` gives the right outcome on all 26 cases.

### What the live runs showed

Whole address books of eight contacts went through the loop, 37 of the contacts being small creators (2,000 to 100,000 followers) known only by name and sometimes a city. An independent audit checked 33 of the results without the answer key. Three independent testers each chose their own contacts, in many scripts and countries, and judged the results themselves: 24 before the rules below were complete, which found two of the failures those rules close, then 40 and 40 on the rules as they are now.

- **The account he names belongs to the public person of that name.** No run returned a different person's Instagram account: 30 of 30 found small creators, and 17 of 17, 23 of 23 and 24 of 24 for the testers. About 110 found accounts without a wrong one puts the true rate under roughly 3 in 100. It does not show it is zero.
- **A card with only a name is matched to the public person of that name, whoever the contact is.** One tester sent 9 obscure public people's names as if they were private friends: 6 were matched. An invented "Sophie Bancroft" came back as a real musician, and "Niall Horan" as the singer. Nothing can separate these from finding "Mark Bone" by name, which is what the research is for. Every such match is saved with `byName`, the feed tells the member "Found by name alone, so check it’s them", and they can unlink it from the map.
- **Entries that identify nobody are refused.** Of 62 run on the final rules (invented people in real cities in six regions, everyday names with a city, first names, family labels), 61 came back not found. The other was the Sophie Bancroft above.
- **He finds about five in six people who can be found.** 30 of 36 small creators, and 23 of 24 and 11 of 13 for the testers. The rest are reported as not found and the member is told. They are mostly everyday names with nothing but a city to go on, and people no public page ties to their handle.
- **Two of the team, saved by name alone, were both found.** They are the only people tested who are not public creators, and their handles were already in this repo. Nobody's own address book has been run yet.
- **Every other link he saves exists.** The testers checked 46 and 23 saved links against their platforms and found none missing and none belonging to a stranger.
- **The city is the weakest detail.** When the card gives a city he repeats it. Of the cities he worked out himself, a public page supported about two in three, and about one in six was out of date or had no support. Treat it as a rough pin.
- **Five handles in the answer key turned out wrong or out of date, and Stanley was right.** Check a new case's answer against the creator's own pages before trusting it.

### What is checked before a result is saved

Each of these exists because a live run got it wrong.

- A contact saved under one name, or with the surname cut to an initial, is not researched without a saved link (`tooShort`). A note after the name, like "(school run)", does not count as a surname, and nor does a title before it: "Uncle Roger" came back as a comedian who goes by that name. Given "Segen" and a city, Stanley answered with the creator of that name he had been asked about earlier, six times out of six, and every member's requests share his one chat.
- An everyday name and a matching city are not enough. An invented "Tom Holland" in Hull came back as a real man of that name. The prompt now says so, which costs the creators with everyday names above.
- `checkResearch` keeps one account a platform, and none of his LinkedIn links: LinkedIn turns every server away, so a page there can never be checked.
- `confirmResearch` asks YouTube, TikTok, X and Bluesky whether each link exists and drops the ones that do not. About 1 in 10 of his YouTube and X links did not. A Threads link stays only when Threads confirms the account, since it never says one is missing.
- An Instagram account that does not open goes back to Stanley, who gives the renamed handle or leaves it out. This counts only while Instagram is serving the server at all.
- A handle saved on the card stays unless Stanley reports it outdated and names the account they use now, or its platform says the account is gone. A renamed creator's old handle had been kept, pointing at an empty account. A match left resting on the name once a dead handle is dropped is marked `byName` like any other.

So every link saved from Stanley has been checked against its platform, with one exception: when Instagram is turning the server away, his Instagram handle is saved unchecked. A link saved on the contact card is the member's own and is kept unless its platform says the account is gone.

`bun run stanley:accept cards.json` runs an address book through this whole loop against the live Stanley, with the table kept in memory, and marks each contact right, missed or wrong. [acceptance.ts](acceptance.ts) describes the cards file.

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
