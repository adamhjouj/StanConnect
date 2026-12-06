# Stan Connect demo viewer

Open [the viewer](https://stream.typefloat.com) on the presentation laptop. Start **Screen** sharing in the [VDO.Ninja mobile app](https://docs.vdo.ninja/steves-helper-apps/native-mobile-app#screen-sharing) on each phone. Keep each broadcast running while using Stan Connect.

Select **Set up feeds** on the laptop. Paste the iPhone 13 mini’s **Viewer Link** into Leon’s field and the iPhone 17’s into Parth’s. The viewer uses those fields to assign the streams. Choose **Full screen** for a projector or **Copy viewer link** to open the same pair of feeds on another device. The copied link includes both streams, so send it to the intended viewers only. Viewers receive video with the audio muted.

The phone frames share a scale based on the body dimensions in Apple’s specifications. [iPhone 13 mini](https://support.apple.com/en-us/111873) · [iPhone 17](https://www.apple.com/iphone-17/specs/)

If the mobile app generates a different Viewer Link after restarting a broadcast, update it using **Edit feeds** and copy the new viewer link.

## Show Stanley during the demo

On the laptop, click **Connect Beeper**, sign in with a Beeper Matrix password, and select the Stanley conversation. The connection stays in that browser tab. The Matrix SDK retrieves the selected Stanley chat directly from Beeper, and the presentation link carries only phone feeds and API activity. **Chat settings** accepts the Beeper recovery key when encrypted replies need unlocking.

To show API calls as they happen, run `node web/demo-viewer/relay.mjs` from the repository root on a laptop signed into Wrangler. Open the printed viewer URL, or paste the printed API activity key into an existing viewer configuration. Keep the command running during the demo. The relay watches successful `POST /v1/requests` and `POST /v1/montages` calls. The viewer shows Stanley AI call counts and the latest Studio job stage in a badge. Activity clears two hours after the last call.

For the Studio badge to follow job stages, set `MONTAGE_API_KEY` in the relay environment. If it’s saved in `.env.montage.local`, start with `node --env-file=.env.montage.local web/demo-viewer/relay.mjs`. Set `MONTAGE_API_URL` to the watched Studio Worker’s origin if it differs from `https://montage.typefloat.com`. The relay reads the latest job every five seconds and shares its stage through the activity link. **Accepted** means the relay saw the API accept the request and is waiting for a stage.

The relay watches `stanley-api` through the `jaws-active` Wrangler profile and `studio-montage` through the `default` profile. Set `STANLEY_WORKERS` to a comma-separated list of Workers on the Stanley account, or override `STUDIO_WORKER` for a different montage Worker. Set `STANLEY_WRANGLER_PROFILE`, `STANLEY_CLOUDFLARE_ACCOUNT_ID`, `STUDIO_WRANGLER_PROFILE`, or `STUDIO_CLOUDFLARE_ACCOUNT_ID` when running with different Cloudflare accounts or profiles. Scripted test mode uses prepared data, so it leaves the API cards idle. Use the live app to trigger the calls.

## Development

From the repository root, run `npx wrangler dev --config web/demo-viewer/wrangler.jsonc`. Deploy with `npx wrangler deploy --config web/demo-viewer/wrangler.jsonc` using the Cloudflare account that manages `typefloat.com`.
