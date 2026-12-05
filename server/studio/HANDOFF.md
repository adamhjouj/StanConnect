# Studio montage handoff

Paste 1–4 public Instagram links and get back a short vertical montage cut by Stanley Studio. The download, the edit, and the export run on Cloudflare. The caller’s machine never renders the video.

Live worker: `studio-montage` at `https://montage.leonsilicon.com`. Code: `server/studio/worker/`. This file is the state another agent needs. The HTTP shape is in `server/studio/worker/README.md`.

## Do this next

The last requested cut is a full-frame 2D title card on **every** clip: which video, the posted date, and a short title, plus music. No new captions on top of captions already burned into the footage, and no screenshots pasted over the frame.

Clip 1 does that. Clip 2 does not. Job `00198552-3810-4bb1-8493-cca0e88c4148` opens on a black card with a lime slash: “Clip 1”, “Parth Jairam”, “Video by parth_jairam.exe”, “Posted 2026-08-18”. That date is the reel’s real upload date. The rest of the 17.3 s cut is the footage with its original burned-in captions. A small orange “Y” appears when he says YC. The hackathon reel cuts in with no card of its own. Music was not listened to, so do not describe it.

Make `clipSheet` facts show up as a card at the start of each clip, then run a new job and look at frames from both clips before calling it done. The editor ignores a prose request until the brief starts with its own chip line: `Use 9:16 aspect ratio. Preferences: add a title card.`

## Proven file

`~/Downloads/parth-jairam-title-montage-2.mp4`

ffprobe: 17.333 s, 1080×1920, H.264, Opus, 30 fps, 11,504,497 bytes. Frames from that file are in `/tmp/stanconnect-montage/title2/`.

Source reels, name `Parth Jairam`:

- `https://www.instagram.com/reel/DcLA633pvGy/`
- `https://www.instagram.com/reel/DaxaUy-v9L4/`

Do not use `https://www.instagram.com/reel/DauOgCip0En/`. It has no media.

## Do not treat these as the montage

- `233227bd-8d92-45ac-8dec-71a10c814218` stored the 53.4 s source reel. The export hook captured the preview blob. The hook now ignores a blob whose size matches an uploaded clip.
- `ca8b4748-8785-413b-b241-1619475118ba` (`~/Downloads/parth-jairam-title-montage.mp4`, 15.5 s) still used burned-in captions and pasted screenshots. The stricter brief was not deployed for that job.
- `~/Downloads/parth-jairam-montage.mp4` is the earlier manual browser export, not this Worker.

Do not replay a failed or finished idempotency key. A workflow instance started before a deploy keeps the old step code. Use a new UUID after every workflow-code deploy.

## How a clip becomes an MP4

1. `ReelFetcher` (`server/studio/worker/instagram/server.py`) runs yt-dlp impersonating `chrome-146` and streams the MP4. A Worker fetch of Instagram returns HTML or 401. Browser Run is identified as a bot, so it must not download Instagram. The container sets `x-reel-date` (`YYYY-MM-DD` from `upload_date`) and `x-reel-title`. `INSTAGRAM_SESSIONID` is not set. Do not copy Leon’s Instagram cookies.
2. The Worker stores `jobs/<id>/source-N.mp4` in R2 bucket `studio-montages` and hashes it as `xxh3-128:<size>:<hex>`. Cap 80 MB. R2 rejects a hashing stream whose length it cannot see. `writeStream` stores byte parts.
3. Studio is `https://studio.getstanley.ai`. Secret `CLERK_CLIENT` is the Clerk `__client` cookie. Each call exchanges it for a short-lived session JWT. Do not print the cookie, the JWT, the API key, or a download token.
4. `POST /api/projects`, then for each clip: asset initiate, multipart parts, `POST .../producer-seal` (manifest sha256), `POST .../seal` (size and part count, no manifest), `POST .../complete`, finalize. Echo `sourceLifecycleRevision` from initiate. The claimant id is stable per media id. A 409 is not retryable.
5. The editor socket is `wss://studio.getstanley.ai/agents/agent-sdk-project-agent/<projectId>?at=<readToken>`. `readToken` comes from `GET /api/projects/<id>/access-token`. Do not send the Clerk JWT as `at`. The chat frame type is `cf_agent_use_chat_request`. Do not invent an RPC method.
6. Export is in the browser only. Browser Run opens the editor, waits until a `[role="status"]` aria-label starts with `Assistant is working`, clicks the header Export button, then `[data-testid="export-cta"]` (visible text “Export”, aria-label “Export video”). The page PUTs the blob to the Worker, which stores `jobs/<id>/montage.mp4`. `POST /api/render` does not return an MP4. A button labeled “Upgrade to export” means the free plan locked the project. Fail closed.

The brief is `montagePrompt` in `server/studio/worker/src/prompt.ts`, plus `clipSheet` appended after the download. A custom request prompt replaces the default and is not suffixed. The match-intro prompt in `server/studio/intro.ts` is a different local endpoint. Do not change it and do not point it at this Worker.

## Call the API

`MONTAGE_API_KEY` is in gitignored `.env.montage.local`. Poll with curl and a Mozilla user agent. Python urllib gets Cloudflare 1010.

`/tmp/stanconnect-montage/watch-job.py` posts the two reels above, polls, downloads to `/tmp/stanconnect-montage/cloud-montage.mp4`, and ffprobes it. It does not print the download URL. `videoUrl` in the JSON is a path. Prefix `https://montage.leonsilicon.com`. Do not cat `job.json` or `curl.err`.

## Deploy

Nothing in GitHub Actions deploys this Worker. From the repo root:

```sh
bun test server/studio/montage.test.ts
bunx tsc -p server/studio/worker/tsconfig.json --noEmit
bunx wrangler deploy --config server/studio/worker/wrangler.jsonc --containers-rollout=immediate
```

The root `tsconfig.json` excludes this Worker. Page functions passed to Puppeteer must stand alone. Puppeteer serializes only that function, so they cannot call helpers in the module.

Latest deployed version when this handoff was written: `299309e7-c953-413c-b8bc-8486fec95123`. Commit and push to `main` after a change is tested. Stage by path. Other agents edit the same tree. Do not commit `.env.montage.local`, `server/studio/worker/node_modules`, or `.wrangler`.

Required secrets, already set: `MONTAGE_API_KEY`, `CLERK_CLIENT`. Optional and unset: `INSTAGRAM_SESSIONID`, `STANLEY_STUDIO_TOKEN`. The Clerk cookie was taken from a disposable Studio account. Neko instance `stanley-editor` is stopped. Do not restart it unless `CLERK_CLIENT` is lost. Do not print a Neko viewer URL or a password.

## Checks

`bun test server/studio/montage.test.ts` was green (5 tests) after the title-card brief. `tsc --noEmit` for the Worker was green before the deploy of version `299309e7-c953-413c-b8bc-8486fec95123`.
