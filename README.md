# Stan Connect

An Expo app for a private Toronto creator circle. Creators get started by choosing **Continue with Instagram** and authorizing their Creator or Business account with Meta. A new member verifies their email so personal invitations reach the intended recipient. Each week, creators can opt in to meet someone through a shared contact, a recorded invitation path, or a compatible circle introduction. Both people choose whether to connect and confirm the same café and time.

This is the HackAI Toronto project. Start with the [setup, test and operator guide](web/README.md). The [product handoff](implementation.md) describes the matching, consent and meeting rules. The client runs on iOS, Android and web with Expo, backed by a Bun API and Supabase.

The earlier device-local prototype and its SQLite API are documented in Git history (`git show b6a196b:README.md`). Its server entry point is available as `bun run server:prototype`.

## iOS TestFlight

Push the commit you want to distribute to `staging`. The [Stan Connect TestFlight workflow](.github/workflows/testflight.yml) archives that revision, uploads an internal-only build, and waits for App Store Connect to process it. Enable automatic distribution in the StanConnect internal TestFlight group and add the Apple Account used on the test iPhone.

The app record and App Store Connect provisioning profile use `com.leonsilicon.stanconnect`. Configure these GitHub Actions secrets for the signing team's credentials.

| Secret | Value |
| --- | --- |
| `STANCONNECT_IOS_CERTIFICATE_BASE64` | Base64-encoded Apple Distribution `.p12` matching the app's provisioning profile |
| `STANCONNECT_IOS_CERTIFICATE_PASSWORD` | Password used to export the `.p12` |
| `STANCONNECT_IOS_PROFILE_BASE64` | Base64-encoded App Store Connect provisioning profile for the app |
| `STANCONNECT_ASC_KEY_ID` | App Store Connect upload key ID |
| `STANCONNECT_ASC_ISSUER_ID` | Issuer ID for the upload key's team |
| `STANCONNECT_ASC_PRIVATE_KEY` | Contents of the App Store Connect `.p8` upload key |

For Instagram sign-in and membership testing, set the GitHub Actions variables `EXPO_PUBLIC_STANCONNECT_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the hosted test backend. With all three omitted, the build opens the welcome screen in preview mode. The upload workflow uses the GitHub run number and attempt as the iOS build number.

The [personal Stanley API](server/stanley/README.md) lets trusted backend code ask Stanley a question through the owner’s Telegram conversation, with WhatsApp as a fallback.
