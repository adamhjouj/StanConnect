# StanConnect

StanConnect helps creators in the same city find each other through shared interests and arrange in-person meetups. The Expo app renders its React and CSS interface inside an Expo DOM WebView. Its React components live in `src/web`, with Radix Dialog for the profile and meetup flows and Lucide for icons. Session credentials and API calls live in the native shell.

## Run the demo

Use Bun for installing dependencies, running project scripts, and starting the SQLite API. Install a current Node.js LTS for Expo tooling.

```sh
bun install --frozen-lockfile
bun run start
```

Open the project in Expo Go on an iOS simulator or Android emulator. To preview the same interface in a desktop browser, run `bun run web`.

The demo uses fictional Toronto profiles. You can filter matches, bookmark a creator, edit your interests, and save or cancel a practice meetup. Demo data and bookmarks are stored on the current device.

<details>
<summary>Demo portrait assets</summary>

The four portraits in `assets/creators/` are crops from a contact sheet generated with the built-in ImageGen tool.

> Generate a professional image asset for the Toronto creator community app StanConnect: a 2x2 contact sheet of FOUR separate editorial portrait photographs, an exactly equal tightly tiled grid, four rectangular quarters, clean dividers formed only by abrupt change of photograph, zero gutters, no text, no collage overlap, no graphics. Each quarter is individually usable as one photo. Top left: Maya, a 27-year-old South Asian Canadian woman with long wavy dark hair, a black leather jacket over a light top, a vintage 35mm camera held casually, leaning against a dusty violet photography studio wall, natural warm expressive gaze; crop waist-up with her face in the top half of her quadrant. Top right: Jules, a 28-year-old Black woman with short sculptural natural curls and a burgundy work shirt, illustrator in an airy sunlit clay-pink studio. Bottom left: Alex, a 30-year-old Taiwanese Canadian man with dark hair in a muted pine jacket in an independent music studio, warm soft window light. Bottom right: Sam, a 27-year-old mixed-race nonbinary creator with dark curly hair, muted chartreuse scarf and charcoal coat in a cream-and-green coffee shop studio. All faces distinctly different, genuinely candid young independent creatives, slightly grainy natural 35mm magazine photography, tasteful art-directed wardrobe, believable human anatomy. At each crop center there is one person only and enough context behind. Do not render lettering, logos, border, or watermark.

</details>

## Connect two creators

1. Start the SQLite API with `bun run server`.
2. Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_STANCONNECT_API_URL`. Use `http://127.0.0.1:4317` for an iOS simulator on the same Mac. Use `http://10.0.2.2:4317` for the standard Android emulator on the same host, or an HTTPS endpoint for networked devices. Restart Metro after changing the URL.
3. Create a profile on each of two devices running the app against that API. Pick the same city and at least one shared interest.
4. On one device, find the other creator in **Discover**, open their profile, and propose a public place and time.
5. On the second device, open **Meetups** and accept or decline the request. Refresh **Meetups** on the first device to see the response.

Each installation gets a device-local session. The SQLite database defaults to `server/data/stanconnect.sqlite`. The API binds to loopback by default. The server supports `STANCONNECT_HOST`, `STANCONNECT_PORT`, and `STANCONNECT_DATABASE` overrides. The browser preview always uses demo mode.

## Verify

```sh
bun run typecheck
bun expo install --check
```
