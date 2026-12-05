# Running Stan Connect

The Expo application starts at the repository root. The React Native host runs the creator screens on iOS and Android and handles the authenticated session. The Expo web build uses the same screens. The Bun API checks a Supabase Auth session for each protected request. Postgres owns membership, matching and plan transitions.

Run commands from the repository root with Node 24.22.2 LTS and Bun 1.4.5. The verified build uses Expo 58.1.1, React Native 0.88.1, React 19.3.0, Supabase JS 2.120.0, Zod 4.6.7 and OpenAI SDK 7.71.0. The `web/` directory holds shared contracts, database migrations, operator tooling and tests.

## Local development

1. Install the project dependencies with `bun install --frozen-lockfile`. Start Docker and use a local Supabase CLI.
2. Run `supabase --workdir web start` to start the project's local database, Auth, PostgREST and mail capture. A first start applies the migrations. On a running local project, apply new migrations with `supabase --workdir web migration up --local`. Use `supabase --workdir web status` to inspect connection information on your terminal. Keep secret keys private.
3. Copy `.env.example` to `.env.local`. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the local API URL and publishable key (the local CLI may label it “anon”). Set `EXPO_PUBLIC_STANCONNECT_API_URL=http://127.0.0.1:4318`, `STANCONNECT_API_PORT=4318`, `APP_BASE_URL=http://localhost:8081`, and `APP_ENV=local`. Use the Expo origin that your terminal prints if the port changes. The API accepts that browser origin. Set `STANCONNECT_ALLOWED_ORIGINS` for additional development browser origins.
4. Run `bun run server` and `bun run dev` in separate terminals. Press **w** in Expo for the web client. The root iOS and Android scripts build development clients. This workspace uses Stim for emulator runs (`stim start`, then `stim ios` or `stim android`). An Android emulator typically reaches the host loopback via `10.0.2.2`. Set the two Expo public URLs for the emulator and restart Metro after changing them.
5. Configure Instagram Login as described below. A new Instagram connection needs a verified Stan Connect email for recipient-specific invitations. In local development, read the numeric code in the inbox listed by Supabase. For a hosted pilot, configure Auth site URLs, OTP email templates with `{{ .Token }}`, sender and delivery before inviting participants. Existing members can also sign in by email.

When serving an Expo web export, route application paths such as `/invite/<token>` back to the exported `index.html`. Set the `Referrer-Policy: no-referrer` response header and configure access logs to omit invitation paths. Recipients can continue in a mobile browser or open the same invitation in the installed app using its `stanconnect://invite/<token>` scheme.

To apply migrations to a **designated development** Supabase project, link its ref using `supabase --workdir web link --project-ref <development-ref>`, review `supabase --workdir web db push --dry-run`, then run `supabase --workdir web db push` for that target. Expo and Bun can use that project's URL and publishable key. The Supabase secret and OpenAI key belong only on trusted machines. Use HTTPS origins for a hosted pilot.

## Connect Instagram

The mobile welcome screen adapts Mohammad Shehadeh’s MIT-licensed Split Login component for Expo. The component retains its attribution in [InstagramWelcome.tsx](../src/web/InstagramWelcome.tsx). [21st.dev original](https://21st.dev/@mohammadshehadeh/components/login-03)

1. In the Meta App Dashboard, open **Manage messaging & content on Instagram** and choose **API setup with Unified login**. Link the app to its business portfolio and identify the Facebook Login for Business configuration ID. Stan Connect reads the selected Instagram profile with `instagram_basic`. Use a professional account authorized to test the Meta app. Public onboarding requires the access level and review Meta specifies. [Meta’s Unified Login guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)
2. Save the exact public HTTPS callback ending in `/api/instagram/callback` on that configuration. Set `INSTAGRAM_CONFIG_ID`, `INSTAGRAM_APP_ID` (the Meta app ID), `INSTAGRAM_APP_SECRET` (the Meta app secret) and `INSTAGRAM_REDIRECT_URI` on the server, alongside the Supabase service key in `SUPABASE_SECRET_KEY`. Set `APP_BASE_URL` to the Expo web origin and serve the app shell at `/instagram/return`. The native build registers the `stanconnect` scheme.
3. Tap **Continue with Instagram**. In Meta, select the business portfolio that manages your Instagram account and share exactly one Creator or Business account. Verify your Stan Connect email after Meta returns. The Meta authorization identifies the shared Instagram account, and email identifies the person signing in. Existing members can sign in by email to use their existing link.

For an older Meta app with **API setup with Instagram login**, use its Instagram product ID and secret in the same variables and leave `INSTAGRAM_CONFIG_ID` empty. This mode uses `instagram_business_basic` and supports returning sign-in through the linked Instagram identity. [Meta’s Instagram Login guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login)

When terminating TLS at a reverse proxy, preserve the registered public `Host` and have the proxy set `X-Forwarded-Proto: https` for the callback. Keep OAuth callback query strings out of access logs. Use `INSTAGRAM_GRAPH_VERSION` on the server to pin a supported Graph API version if needed.

The server passes the verified username to the Stanley adapter in [server/stanley.ts](../server/stanley.ts). It accepts a prompt-and-response provider and currently returns `unconfigured`. To connect the future API, supply its provider at the callback integration point. The adapter input contains the username and onboarding prompt. Meta credentials and email addresses are excluded.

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

`bun run test:e2e` uses independent headless Camoufox sessions with a fresh local demo database. After seeding, start Expo web and run `bun web/tests/instagram-fixture.ts` on the configured API port for this suite. This test entry point runs the Bun API with synthetic Meta responses. It requires the local demo project and its server-only Supabase key. Set `STANCONNECT_E2E_ORIGIN` and `APP_BASE_URL` to the Expo web origin, and `STANCONNECT_TEST_MAIL_URL` to the local Mailpit origin. The suite confirms a coffee plan, checks messages across reloads, and follows a new member from an Instagram authorization handoff through email verification, profile completion, and invitation redemption. Use a fresh disposable database for each full replay.

Set server-only `OPENAI_API_KEY`, `OPENAI_MODEL` and `SUPABASE_SECRET_KEY` for provider-generated introductions. Run `bun run test:ai:live` to exercise a real provider using synthetic evidence. AI consent is separate from profile/evidence sharing. Missing credentials, declined consent or rejected output use a grounded template with the available source fields. An approved summary can appear on the member's card.

## Retention and deletion

Run the maintenance preview for the circle. Supplying `--apply` executes the same scope. Keep the manual schedule in the pilot calendar. Raw messages and frozen evidence are subject to the 30-day retention window. Closed round history and resolved safety/audit records are subject to the 90-day window.

```sh
bun run data:maintain --circle <circle-uuid>
bun run data:maintain --circle <circle-uuid> --apply
bun run data:maintain --circle <circle-uuid> --mode delete-user --user <verified-uuid>
```

After verifying a deletion request and reviewing its preview, repeat the final command with `--apply`. It withdraws and redacts the member, then soft-deletes their Auth account. The UUID can still support time-limited pair history and invitation accounting. Transfer a curator's operational duties and remove their protected role before processing their deletion. If an Auth operation fails after the database redaction, the command reports the pending step and can be retried.
