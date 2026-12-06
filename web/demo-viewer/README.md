# Stan Connect demo viewer

Open [the viewer](https://stream.typefloat.com) on the presentation laptop. Start **Screen** sharing in the [VDO.Ninja mobile app](https://docs.vdo.ninja/steves-helper-apps/native-mobile-app#screen-sharing) on each phone. Keep each broadcast running while using Stan Connect.

Select **Set up feeds** on the laptop and paste each phone’s **Viewer Link**. Choose **Full screen** for a projector or **Copy viewer link** to open the same pair of feeds on another device. The copied link includes both streams, so send it to the intended viewers only. Viewers receive video with the audio muted.

If the mobile app generates a different Viewer Link after restarting a broadcast, update it using **Edit feeds** and copy the new viewer link.

## Development

From the repository root, run `npx wrangler dev --config web/demo-viewer/wrangler.jsonc`. Deploy with `npx wrangler deploy --config web/demo-viewer/wrangler.jsonc` using the Cloudflare account that manages `typefloat.com`.
