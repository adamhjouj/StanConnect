# Pass 4: make it a Stan product

Adam used pass 3 on his phone. Verdict: better, still not there. This brief replaces any earlier direction where they conflict.

## The one idea

Stan CONNECT is a Stan product, and it has to look and feel like one. Stop designing a tasteful neutral iOS app with indigo accents. **Study Stan's own product and site, extract their design system, and build ours as a member of that family**: their colours, their type, their shapes, their iconography, their motion, their tone. Where Stan has already solved something (a button, a card, a badge, a stat, a testimonial tile, an empty state), copy their solution instead of inventing one.

Stan's look, from the two reference shots in `docs/ui-revamp/reference/` (open them first):

- **Colour is the surface, not the accent.** Whole sections sit on saturated periwinkle-indigo. White is used for cards on colour, not as the page.
- **A mint-green pill is the primary action**, with dark navy text and an arrow. It is the loudest thing on the screen.
- **Warm secondaries**: sunny yellow for badges and highlights, cream for cards, a soft sky-blue "highlighter" behind big statements, coral/red for price-off tags.
- **Type is big, heavy, rounded and friendly**, tight tracking, white on colour. Body copy is lighter and slightly transparent on colour. One italic word for emphasis.
- **Shapes are soft and physical**: big radii, circular "bubble" badges with a thin lighter ring and a small uppercase label (CALENDAR, COURSES, DOWNLOADS), cards tilted a few degrees and overlapping, glossy 3D objects, soft long shadows.
- **Real people and real numbers everywhere**: creator photos, revenue figures, star ratings, emoji used sparingly as punctuation.
- **Tone**: happy, playful, vibrant, confident. Ours currently reads careful and grey by comparison.

## Step 1: scrape Stan before touching code

Do this properly; it is the foundation for everything else.

1. Open `stan.store`, its sign-up and onboarding flow as far as it goes without an account, the blog, "Our Mission", a few public creator stores (`stan.store/<creator>`), and `getstanley.ai` / `app.getstanley.ai`. If Stan has an iOS app, look at its App Store screenshots too.
2. Pull the real values from their CSS and assets, not eyeballed guesses: every brand colour with where it is used, font families and weights, the type scale, radii, shadow recipes, button styles and states, spacing, easing curves and durations of their transitions and hover/press states, and their icon style.
3. Screenshot what you find into `docs/ui-revamp/reference/` and write `docs/ui-revamp/STAN_SYSTEM.md`: the extracted tokens, the component patterns worth copying (with a screenshot each), and their motion (what moves, how far, how fast, what curve).
4. Rewrite `src/ui/theme.ts` and `src/native/global.css` from that document. Every colour in the app must trace to a Stan source. Delete anything from earlier passes that does not, including pass 3's per-tab washes if they are not Stan colours.
5. If Stan's display font is one we can load in JS (expo-font at runtime, no native change), use it. Otherwise keep PlusJakartaSans 800 and say why.

## Step 2: what Adam called out, specifically

1. **Icons are generic.** Replace them. Pick one icon family that matches Stan's rounded, friendly, filled style and can carry two brand colours, for example Phosphor in bold/fill/duotone via `phosphor-react-native` (pure JS on top of `react-native-svg`, which is already in the build). Confirm it needs no native change before adding it. Swap every lucide icon through `src/ui/icons`, with one size and weight system. For the places that carry identity (tab bar, empty states, section badges, the leaderboard, Meet), draw **custom Stan-themed icons** as SVG in Stan's bubble-badge style rather than using stock glyphs. Tab icons are SF Symbols through `NativeTabs`; choose the roundest filled variants and tint them correctly, or switch to custom images if that stays JS-only.
2. **Tapping a person is the worst part of the app.** Tapping a profile anywhere (the Network globe, Meet, feed, groups, leaderboard, circle) opens UI that looks generated and is misaligned. Find every entry point, then design **one** profile surface used everywhere: a Stan-style creator card with a large photo, name, handle and platforms, what they are known for, real stats, shared inspirations, and one clear mint action. Give it a proper entrance from the thing that was tapped.
3. **The entire Meet section needs redoing**, top to bottom: the tab, pitch cards, planning, spot voting, time ranking, the reveal. Run the unslop process on it: audit against the signs, set the direction from Stan's system, then spacing, colour, icons, copy, type, layout, details, visuals, motion in that order.
4. **The top bar is the wrong colour.** The navigation bar and large-title area do not match the surface under them. Make the bar, status bar area and page one continuous Stan surface on every tab and pushed screen, while scrolling and at rest.
5. **Alignment sweep, done by eye.** Many things are still misaligned. Go through every screen and every state in the simulator, screenshot it, and check it against a grid: left edges, baselines, icon columns, avatar sizes, insets, gaps between groups, text that wraps badly, things that are off by a few points. Fix each and record it. Do not sample; cover all of it, including sheets, empty states, loading states and the screens behind every tap.
6. **Consistency.** The same thing must look and behave the same everywhere: one button system, one card system, one avatar system, one list row, one sheet header, one badge, one press response, one entrance. Find the duplicates and collapse them into the shared kit.
7. **It is still not fun.** Colour should be generous enough that the app is beautiful to swipe through. Every touch should answer. Moving between screens should feel connected. Add the playfulness Stan has: tilted overlapping cards, bubble badges, numbers that count, things that bounce a little when they land, Stanley showing up with personality. Then check it against the frequency rule so it does not become tiring: quick feedback for common actions, bigger moments for rare ones, Reduce Motion respected.

## How to work

- Simulator first, as before: screenshot before, change, screenshot after. For motion, record short simulator videos into `docs/ui-revamp/`.
- Order: Step 1 and tokens; icon system; the shared kit (buttons, cards, avatars, rows, badges, bars); the profile surface; Meet; then Network, Feed, Groups and leaderboard, onboarding, chat and the rest; alignment sweep last, across everything.
- After each screen ask: put next to `reference/stan-home-hero.webp`, would someone believe the same company made both? If not, it is not done.
- Keep the globe, the player card and the Meet reveal as the rich moments, re-skinned into Stan's system.

## Constraints

- JS/TS only. No new native modules, no native config changes; Adam's phone runs an existing dev build. A pure-JS package on already-installed native libraries is fine; verify before adding.
- Leave `src/web` alone. Keep features, data and navigation working.
- `bun run typecheck`, `bun run lint`, `bun test src` clean apart from the known failures (Cloudflare imports under `server/`, `src/creator-map/globe.test.ts:106`).
- Commit small, push to `ui-revamp`, never `main`.
- Use Stan's design language, colours and patterns. Do not copy their photographs of people, testimonials or other content into the app.
- Update `UI_REVAMP.md` with what changed per screen, the alignment fixes, and anything you could not do in JS that should go on the list for the later native pass.
