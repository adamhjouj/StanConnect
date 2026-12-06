# Studio montage handoff

Paste 1–4 public Instagram links and get back a short vertical montage cut by Stanley Studio. The download, the edit, and the export run on Cloudflare. The caller’s machine never renders the video.

Code: `server/studio/worker/`. The HTTP shape is in `server/studio/worker/README.md`. This file is the state another agent needs.

## Initial verified deployment

On December 5, 2026, `studio-montage` version `cbff01a0-9308-4ae2-ae75-fecf9bd6d863` was deployed to `https://montage.typefloat.com`. The health endpoint reported Studio and Browser Run configured. The old Worker at `https://montage.leonsilicon.com` still returned HTTP 200.

Porkbun delegates `typefloat.com` to `dax.ns.cloudflare.com` and `suzanne.ns.cloudflare.com`. The active Free zone preserves all 11 original records and the 600-second TTLs. Its CNAMEs are DNS only. The apex now uses a DNS-only CNAME to the same Vercel target as `www`, and the existing `www` redirect reaches the apex with HTTP 200. The registry and DNS over HTTPS returned the new nameservers. The Mac's port 53 lookup still returned cached Porkbun nameservers at verification time.

Job `ffa30a28-a382-4b53-930f-9a0cdead71fc` completed through `server/studio/worker/watch-job.sh`. The export at `/tmp/stanconnect-montage/cloud-montage.mp4` is 18.52 seconds, 1080 × 1920, and 30 fps. Frames sampled twice per second showed:

- An opening player card for Parth Jairam, `@parth_jairam.exe`, with 41K followers, 40 posts, and two scouting bullets.
- “My Introduction” before clip 1, with Aug 18, 2026, 111.1K likes, 941 comments, and one bullet.
- “How to Win Hackathons” before clip 2, with Jul 14, 2026, 22.7K likes, 11.7K comments, and one bullet.
- A closing card with Parth's name, handle, and 41K followers. Footage captions matched the original reels.

The first export, job `413dd089-f808-49c5-8c61-6c97e96ae807`, omitted the date and counts on clip 2. The verified version shortened the brief and placed both clips' stats before the bio and caption notes.

## Current deployment

On December 5, 2026 at 19:38 EST, `studio-montage` version `ec8fec3a-c366-4758-ae17-8bccce143b0d` was deployed to `https://montage.typefloat.com` from commit `10415a0`. The health endpoint reported Studio and Browser Run configured. All 44 server tests passed, and the Worker's TypeScript check was clean.

The Worker accepts prompts over 2,000 characters within its 32 KB request body limit. Job `05c98ef9-d16a-4167-9fdd-ae4e68e77cc5` returned HTTP 202 with a 2,500-character prompt (2,419 characters after trimming) and exported a 23.13-second edit. It used both reels and had an opening player card, a title card for each clip, and a closing card. It omitted both clips' dates and engagement counts, which the workflow had fetched. The opening card showed 10.6K followers and 45 posts, values visible in the first source reel. The profile fetch supplied neither count. Studio's own maximum prompt length remains untested.

`pitchPrompt` in `server/meet.ts` still uses the earlier input caps, which `server/meet.test.ts` covers.

## Export fixes

Before this deployment, five of twelve test renders failed at the export step, on both Workers and with different briefs.

What failed:

- `Stanley Studio did not start the montage (… 00:00 / 00:13 …)`, three times, each about 16 minutes after `exporting` began. The page sample shows an edited timeline, so the edit had happened. Sixteen minutes fits a first attempt that ran out its 12-minute wait and a second that opened on the finished edit, never saw the assistant working, and gave up after 3 minutes. The first attempt's own error was overwritten, so the 12-minute part is inferred.
- `Stanley Studio export could not be saved`, twice. The page's upload to `/v1/montages/<id>/export` was refused once and the whole export was abandoned. The status code was not recorded. The hook takes any video blob over 100 KB made after Export is clicked, so a blob that is not the final MP4 is one way to get a 422.
- One job reported `ready` with 53 seconds of the first reel and no edit. Not explained. The 20-second quiet window is one suspect.

What changed (`src/export.ts`, `src/workflow.ts`, `src/job.ts`):

- A second export attempt treats a quiet, ready editor as a finished edit (`watchEdit`, `resume`). `beginExport` reports `again` when an earlier attempt began.
- The quiet window before exporting is 45 seconds, up from 20.
- A refused upload is retried three times, then that blob is dropped and the wait continues for another. The final error carries the HTTP status.
- A failed job's error ends with `First attempt: …` when the two attempts failed differently.

Four live jobs ran in two pairs after the rollout. All four finished on their first export step attempt. Each produced a 1080 × 1920, 30 fps MP4 with footage from both source reels, an opening card, a card for each clip, and a closing card. The export step took between 7 minutes 21 seconds and 10 minutes 48 seconds. Workflow retries and recovery from a refused upload remain unverified in live renders.

| Job | Brief | Duration | Frame check |
| --- | --- | --- | --- |
| `80e47a5f-3ccb-468e-9d64-2ca31e75f155` | Default | 29.52 s | Both clip cards showed the correct date, likes, and comments. The profile fetch supplied no follower or post counts. |
| `05c98ef9-d16a-4167-9fdd-ae4e68e77cc5` | Long custom | 23.13 s | Both clip cards omitted available dates, likes, and comments. |
| `fd02bc0e-6b5b-4346-aabf-4262946f37d6` | Default | 26.02 s | The player card showed 41K followers and 40 posts. Both clip cards showed the correct date, likes, and comments. |
| `eba7b31a-14e1-4052-9b92-d8986077b8e8` | Default | 19.52 s | The player card showed 41K followers and 40 posts. Both clip cards showed the correct date, likes, and comments. |

For a failed live render, check the job's `error` and the Cloudflare Workflow's `export montage` attempts. The attempt errors can help distinguish the 12-minute edit wait expiring from the working indicator in `readEditor` staying active.

## Running the Worker on your own Cloudflare account

A creator can point their own Montage Pitches at their own copy of this Worker: Profile → Advanced → Montage service takes the Worker URL and its `MONTAGE_API_KEY`. The API checks `GET /health` on that URL before saving. The URL must be public HTTPS on the default port. The key is stored in `meet_settings.montage_key` and never returned to the app.

To stand one up:

1. `bun install --cwd server/studio/worker`, start Docker, `bunx wrangler login`.
2. In `wrangler.jsonc`, set `account_id` to your account and change the route `pattern` to a hostname on a zone that account owns. Do not commit that change; `montage.typefloat.com` is the shared Worker. The account needs Workers Paid for Containers, Workflows and Browser Run.
3. `bunx wrangler r2 bucket create studio-montages --config server/studio/worker/wrangler.jsonc`.
4. Set `MONTAGE_API_KEY` (any long random string) and `CLERK_CLIENT` (see Migration runbook step 5) with `wrangler secret put … < file`.
5. Change the export origin in `src/workflow.ts` to your hostname, then deploy (see Deploy below).
6. `curl -A Mozilla/5.0 https://<your host>/health` reports `"status":"ok"` and Studio configured. Paste the URL and key into Profile → Advanced.

## Migration runbook

The Worker uses `montage.typefloat.com` in the `wrangler.jsonc` route, `workflow.ts` export origin, README, `server/api.ts` default, and `.env.example`. Leave the old Worker running. Ask before deleting it.

Do every login on Leon’s MacBook, in its own browser and terminal. The new Cloudflare login email is in the request that sent you here. Do not write it into the repo.

1. `git pull origin main`. Start Docker. `bun install --cwd server/studio/worker`.
2. Cloudflare. Run `bunx wrangler logout`, then `bunx wrangler login --config server/studio/worker/wrangler.jsonc` as the new account. `bunx wrangler whoami` must show it. Add that account’s `"account_id"` to `wrangler.jsonc` so a deploy cannot land on the old account. The account needs Workers Paid for Containers, Workflows, and Browser Run. If it is on the free plan and a card is on file, subscribing for $5 a month is approved. If there is no card, ask. Enable R2.
3. Move typefloat.com DNS from Porkbun to Cloudflare.
   - Porkbun is the registrar. Before migration the domain used Porkbun nameservers. `www` was a CNAME to `cname.vercel-dns.com` (Vercel). There was no apex record or MX.
   - Copy every record from Porkbun’s DNS page into a new Free-plan zone on the new account. `www` must be DNS only (grey cloud). Do not add `montage`. The deploy creates it.
   - If DNSSEC is on at Porkbun, turn it off. Then set the two Cloudflare nameservers at Porkbun.
   - The custom domain attaches only after the zone is Active. Check with `dig +short NS typefloat.com @1.1.1.1`. Confirm `https://www.typefloat.com` still loads.
4. `bunx wrangler r2 bucket create studio-montages --config server/studio/worker/wrangler.jsonc`.
5. Secrets. Write each value to a file, pass it with `<`, then delete the file. Do not print any of them.
   - `MONTAGE_API_KEY`: reuse the key in Leon’s gitignored `.env.montage.local` so existing callers keep working. Set `MONTAGE_API_URL=https://montage.typefloat.com` in that file.
   - `CLERK_CLIENT` is the HttpOnly `__client` cookie for `clerk.autocut.getstanley.ai` from a Studio session. Cloudflare secrets cannot be read back, so the old value is gone. Sign in to `https://studio.getstanley.ai` with the same login email as Cloudflare. Studio offers email code or password, Google, or Apple. Take the cookie from the browser’s cookie store and leave that session signed in. Signing out revokes it.
   - Check it without printing it: `GET https://clerk.autocut.getstanley.ai/v1/client?__clerk_api_version=2026-05-12` with `Cookie: __client=…` and `Origin: https://studio.getstanley.ai` returns 200 with a non-null `response.last_active_session_id`.
   - If a new Studio project shows “Upgrade to export”, the account is export-locked. Stop and ask.
   - `bunx wrangler secret put MONTAGE_API_KEY --config server/studio/worker/wrangler.jsonc < file`. Same for `CLERK_CLIENT`.
6. Deploy (see Deploy below). `curl -A Mozilla/5.0 https://montage.typefloat.com/health` should report Studio signed in.
7. `server/studio/worker/watch-job.sh` posts the two reels below with a fresh UUID, polls, downloads to `/tmp/stanconnect-montage/cloud-montage.mp4`, and ffprobes it. Pull frames, for example `ffmpeg -i …/cloud-montage.mp4 -vf fps=2 /tmp/stanconnect-montage/athlete/%03d.png`, and look at them.
8. It is done only when the frames show:
   - a player card first: name, @handle, a follower tile, a post tile, and 2–3 bullets.
   - a stat card before each clip, clip 2 included: title, posted date, likes, comments, and 1–2 bullets.
   - an end card.
   - numbers that match the fact sheet: 41K followers, 40 posts, 111.1K likes and 941 comments on clip 1, 22.7K likes and 11.7K comments on clip 2. Nothing invented.
   - no new captions over the footage.

   If the stats are missing, the container’s profile fetch may be blocked from Cloudflare. Check the fact sheet in the Studio project chat at `editorUrl`. If a card is missing or wrong, tighten `montagePrompt`, deploy, and use a new UUID.
9. Update this file with the job id, the frame findings, and the deployed version. Commit and push to `main`, staging by path.

## The brief

`montagePrompt` in `server/studio/worker/src/prompt.ts` asks for a sports-broadcast highlight reel:

- an animated player card first
- a stat card before every clip
- highlight cutting with punch-ins and flash transitions
- an end card
- one dark sports-TV look across the cards
- hype music that drops under the voice
- under 30 seconds

Every number must come from the fact sheet or from speech. No captions over the footage, no screenshots. The brief must start with the chip line `Use 9:16 aspect ratio. Preferences: add a title card.` or the editor ignores the prose.

`clipSheet` appends a `FACT SHEET.`. It gives the creator’s name, handle, followers, posts, and bio, then one line per clip by file name (`<shortcode>.mp4`): date, views, likes, comments, and caption. A custom request prompt replaces the default and still gets the fact sheet.

The container (`instagram/server.py`) sends the facts as one URL-encoded JSON header, `x-reel-facts`. Reel likes, comments, and caption come from yt-dlp. Followers, posts, and bio come from the public profile page’s meta tags, fetched with curl_cffi as `chrome146`. That fetch is best effort, and a miss only drops those stats. Instagram does not show reel view counts while signed out, so views appear only if `INSTAGRAM_SESSIONID` is set. `factsHeader` in `resolve.ts` validates every field.

The previous brief got a card only on clip 1. See job `00198552-3810-4bb1-8493-cca0e88c4148` and `~/Downloads/parth-jairam-title-montage-2.mp4` on Leon’s MacBook.

Source reels, name `Parth Jairam`:

- `https://www.instagram.com/reel/DcLA633pvGy/`
- `https://www.instagram.com/reel/DaxaUy-v9L4/`

Do not use `https://www.instagram.com/reel/DauOgCip0En/`. It has no media.

Do not replay a failed or finished idempotency key. A workflow instance started before a deploy keeps the old step code. Use a new UUID after every workflow-code deploy.

## How a clip becomes an MP4

1. `ReelFetcher` (`server/studio/worker/instagram/server.py`) runs yt-dlp impersonating `chrome-146` and streams the MP4 with `x-reel-facts`. A Worker fetch of Instagram returns HTML or 401. Browser Run is identified as a bot, so it must not download Instagram. `INSTAGRAM_SESSIONID` is not set. Do not copy Leon’s Instagram cookies.
2. The Worker stores `jobs/<id>/source-N.mp4` in R2 bucket `studio-montages` and hashes it as `xxh3-128:<size>:<hex>`. Cap 80 MB.
3. Studio is `https://studio.getstanley.ai`. Each call exchanges `CLERK_CLIENT` for a short-lived session JWT. Do not print the cookie, the JWT, the API key, or a download token.
4. `POST /api/projects`, then for each clip: asset initiate, multipart parts, `POST .../producer-seal` (manifest sha256), `POST .../seal` (size and part count, no manifest), `POST .../complete`, finalize. Echo `sourceLifecycleRevision` from initiate. A 409 is not retryable.
5. The editor socket is `wss://studio.getstanley.ai/agents/agent-sdk-project-agent/<projectId>?at=<readToken>`. `readToken` comes from `GET /api/projects/<id>/access-token`. The chat frame type is `cf_agent_use_chat_request`.
6. Export runs in the browser only. Browser Run opens the editor and waits for the edit to settle. Then it clicks Export and `[data-testid="export-cta"]`. The page PUTs the blob to the Worker, which stores `jobs/<id>/montage.mp4`. “Upgrade to export” means the free plan locked the project. Fail closed. The hook ignores a blob whose size matches an uploaded clip.

The match-intro prompt in `server/studio/intro.ts` is a different local endpoint. Do not change it and do not point it at this Worker.

## Deploy

Nothing in GitHub Actions deploys this Worker. From the repo root:

```sh
bun test server/studio/montage.test.ts
bunx tsc -p server/studio/worker/tsconfig.json --noEmit
bunx wrangler deploy --config server/studio/worker/wrangler.jsonc --containers-rollout=immediate
```

Check `wrangler whoami` for the account in `wrangler.jsonc` and use `wrangler workflows instances list studio-montage` to check that no montage jobs are running or queued before deploying.

The root `tsconfig.json` excludes this Worker. Page functions passed to Puppeteer must stand alone, because Puppeteer serializes only that function. Poll the API with curl and a Mozilla user agent. Python urllib gets Cloudflare 1010.

Stage commits by path. Other agents edit the same tree. Do not commit `.env.montage.local`, `server/studio/worker/node_modules`, or `.wrangler`.

## Checks

At commit `0792c49`, `bun test server/studio/montage.test.ts` passed (5 tests) and the Worker’s `tsc --noEmit` was clean. The new `reel_facts` was run locally against both reels and returned the stats above. It has not yet run from a Cloudflare container.
