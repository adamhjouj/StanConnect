# Running Stan Connect

The Expo application starts at the repository root. The Expo app shares its routes, screens and React Native design system across iOS, Android and web. The Bun API checks a Supabase Auth session for each protected request. Postgres owns membership, matching and plan transitions.

Run commands from the repository root with Node 24.22.2 LTS and Bun 1.4.5. The verified build uses Expo 58.1.1, React Native 0.88.1, React 19.3.0, Supabase JS 2.120.0, Zod 4.6.7 and OpenAI SDK 7.71.0. The `web/` directory holds shared contracts, database migrations, operator tooling and tests.

## Local development

1. Install the project dependencies with `bun install --frozen-lockfile`. Start Docker and use a local Supabase CLI.
2. Run `supabase --workdir web start` to start the project's local database, Auth, PostgREST and mail capture. A first start applies the migrations. On a running local project, apply new migrations with `supabase --workdir web migration up --local`. Use `supabase --workdir web status` to inspect connection information on your terminal. Keep secret keys private.
3. Copy `.env.example` to `.env.local`. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the local API URL and publishable key (the local CLI may label it “anon”). Set `EXPO_PUBLIC_STANCONNECT_API_URL=http://127.0.0.1:4318`, `STANCONNECT_API_PORT=4318`, `APP_BASE_URL=http://localhost:8081`, and `APP_ENV=local`. Use the Expo origin that your terminal prints if the port changes. The API accepts that browser origin. Set `STANCONNECT_ALLOWED_ORIGINS` for additional development browser origins.
4. Run `vpx _dev` or `bun run dev` to start Metro and the Bun API in mprocs. Use `--force` to restart a running session or `--metro-only` to run just Metro in the terminal. Press **Ctrl+A** to focus the Metro pane, then **w** to open the web client. This workspace uses Stim for emulator runs (`stim start`, then `stim ios` or `stim android`). An Android emulator typically reaches the host loopback via `10.0.2.2`. Set the two Expo public URLs for the emulator and restart Metro after changing them.
5. Configure Instagram Login as described below. For hosted Supabase, enable anonymous sign-ins and manual linking. Configure Auth site URLs, add `stanconnect://auth/callback` and the web app's `/auth/callback` page to the redirect URLs, and enable email confirmations. Email sign-in sends a magic link: use `supabase/templates/sign-in-link.html` for the Magic Link and Confirm Signup templates. It opens the app with the link's token hash rather than Supabase's `/verify` page. The Change Email Address template keeps `{{ .Token }}`, the code for adding a recovery email. In local development, the email lands in the inbox listed by Supabase (Mailpit, port 58324): open it on the phone, for example at `http://<laptop>:58324`, and tap the link.

When serving an Expo web export, route application paths such as `/invite/<token>` back to the exported `index.html`. Set the `Referrer-Policy: no-referrer` response header and configure access logs to omit invitation paths. Recipients can continue in a mobile browser or open the same invitation in the installed app using its `stanconnect://invite/<token>` scheme.

To apply migrations to a **designated development** Supabase project, link its ref using `supabase --workdir web link --project-ref <development-ref>`, review `supabase --workdir web db push --dry-run`, then run `supabase --workdir web db push` for that target. Expo and Bun can use that project's URL and publishable key. The Supabase secret and OpenAI key belong only on trusted machines. Use HTTPS origins for a hosted pilot.

### Develop on a phone

1. Install the StanConnect development build once. For iPhone, enable Developer Mode, connect by USB, and run `vpx _ios` from the repo root on a Mac with Xcode and an Apple Development signing team. This command syncs Expo’s native iOS configuration, including location permission text, before rebuilding. The development build uses `store.stan.connect.local` and appears as **(L) Stan Connect**. For Android, enable USB debugging and run `bun run android --device --no-bundler`. If the generated Android project predates `expo-dev-client`, run `bun expo prebuild --platform android` first. [Expo development build setup](https://docs.expo.dev/develop/development-builds/introduction/)
2. Run `vpx _dev` and scan the QR code on the same Wi-Fi. Use `vpx _dev --port 8082` to choose another Metro port or `vpx _dev --tunnel` when the phone cannot reach Metro over Wi-Fi. The development build keeps loading JavaScript and TypeScript changes through Fast Refresh. Rebuild when native dependencies or native configuration change. [Using Expo development builds](https://docs.expo.dev/develop/development-builds/use-development-builds/)
3. For local backend testing, keep `EXPO_PUBLIC_STANCONNECT_API_URL` and `EXPO_PUBLIC_SUPABASE_URL` on `127.0.0.1` or `localhost`. On a phone that address is the phone itself, so the development build sends those URLs to the computer it loads Metro from, keeping each port. Set `STANCONNECT_API_HOST=0.0.0.0` so the API accepts connections from the phone, then restart `vpx _dev`. Over Tailscale, load Metro by machine name, for example `http://laptopsilicon:8081`: iOS blocks plain HTTP to `100.x` addresses. You can also use reachable hosted HTTPS development URLs with `vpx _dev --metro-only`. The Expo tunnel forwards only Metro traffic, so it rewrites nothing, and each backend still needs a URL the phone can reach.
4. To try changes against the hosted backend and its data, the same ones TestFlight uses, run `vpx _dev --hosted --force`. It starts only Metro and points the app at `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `EXPO_PUBLIC_STANCONNECT_API_URL` from `.env.hosted.local`, which overrides `.env.local` for that Metro only. Use the hosted project's public URL and publishable key, never its secret key. Fast Refresh still applies your changes in place. They reach TestFlight only once they ship.

### Open Expo Web on iPhone

Connect both devices to the same Tailscale network and run `vpx _iweb`. Scan the QR code with the iPhone camera or open the printed HTTPS URL in Safari. The command uses your running local Supabase, starts Metro and the Bun API if needed, and defaults to HTTPS port `10000`. Keep the terminal open if the command starts services. Use `vpx _iweb --help` for alternate ports.

Instagram uses the existing registered Meta callback. For a custom HTTPS preview, set `EXPO_PUBLIC_STANCONNECT_DEV_WEB_ORIGIN` to the proxy origin when starting Metro and include the same origin in `STANCONNECT_ALLOWED_ORIGINS` on the API handling that callback. Keep `APP_BASE_URL` as the default web origin.

## Sign in with Facebook and connect Instagram

The shared welcome screen draws the same Three.js scene in Expo GL on mobile and WebGL2 in browsers. The globe shows illustrative routes from Toronto and has a still-image fallback.

**Continue with Instagram** on the welcome screen and on invitations keeps Instagram’s look, but signs in through Supabase Auth’s Facebook provider. It asks only for the person’s name, picture and email, so it takes one tap, and it signs a returning member back in. Onboarding then opens **Connect your Instagram**, which links the member’s Creator or Business account through Meta’s business login below. Members can skip that step.

Meta offers plain Facebook Login only to an app whose use case is **Authenticate and request data from users with Facebook Login**, and that use case can’t share an app with the Instagram one, so sign-in uses its own Meta app.

1. Create that app, add the `email` permission, and under **Facebook Login → Settings** add Supabase’s callback, `https://<project>.supabase.co/auth/v1/callback`, to **Valid OAuth Redirect URIs**. Turn on the Facebook provider in the Supabase dashboard (**Authentication → Sign In / Providers**) with the app’s ID and secret, and add `stanconnect://auth/callback` and the web app’s `/auth/callback` page, such as `https://<web origin>/auth/callback`, to **URL Configuration → Redirect URLs**. While the app is in development mode, only people with a role on it can sign in. Publish it for everyone else.
   Turn on the provider’s **Allow users without an email** too. Facebook shares no email for some accounts, such as those made with a phone number, even when the person grants it. Those members sign in anyway, and onboarding asks them for a recovery email, which they can skip. Without the setting they’re told to sign in with email instead.
2. For the local stack, put the same values in `web/.env.local`, which the Supabase CLI reads, and restart it with `supabase --workdir web stop` and `start`. Facebook won’t send a browser to `127.0.0.1`, so use an HTTPS address that proxies to the local Auth server, such as a Tailscale Serve route for `/auth/v1`:
   ```
   SUPABASE_AUTH_EXTERNAL_FACEBOOK_ENABLED=true
   SUPABASE_AUTH_EXTERNAL_FACEBOOK_CLIENT_ID=<app ID>
   SUPABASE_AUTH_EXTERNAL_FACEBOOK_SECRET=<app secret>
   SUPABASE_AUTH_EXTERNAL_FACEBOOK_REDIRECT_URI=https://<host>/auth/v1/callback
   ```
   Without them the provider stays off, and **Continue with Instagram** says sign-in isn’t set up yet. `config.toml` already allows users without an email, which needs Supabase CLI 2.50 or later. Use a 2.x release, such as 2.98.0, which the migrations workflow uses: 3.x no longer reads this config’s `[inbucket]` section.

Connecting Instagram uses Meta’s business login:

1. For **Connect your Instagram**, open **Manage messaging & content on Instagram** in the Meta App Dashboard, choose **API setup with Unified login**, link the app to its business portfolio and identify the Facebook Login for Business configuration ID. Save the exact public HTTPS callback ending in `/api/instagram/callback` on that configuration and set it in `INSTAGRAM_REDIRECT_URI`. Set `META_APP_ID` and `META_APP_SECRET` to the Meta app’s ID and secret from **App settings → Basic**, and `INSTAGRAM_CONFIG_ID` to the configuration ID. Public onboarding requires the access level and review Meta specifies. [Meta’s Unified Login guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
2. The server can also run Instagram’s own login, from an older app with **API setup with Instagram login** (`INSTAGRAM_APP_ID` and `INSTAGRAM_APP_SECRET`, with the same callback in its **OAuth redirect URIs**). Meta no longer offers that setup to new apps, and the app no longer starts it: it signs in with Facebook. [Meta’s Instagram Login guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login)
3. Set the Supabase service key in `SUPABASE_SECRET_KEY` on the server. Set `APP_BASE_URL` to the Expo web origin and serve the app shell at `/instagram/return`. The native build registers the `stanconnect` scheme.
4. After signing in with **Continue with Instagram** on the welcome screen, tap **Continue with Instagram** again on **Connect your Instagram**, select the business portfolio that manages your Instagram account and share exactly one Creator or Business account. Personal invitations still verify the address they were sent to.

An older deployment that sets `INSTAGRAM_CONFIG_ID` without `META_APP_ID` keeps working: its `INSTAGRAM_APP_ID` and `INSTAGRAM_APP_SECRET` are read as the Meta app’s.

For an unpublished app, invite the exact professional Instagram username from **App roles → Roles → Add People → Instagram Tester**. Sign in to that Instagram account and accept the invite under **Tester Invites** before retrying the login. [Instagram Apps and Websites](https://www.instagram.com/accounts/manage_access/)

When terminating TLS at a reverse proxy, preserve the registered public `Host` and have the proxy set `X-Forwarded-Proto: https` for the callback. Keep OAuth callback query strings out of access logs. Use `INSTAGRAM_GRAPH_VERSION` on the server to pin a supported Graph API version if needed.

## Enable Stanley discovery and suggestions

Set `STANLEY_API_KEY` in the Bun API environment along with `SUPABASE_SECRET_KEY`. `STANLEY_API_URL` optionally points to a different Stanley service. It defaults to the hosted [Stanley API](../server/stanley/README.md), which uses Telegram through Beeper and can fall back to WhatsApp.

If your local Stanley key already lives in `.env.stanley.local`, start the backend with `bun --env-file=.env.local --env-file=.env.stanley.local server/api.ts`.

Apply the creator map migration before serving the map. The backend sends the connected public Instagram handle to Stanley and stores the result for that account. Each match includes a short reason based on public content. The server fetches profile photos by current Instagram handle using Business Discovery when configured or public Instagram profile metadata. Photos refresh independently of saved results. When Instagram has no public photo, the map shows initials.

The mobile Web tab can also link phone contacts. Direct contacts use solid green lines and inspired contacts use dashed purple lines. Linked contacts and approved profiles are saved on the device. Set `OPENAI_API_KEY` on the Bun API to enable optional public profile search. `OPENAI_CONTACT_SEARCH_MODEL` can override the default `gpt-6.1-sol` with a Responses API model that supports web search. Each approved lookup sends the contact’s display name to OpenAI. The device can still link contacts and use social URLs saved in their contact cards when search is unavailable.

A member has two kinds of edge, both in `connection_edges` (apply `20261205001300_connection_edges.sql`): a Contact Edge to each linked contact, and an Inspo Edge to each creator Stanley matched them with. **Link all contacts** in the profile sends every contact's name, saved links and city to the API. A background worker then looks each one up with Brave's Web Search API (set `BRAVE_SEARCH_API_KEY`; skipped without it), Bluesky's public directory and Open-Meteo geocoding, and the profile shows its progress. When nothing is found, the contact gets a guessed Instagram username and a city picked from their name, so both are approximate. Meet lists circle members you're tied to through either kind of edge first.

Once a circle is active, a new member with a linked Instagram account can finish their profile and pick up to 12 inspirations. Stanley suggests creators to pick: the first page reuses the creator map, and each later page asks Stanley for creators the member hasn’t seen yet. An Inspo Group is just a creator’s handle, so nobody has to create one first, and joining is immediate: `sc_placement` (apply `20261206000500_instant_inspo_groups.sql`) admits the member to the Toronto circle with two invitation slots, makes their first pick their home group (`memberships.inspiration_handle`) and writes each other pick to `creator_group_follows`. Stanley doesn’t choose the group, so placement works without a Stanley key and never waits on a reply. A personal invitation assigns the recipient to the inviter’s home group when they redeem it. Profile sharing, moderation and weekly introductions use the parent circle.

## Native creator feed

Apply the creator feed migration before running the updated Bun API. Feed uses Instagram Business Discovery for recent public posts from eligible professional accounts. Set `INSTAGRAM_DISCOVERY_ACCOUNT_ID` and `INSTAGRAM_DISCOVERY_ACCESS_TOKEN` on the API server with the Instagram professional account ID and its Meta Graph credentials. Set `STANLEY_API_KEY` on the same server for video previews. Stanley can use the linked video or summarize its public caption when video access is unavailable. The creator detail sheet plays video URLs supplied by Meta inline. Posts without a video URL open Instagram’s player in an in-app browser sheet, subject to the post’s embed settings.

## Meet, from a new group member to a meetup photo

When a member joins an Inspo Group, the members already in it get a push, and Meet suggests the newcomer to them with a Montage Pitch. If both tap **Want to meet**, they see the match and get a private chat. Stanley speaks in it: when both are free, then the spot and time once both heart the same place. **Choose a location** above the composer opens the spots to swipe across the whole screen. Once a spot is set, **We met up** opens a page on the API that takes the photo with the phone's own camera. The photo becomes a post in the Inspo Group both are in, and both earn XP on its leaderboard. Apply the migrations through `20261206000660_contact_memory_again.sql` before running the updated API.

What each part needs on the API:

- **Spots** need `BRAVE_SEARCH_API_KEY`: every spot must have a photo, so without it the deck is empty.
- **Times** come from Google Calendar when `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_CALENDAR_REDIRECT_URI` are set, and each person connects theirs from the chat. Without them nobody can connect a calendar, and Stanley offers the next free hours in the day instead.
- **Montage Pitches** need `MONTAGE_API_KEY` and the Instagram Discovery credentials, because a pitch is cut from the creator's latest reels. A pitch is cut once for a pair in a look and kept, by Instagram handle.
- **Collab ideas** are written by OpenAI when `OPENAI_API_KEY` and `OPENAI_MODEL` are set and both people allow AI. Otherwise they come from a template.
- **Pushes** need a build with an Expo push token. Without one, Meet's badge and the chat still update by polling.

A creator typed into the inspiration picker by handle is looked up by Stanley straight away: one short question for their name, city and what they make. The answer shows in the picker and on the group's sheet, and is kept for every member who adds that creator.

### Rehearse it with real accounts

`bun run demo` prepares a run-through and takes it back. Run it on the machine the API runs on, so it reads the same `.env.local`. It makes nothing up: it clears what a member did, or has Stanley and Studio do their real work ahead of time.

```sh
bun run demo status --handle <instagram handle>
bun run demo enrich --handle <instagram handle> --contacts "Full Name; Another Name @ Their City https://instagram.com/theirs"
bun run demo precut --from <handle> --to <handle> [--style anime] [--shared <inspo handle>] --wait
bun run demo reset  --handle <instagram handle> [--live "<contact name>" | --live -]
bun run demo export --handle <instagram handle> > prepared.json
bun run demo import --handle <instagram handle> < prepared.json
```

- `enrich` has Stanley research those people as the member's contacts, the way linking them in the app does. He remembers what he finds under each name and the links saved on the card, so when the member links the same people from their phone they come back at once. Use the names as the address book has them. A city after ` @ ` and a profile link add what the member knows beyond the name: Stanley starts from the link as he does from one saved on the card, and what he finds is kept under the name alone, as the phone's card has it. Onboarding offers remembered contacts first.
- `precut` cuts the pitch one creator would send another before either asks. Either can be an account that has not signed in yet, as long as `provision:members` has a setup waiting for it. `--shared` names the Inspo Group both will be in.
- `reset` takes a member back to the contacts step of onboarding. Their contacts, Inspo Groups, membership, wants, plans, chats and XP are cleared, on both sides of every pair they were in. What Stanley found, his inspiration suggestions and every Montage Pitch are kept. One remembered contact is marked for Stanley to research again, so linking the same contacts has him research exactly that one live. It is the same contact every time: the one `--live` last named, or else the one he researched last. `--live -` marks none. If he does not answer, what he found for them before stands. Creators the member sent Stanley to look up are forgotten, so adding them again has him look again.

- `export` and `import` carry what was prepared for a member to another backend, such as from a local Supabase to the hosted one: Stanley's research for their contacts, and the pitches to and from them. Stanley's research belongs to an account, which is a different one on each backend, so the member has to have signed in and connected Instagram there first.

The tool acts on whichever backend its environment names: `EXPO_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Run it with the hosted project's values to prepare or reset the hosted backend.

Set `STANCONNECT_DEMO_RESET=1` on the API to offer the same reset in the app, as **Start over** in the Profile menu. Leave it unset where members are real.

`bun run test:meet-flow` runs the whole flow against a local Supabase, from joining a group to the leaderboard and the reset.

## Start the circle

The three founders each sign in and complete their own profile. On the operator machine set `SUPABASE_SECRET_KEY` to the matching project secret. Choose a circle UUID once and use the founders' verified Auth UUIDs.

```sh
bun run bootstrap:curators --circle <circle-uuid> --founders <uuid1>,<uuid2>,<uuid3>
bun run bootstrap:curators --circle <circle-uuid> --founders <uuid1>,<uuid2>,<uuid3> --apply
```

The first command checks the target and reports the planned membership and role counts. The second creates the circle and grants the three roles in one transaction. Once bootstrapped, add real, team-checked Toronto cafés in the curator console. Real profiles and availability come from the people who choose to participate.

For a round, set a cutoff and meeting window, collect fresh opt-ins, preview the pairs, and run matching at cutoff. The lead time, shared 45-minute slot and mutually acceptable café constrain the plan. Members can message after both accept. A changed plan needs two fresh approvals. Curators can expire overdue offers, run a rematch for eligible members, and close the round. Attendance comes from independent reports after the meeting ends.

## Synthetic fixture and verification

For local testing use a **dedicated disposable** project. Set `DEMO_SUPABASE_PROJECT_REF` to its exact host and port on loopback (for example `127.0.0.1:54321`), or its project ref when using an isolated hosted demo. The seed checks the environment, project identity, circle and Auth roster. Its eight example.test accounts, synthetic café and relationships are test data.

```sh
bun run typecheck
bun run lint
bun run test
bun run db:test
bun run seed:demo
bun run seed:demo --apply
bun run build:web
```

The seed uses ordinary user-session RPCs to complete profiles and redeem two personal invitations from Test creator 8. The first participant and the second can meet through that common sponsor. Test creator 8 has the curator role. All the test accounts can sign in through local mail capture.

Run the concurrency checks on an empty, migrated local test database. Set standard libpq variables (`PGHOST=127.0.0.1`, `PGPORT`, `PGDATABASE`, `PGUSER` and the local password) for its migration owner.

```sh
python3 web/supabase/tests/member_concurrency.py
python3 web/supabase/tests/round_concurrency.py
psql -X -v ON_ERROR_STOP=1 -f web/tests/gateway.sql
```

These tests cover simultaneous invite issuance/rotation/redemption, allocation and approval races, blocking, authorization and replay parity between Postgres and TypeScript.

`bun run test:e2e` uses independent headless Camoufox sessions with a fresh local demo database. After seeding, start Expo web and run `bun web/tests/instagram-fixture.ts` on the configured API port for this suite. This entry point runs the Bun API with synthetic Meta and Stanley responses. It requires the local demo project and its server-only Supabase key. Set `STANCONNECT_E2E_ORIGIN` and `APP_BASE_URL` to the Expo web origin, and `STANCONNECT_TEST_MAIL_URL` to the local Mailpit origin. The suite covers Instagram authorization, profile completion, shared-inspiration placement, group invitation redemption, messaging and confirming a coffee plan. Use a fresh disposable database for each full replay.

Set server-only `OPENAI_API_KEY`, `OPENAI_MODEL` and `SUPABASE_SECRET_KEY` for provider-generated introductions. Run `bun run test:ai:live` to exercise a real provider using synthetic evidence. AI consent is separate from profile/evidence sharing. Missing credentials, declined consent or rejected output use a grounded template with the available source fields. An approved summary can appear on the member's card.

## Retention and deletion

Run the maintenance preview for the circle. Supplying `--apply` executes the same scope. Keep the manual schedule in the pilot calendar. Raw messages and frozen evidence are subject to the 30-day retention window. Closed round history and resolved safety/audit records are subject to the 90-day window.

```sh
bun run data:maintain --circle <circle-uuid>
bun run data:maintain --circle <circle-uuid> --apply
bun run data:maintain --circle <circle-uuid> --mode delete-user --user <verified-uuid>
```

After verifying a deletion request and reviewing its preview, repeat the final command with `--apply`. It withdraws and redacts the member, then soft-deletes their Auth account. The UUID can still support time-limited pair history and invitation accounting. Transfer a curator's operational duties and remove their protected role before processing their deletion. If an Auth operation fails after the database redaction, the command reports the pending step and can be retried.
