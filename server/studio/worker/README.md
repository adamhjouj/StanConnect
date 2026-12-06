# Studio montage

Paste public Instagram reel or post links and get back a short vertical montage cut by Stanley Studio. The Worker, the downloader, and the export all run on Cloudflare. Nothing in this path renders video on the machine that called it.

`GET /` is a small paste page. The API key stays in the browser's session storage.

## HTTP

Every `/v1/` route except the finished-video download and the Studio export upload requires `Authorization: Bearer <MONTAGE_API_KEY>`.

```sh
request_id=$(uuidgen | tr '[:upper:]' '[:lower:]')
curl -sS https://montage.typefloat.com/v1/montages \
  -H "Authorization: Bearer $MONTAGE_API_KEY" \
  -H "Idempotency-Key: $request_id" \
  -H 'Content-Type: application/json' \
  --data '{"links":["https://www.instagram.com/reel/DcLA633pvGy/"],"name":"Parth Jairam"}'
curl -sS "https://montage.typefloat.com/v1/montages/$request_id" \
  -H "Authorization: Bearer $MONTAGE_API_KEY"
```

- Send one to four `instagram.com` reel, post, or IGTV links. Share links are rejected. An optional `name` (80 characters) and `prompt` override the default montage brief. The whole request body is capped at 32 KB.
- `POST /v1/montages` returns 202 with `Location` and `Retry-After` while the job is `queued`, `resolving`, `editing`, or `exporting`. The same idempotency key and the same links replay the job. The same key with different links returns `idempotency_conflict`.
- A ready job includes `videoUrl`. `GET` that path, or `GET /v1/montages/{id}/video` with the bearer token, streams the MP4. The editor link is `editorUrl` on `studio.getstanley.ai` while Studio is working.
- One failed link fails the job and names that link. Clips are not dropped. Each clip must be 80 MB or smaller.
- `GET /health` reports whether Studio is signed in and whether an Instagram session is configured. It does not return secret values. Without a Studio session, `POST` returns `setup_required` and does not start a job.

## How a job runs

1. A container running yt-dlp, with browser impersonation, downloads each reel. If `INSTAGRAM_SESSIONID` is set, the Worker tries Instagram's media API first.
2. Clip bytes are streamed into the `studio-montages` R2 bucket and uploaded to a new Stanley Studio project with the same asset protocol the editor uses.
3. The Worker sends the montage prompt over Studio's agent socket.
4. Browser Run opens the signed-in editor, waits until the edit settles, chooses 1080p High, and uploads the MP4 the page encodes back to this Worker.
5. The container's ffmpeg makes `jobs/{id}/montage-ios.mp4`: the same video stream with AAC audio in place of Studio's Opus, and the index first. iOS plays only that copy, so `GET …/video` serves it whenever it exists and answers range requests.

The MP4 exists only after that in-browser export. Until then the status stays below `ready` and `videoUrl` is null.

## Deploy

This Worker is not deployed by the TestFlight workflow. Deploy it with Wrangler from this directory, on the Cloudflare account that hosts the `typefloat.com` zone.

```sh
bun install --cwd server/studio/worker
bunx wrangler types --config server/studio/worker/wrangler.jsonc server/studio/worker/worker-configuration.d.ts
bunx wrangler r2 bucket create studio-montages
bunx wrangler secret put MONTAGE_API_KEY --config server/studio/worker/wrangler.jsonc < montage-api-key
bunx wrangler secret put CLERK_CLIENT --config server/studio/worker/wrangler.jsonc < clerk-client
bunx wrangler deploy --config server/studio/worker/wrangler.jsonc
```

Required secrets: `MONTAGE_API_KEY` and `CLERK_CLIENT` (the Clerk `__client` cookie). `STANLEY_STUDIO_TOKEN` can stand in for the Clerk cookie. `INSTAGRAM_SESSIONID` is optional and only needed when anonymous downloads start failing. Each file passed to `wrangler secret put` is the raw secret: no `NAME=` prefix and no trailing newline. Do not commit those files.

The public host is `montage.typefloat.com`.
