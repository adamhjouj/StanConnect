# Stan Connect demo viewer

Open [the viewer](https://stream.typefloat.com) on the presentation laptop. Start **Screen** sharing in the [VDO.Ninja mobile app](https://docs.vdo.ninja/steves-helper-apps/native-mobile-app#screen-sharing) on each phone and on Leon’s iPad. Keep each broadcast running while using Stan Connect on the phones and Telegram on the iPad.

Select **Set up feeds** on the laptop. Paste the iPhone 13 mini’s **Viewer Link** into Leon’s field, the iPhone 17’s into Parth’s, and the iPad’s into the iPad field. The viewer uses those fields to assign the streams. Choose **Full screen** for a projector or **Copy viewer link** to open the same feeds on another device. The copied link includes every stream, so send it to the intended viewers only. Links copied before the iPad was added still open their two phones, with the iPad waiting for setup. Viewers receive video with the audio muted.

Only one page at a time shows the feeds, because each page watching them is another stream that every phone and the iPad encodes and uploads, and that slows all of them. The first page opened keeps the feeds while it stays open, even if it reloads. Any other page shows **Showing on another screen**. Select **Show feeds here** on it to move the feeds there, which pauses the page that had them. Close VDO.Ninja links opened directly on other devices too, because those count as viewers as well.

The phone frames share a scale based on the body dimensions in Apple’s specifications. The iPad frame has the iPad Pro 13-inch’s proportions in portrait, drawn as tall as the iPhone 17 so the three stand together. [iPhone 13 mini](https://support.apple.com/en-us/111873) · [iPhone 17](https://www.apple.com/iphone-17/specs/) · [iPad Pro](https://www.apple.com/ipad-pro/specs/)

If the mobile app generates a different Viewer Link after restarting a broadcast, update it using **Edit feeds** and copy the new viewer link.

## Show Stanley during the demo

Stanley’s chat is the iPad’s feed. Open the Stanley conversation in Telegram on the iPad, in portrait, before starting its screen share. Lock the iPad’s rotation, because a landscape share would show small in the portrait frame. The projector shows the iPad well below its real size, so make Telegram’s text as large as it goes.

To show API calls as they happen, run `node web/demo-viewer/relay.mjs` from the repository root on a laptop signed into Wrangler. Open the printed viewer URL, or paste the printed API activity key into an existing viewer configuration. Keep the command running during the demo. The viewer counts successful `POST /v1/requests` calls. Once the relay sees a successful `POST /v1/montages`, a Studio row shows the latest montage. Activity clears two hours after the last call.

For the Studio row to follow the montage’s stage, set `MONTAGE_API_KEY` in the relay environment. If it’s saved in `.env.montage.local`, start with `node --env-file=.env.montage.local web/demo-viewer/relay.mjs`. Set `MONTAGE_API_URL` if the Studio Worker’s origin differs from `https://montage.typefloat.com`. Without the key the row stays at **Accepted**, meaning the API accepted the request.

The relay watches `stanley-api` through the `jaws-active` Wrangler profile and `studio-montage` through the `default` profile. Set `STANLEY_WORKERS` to a comma-separated list of Workers on the Stanley account, or `STUDIO_WORKER` for a different montage Worker. Set `STANLEY_WRANGLER_PROFILE`, `STANLEY_CLOUDFLARE_ACCOUNT_ID`, `STUDIO_WRANGLER_PROFILE` or `STUDIO_CLOUDFLARE_ACCOUNT_ID` when running with a different Cloudflare profile or account. Use the live app to trigger calls. Scripted test mode uses prepared data and leaves the API activity idle.

## Run the demo again

To go through onboarding again, click **Reset demo**, enter the passcode and press Enter. The passcode is the Worker secret `DEMO_RESET_KEY`. The viewer asks for it every time and never stores it. Afterwards, close Stan Connect on Leon’s phone and open it again. It reopens on **Connect your contacts**.

The reset is the same as `bun server/demo.ts reset --handle leonsilicon` and the app’s **Start over** (`sc_demo_reset`, plus onboarding back to contacts). It clears what Leon did:

- His Inspo Groups and Network
- His match and chat with Parth
- Their meetup plan, the photo, XP and notifications

It keeps what the next run needs:

- Both accounts and Parth’s @nicktarmo membership
- What Stanley found for each contact, with one contact researched live again
- Both Montage Pitches

The Worker reaches hosted Supabase with the secret `SUPABASE_SECRET_KEY`. The project and handle are in `wrangler.jsonc`.

## Development

From the repository root, run `npx wrangler dev --config web/demo-viewer/wrangler.jsonc`. Deploy with `npx wrangler deploy --config web/demo-viewer/wrangler.jsonc` using the Cloudflare account that manages `typefloat.com`.
