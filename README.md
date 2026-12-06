# Stan Connect

Stan Connect brings Toronto creators together around the people who inspire their work. After connecting an Instagram Creator or Business account, creators can explore a map of public accounts Stanley finds through similar content. They can continue to their creator profile while the map loads. After completing their profile, they pick up to 12 creators who inspire their videos. They can type or search for Instagram handles, or choose from Stanley’s suggestions, and Stanley finds more as they scroll. Stanley uses those handles and the creator’s niche and format tags to place them in a group. Each new member starts with two personal invitations that let eligible recipients join their group.

Each creator a member picks or follows becomes one of their Inspo Groups. A new group shows as populating while Stanley pulls the creator’s latest videos and describes each one. Each group is a read-only feed of that creator's new videos, labelled with the kind of video they're known for. Home merges every Inspo Group into one feed. Each entry uses the caption as its title and adds a description by Stanley. Members can play the video inline. The Inspo tab lists each group separately.

Members can also opt into a weekly introduction through a shared contact, a recorded invitation path, or compatible interests and availability. Both people choose whether to connect and confirm the same café and time.

This is the HackAI Toronto project. Start with the [setup, test and operator guide](web/README.md). The [product handoff](implementation.md) describes the matching, consent and meeting rules. The client runs on iOS, Android and web with Expo, backed by a Bun API and Supabase.

The earlier device-local prototype and its SQLite API are documented in Git history (`git show b6a196b:README.md`). Its server entry point is available as `bun run server:prototype`.

## Develop on your phone

Run `bun install --frozen-lockfile` from the repo root. Connect your iPhone to your Mac and run `vpx _ios` to build and install the StanConnect development app. If several iOS devices are connected, use `vpx _ios --device <name-or-UDID>`.

The phone command keeps a separate Xcode DerivedData cache for each checkout, so it can build alongside a simulator build. If you run `vpx _ios` twice in the same checkout, the second run waits for the first to finish.

Run `vpx _dev` from an interactive terminal to start Metro and the local Bun API in mprocs. Press **Ctrl+C** to stop both. Run `vpx _dev --force` to replace a running StanConnect session, and add `--clear` when you want to clear Metro's cache.

Scan the Metro QR code with your phone on the same Wi-Fi. Once the StanConnect development build is installed, JavaScript and TypeScript edits appear through Fast Refresh. Use `vpx _dev --metro-only` when developing against a hosted API. See the [phone setup](web/README.md#develop-on-a-phone) for the one-time install and backend URLs.

For the web app in iPhone Safari, run `vpx _iweb` and scan its QR code with Tailscale connected. [Expo Web setup](web/README.md#open-expo-web-on-iphone)

Development builds start with real sign-in. On Welcome, hold **Sign in with email** for three seconds to enter the demo with sample data. A normal tap opens email sign-in. Signing out of the demo returns to real sign-in.

## iOS TestFlight

Push the commit you want to distribute to `staging`. The [Stan Connect TestFlight workflow](.github/workflows/testflight.yml) archives that revision, uploads an internal-only build, and waits for App Store Connect to process it. Enable automatic distribution in the StanConnect internal TestFlight group and add the Apple Account used on the test iPhone.

The existing TestFlight app record and App Store Connect provisioning profile use `com.leonsilicon.stanconnect`. The archive script selects this bundle ID through `STANCONNECT_APP_VARIANT=staging` and enables remote notifications when the profile includes the production APNs entitlement. Configure these GitHub Actions secrets for the signing team's credentials.

| Secret | Value |
| --- | --- |
| `STANCONNECT_IOS_CERTIFICATE_BASE64` | Base64-encoded Apple Distribution `.p12` matching the app's provisioning profile |
| `STANCONNECT_IOS_CERTIFICATE_PASSWORD` | Password used to export the `.p12` |
| `STANCONNECT_IOS_PROFILE_BASE64` | Base64-encoded App Store Connect provisioning profile for the app |
| `STANCONNECT_ASC_KEY_ID` | App Store Connect upload key ID |
| `STANCONNECT_ASC_ISSUER_ID` | Issuer ID for the upload key's team |
| `STANCONNECT_ASC_PRIVATE_KEY` | Contents of the App Store Connect `.p8` upload key |

For Instagram sign-in and membership testing, set the GitHub Actions variables `EXPO_PUBLIC_STANCONNECT_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the hosted test backend. Test mode never opens automatically, including when the backend is missing or a build flag is set. Hold **Sign in with email** on the landing page for two seconds to enter test mode with made-up data; a normal tap opens email sign-in. Signing out or restarting the app leaves test mode. The upload workflow uses the GitHub run number and attempt as the iOS build number.

### Hosted web app

The web build is live at [stan.typefloat.com](https://stan.typefloat.com). It talks to the Bun API at `stan-api.typefloat.com`, which runs in a Cloudflare Container ([server/hosted](server/hosted)), and to the hosted Supabase project. Both deploy with `npx wrangler deploy --config <file>` from the repository root, using the Cloudflare account that manages `typefloat.com`: `server/hosted/wrangler.jsonc` for the API (Docker must be running) and `web/app/wrangler.jsonc` for the web build. The API's settings are the server variables in `.env.example`, stored as Worker secrets. Its Instagram and Google callbacks are `https://stan-api.typefloat.com/api/instagram/callback` and `https://stan-api.typefloat.com/api/meet/calendar/callback`, and each must be registered with Meta and Google.

### Demo script

Test mode simulates Leon and Parth on one phone, without a backend ([src/demoFlow.ts](src/demoFlow.ts)). Holding **Sign in with email** for two seconds activates it and signs in whoever is next. Notifications show as an in-app banner. `EXPO_PUBLIC_DEMO=1` enables saving the browser demo script's progress across page loads; it does not activate test mode.

[.maestro/demo.yaml](.maestro/demo.yaml) drives the whole two-minute demo with [Maestro](https://maestro.mobile.dev), in Safari on an iOS Simulator against the web build:

1. `EXPO_NO_DOTENV=1 EXPO_PUBLIC_DEMO=1 bunx expo export --platform web --output-dir dist`
2. `bun scripts/serve-demo.ts` serves it on port 8090.
3. Boot a simulator, then `maestro test .maestro/demo.yaml`, or `maestro record .maestro/demo.yaml` for a video.

The pages `/demo/leon` and `/demo/parth` hand the phone to the other one, and `/demo/reset` starts over. After each page load, hold **Sign in with email** for two seconds to explicitly resume test mode. In the browser the script's data is kept in localStorage. Native test mode supports the links `stanconnect://demo/leon`, `/parth` and `/reset` after activation, but no Maestro flow drives it yet.

The two Montage Pitches are videos the build streams. Set `EXPO_PUBLIC_DEMO_MONTAGE_LEON` and `EXPO_PUBLIC_DEMO_MONTAGE_PARTH` to public `.mp4` URLs when exporting (Parth's is the anime cut). Without them the pitches show their collab ideas and no video, and the flow skips playing them.

### Database migrations

Every push to `main` that touches `web/supabase/migrations` runs the **Stan Connect migrations** workflow, which applies the pending migrations to the hosted database with `supabase db push`. Set the GitHub Actions secret `STANCONNECT_SUPABASE_DB_URL` to the project's Postgres connection string (Supabase dashboard, **Connect**, session pooler URI, with the database password filled in). If earlier migrations were pasted into the SQL editor by hand, mark them as applied once with `supabase --workdir web migration repair --status applied <version>...`, or the first run stops on a table that already exists.

The [Stanley API](server/stanley/README.md) connects the onboarding backend to Stanley through Telegram via Beeper, with WhatsApp as a fallback.
