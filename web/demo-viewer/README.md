# Stan Connect demo viewer

Open [the viewer](https://stream.typefloat.com) on the presentation laptop. Start **Screen** sharing in the [VDO.Ninja mobile app](https://docs.vdo.ninja/steves-helper-apps/native-mobile-app#screen-sharing) on each phone. Keep each broadcast running while using Stan Connect.

Select **Set up feeds** on the laptop. Paste the iPhone 13 mini’s **Viewer Link** into Leon’s field and the iPhone 17’s into Parth’s. The viewer uses those fields to assign the streams. Choose **Full screen** for a projector or **Copy viewer link** to open the same pair of feeds on another device. The copied link includes both streams, so send it to the intended viewers only. Viewers receive video with the audio muted.

Only one page at a time shows the feeds, because each page watching them is another stream that every phone encodes and uploads, and that slows all of them. The first page opened keeps the feeds while it stays open, even if it reloads. Any other page shows **Showing on another screen**. Select **Show feeds here** on it to move the feeds there, which pauses the page that had them. Close VDO.Ninja links opened directly on other devices too, because those count as viewers as well.

The phone frames share a scale based on the body dimensions in Apple’s specifications. [iPhone 13 mini](https://support.apple.com/en-us/111873) · [iPhone 17](https://www.apple.com/iphone-17/specs/)

If the mobile app generates a different Viewer Link after restarting a broadcast, update it using **Edit feeds** and copy the new viewer link.

## Show Stanley during the demo

On the laptop, click **Connect Beeper**, sign in with your Beeper Matrix password, and select the Stanley conversation. Choose **Verify viewer** for Telegram or other encrypted chats. Accept the verification request in a signed-in Beeper app and compare the emoji on both screens. You can also verify with your Beeper recovery key. Keep that browser tab open for the demo. Messages sent during the session appear as chat bubbles. The presentation link carries only phone feeds and API activity.

To show API calls as they happen, run `node web/demo-viewer/relay.mjs` from the repository root on a laptop signed into Wrangler. Open the printed viewer URL, or paste the printed API activity key into an existing viewer configuration. Keep the command running during the demo. The viewer counts successful `POST /v1/requests` calls. Activity clears two hours after the last call.

The relay watches `stanley-api` through the `jaws-active` Wrangler profile. Set `STANLEY_WORKERS` to a comma-separated list of Workers on the Stanley account. Set `STANLEY_WRANGLER_PROFILE` or `STANLEY_CLOUDFLARE_ACCOUNT_ID` when running with a different Cloudflare profile or account. Use the live app to trigger calls. Scripted test mode uses prepared data and leaves the API activity idle.

## Run the demo again

To go through onboarding again, click **Reset demo**, enter the passcode and press Enter. The passcode is the Worker secret `DEMO_RESET_KEY`. The viewer asks for it every time and never stores it. Afterwards, close Stan Connect on Leon’s phone and open it again. It reopens on **Connect your contacts**.

The reset is the same as `bun server/demo.ts reset --handle leonsilicon` and the app’s **Start over** (`sc_demo_reset`, plus onboarding back to contacts). It clears what Leon did:

- His Inspo Groups and Network
- His match and chat with Parth
- Their meetup plan, the photo and XP
- His notifications, and every notification on Parth’s phone (everyone else in the circle), so both bells start empty

It keeps what the next run needs:

- Both accounts and Parth’s @nicktarmo membership
- What Stanley found for each contact, with one contact researched live again
- Both Montage Pitches

The Worker reaches hosted Supabase with the secret `SUPABASE_SECRET_KEY`. The project and handle are in `wrangler.jsonc`.

## Development

From the repository root, run `npx wrangler dev --config web/demo-viewer/wrangler.jsonc`. Deploy with `npx wrangler deploy --config web/demo-viewer/wrangler.jsonc` using the Cloudflare account that manages `typefloat.com`.
