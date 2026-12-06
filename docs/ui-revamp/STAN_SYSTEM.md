# Stan's design system, as Stan ships it

Extracted on 6 December 2026 from Stan's live products. Every value below was read from their CSS or measured from their
pages, not eyeballed. Screenshots are in `docs/ui-revamp/reference/`. Stan CONNECT's tokens (`src/ui/theme.ts`,
`src/native/global.css`) are built from this file; each token there names its source here.

## Sources

| Source | What it gave | Screenshot |
|---|---|---|
| stan.store home (`/css/index.ce251ca9.css`, `/css/999.6fe2a930.css`) | `--stan-*` colour tokens, the hero, mint button, bubble badges, creator cards, card shadow, motion curves | `stan-home-hero.webp`, `stan-creator-cards.jpg`, `stan-meet-stanley.jpg`, `stan-zero-fees-bubbles.jpg`, `stan-simpler-solution.jpg`, `stan-testimonials.webp` |
| admin.stan.store sign-up (Stan's product) | The full brand scale `--color-stan-50…950`, grey and status scales, the type scale, form and button recipe, progress bar | `stan-signup-mobile.jpg` |
| A public creator store (`stan.store/<creator>`) | Store cards, store buttons and their press response. Colours are the creator's theme, so only shapes and motion are used | (not saved: it is a real creator's page) |
| stan.store/about (Our Mission), /blog | Mobile top bar, the yellow hand-drawn underline, chips, the "Read article →" pill | `stan-mission-mobile.jpg`, `stan-blog-mobile.jpg` |
| getstanley.ai | `--iris-*`, the highlighter behind a word, tilted overlapping cards, radius and shadow scales, easing | `getstanley-hero.jpg` |
| App Store: "Stan: Link in Bio for Creators" and "Stan Community" | Stan's own iOS apps: navy on white cards, purple tab bar, mint for gains, pastel initials tiles, purple marketing surface | `stan-ios-app-store-shots.jpg`, `stan-community-app-store-shots.jpg` |

## Colour

Stan is one purple, `#6355ff`, used as a **surface**: the home hero, the mobile top bar, the Stanley panel and the app
store backgrounds are all solid purple with white type. White and cream are cards on it. Navy, not black, is the text
colour on light surfaces.

### Brand

| Token (Stan's name) | Value | Where Stan uses it |
|---|---|---|
| `--color-stan-500` / `--stan-primary-primary-color` / `--purple` | `#6355ff` | Hero and top-bar surface, primary button, links, progress fill |
| `--color-stan-50` | `#f5f7ff` | Faintest brand tint |
| `--color-stan-100` | `#e9ecff` | Brand tint surfaces |
| `--color-stan-200` | `#ced4ff` | Soft fills |
| `--color-stan-300` | `#a1a9ff` | Bubble-badge ring (measured `#aaa7ff`), pressed brand |
| `--color-stan-400` | `#7675ff` | Bubble-badge fill (measured `#7e72ff`), hover brand |
| `--color-stan-600` | `#5536f5` | Deeper brand band |
| `--color-stan-700` | `#492ad8` | Brand text on light tints |
| `--color-stan-900` / `950` | `#332689` / `#241d47` | Deep brand, sign-up headline colour |
| `--stan-primary-light-color` | `#ebebff` | Light purple fills |
| `--stan-primary-soft-color` | `#b5bcff` | |
| `--stan-primary-dark-color` | `#00106d` | "Sign Up" text on white |
| `--lavender` | `#ebedff` | Lavender sections |
| `--iris-100…700` (getstanley.ai) | `#eceafe #c3bcff #8479ff #6f63f5 #5a4ee0` | Stanley's surfaces and charts |
| Highlighter (getstanley.ai, measured) | `#e3e0ff` | Rounded block behind one word of a headline, radius 0.2em |

### Text and neutrals

| Token | Value | Use |
|---|---|---|
| `--stan-text-dark-color` / `--color-global-grey-100-stan` / `--primary-color` | `#131f60` | Navy: text on white, mint and yellow; the "Start My Trial" button |
| `--sx-ink` | `#18234c` | Ink on the newer sections |
| `--stan-blue-5` | `#48638c` | Secondary text (5.3:1 on the grey page, 6.1:1 on white) |
| `--color-global-grey-60-stan` | `#6875a1` | Tertiary text, on white only (4.5:1) |
| `--stan-text-light-color` | `#808eb6` | Decoration only (3.3:1) |
| `--stan-gray-soft-color` / `--stan-footer-panel-section-background` | `#f2f4f8` | Grey page sections |
| `--stan-gray-primary-color` | `#eef1f5` | Tracks, fills |
| `--stan-gray-strike-color` | `#dae0ea` | Hairlines |
| `--stan-gray-light-color` | `#f9f9ff` | Near-white |
| `--line` | `#dddfe7` | Card and input borders |

### Accents

| Token | Value | Use |
|---|---|---|
| `--sx-mint` | `#30ffb4` | **The primary action**: "Continue" pill, navy text, arrow |
| `--stan-positive-primary-color` | `#22edc8` | Gains, success, chart bars in the iOS app |
| `--stan-positive-light-color` / `dark` | `#e4fff9` / `#00554b` | Positive chips |
| `--stan-yellow-1` | `#ffbb00` | Badges, ratings, the hand-drawn ring around "0%" and under "anyone" |
| `--color-global-yellow-30` | `#ffd84d` | Softer yellow |
| `--store-color-rating-surface` | `#ffdc63` | Star-rating chip |
| `--color-global-yellow-10` | `#fff9e6` | Cream cards (the hero's course card measures `#fff9eb`) |
| `--stan-negative-primary-color` | `#ff5050` | Price-off tags, errors |
| `--stan-negative-light-color` / `dark` | `#fff2f2` / `#7c0000` | Negative chips |
| `--stan-cerulean-1` | `#d5ecff` | Sky highlighter |
| `--stan-blue-4` / `--stan-user-primary-color` | `#5383ff` | Blue accent |
| `--stan-orange-4` / `-1` / `-2` | `#f85918` / `#fff6f2` / `#ffdcce` | Heat |
| `--stan-purple-1` / `-2` | `#974597` / `#fcdeff` | Orchid |
| `--stan-gray-dark-color` | `#b5c2d5` | Silver |

## Type

Plus Jakarta Sans is Stan's face everywhere: stan.store sets every heading, button and nav link in it, the sign-up form's
heading too, and getstanley.ai sets its whole page in it. The admin app sets body copy and inputs in Inter; on iOS the
system face plays Inter's part.

| Role | Stan's value | Where |
|---|---|---|
| Display | PJS **800**, 72px, line height 1.05, tracking −1.5px (−0.021em) | Home hero, white on purple |
| Display (Stanley) | PJS **700**, 88px, tracking −2.8px (−0.032em) | getstanley.ai hero, ink on white |
| Section | PJS **900**, 32px, line height 1.2 | "The Best Creators Use Stan 🚀", with one emoji |
| Heading | PJS **700**, 32px | Sign-up "Hey @Username 👋" |
| Name | PJS **700**, 24px, white; handle PJS 500 14px at 60% white | Creator cards |
| Eyebrow | PJS **700**, ~20px, brand purple, sentence case | "Meet Stanley" |
| Lead on colour | PJS **300**, 18px, line height 1.3, white at 60%, one *italic* word | Hero subtitle ("the *easiest* way") |
| Button | PJS **800**, 24px (hero) / **700** 16px (forms) | "Continue", "Next" |
| Nav | PJS 600, 18px, tracking +0.01em | Top bar links |
| Pill label | PJS **700**, 13px, black on white, emoji first | "💰 · Business Coach" |
| Bubble label | PJS **800**, uppercase, small, white | "CALENDAR", "COURSES", "DOWNLOADS" |
| Body | Inter 400, 16px, line height 1.5 (admin) | Forms, copy |

Emoji are punctuation: one per heading at most (🚀 👀 💰 👋).

**For Stan CONNECT:** Plus Jakarta Sans is already bundled (`@expo-google-fonts/plus-jakarta-sans`, every weight) and
loads at runtime through `expo-font`, so no native change is needed. We load 400, 500, 600, 700, 800 and the 800 italic.
Titles, names, buttons, chips, badges and figures use 500 to 800. Paragraph text is set in the 400 too, as getstanley.ai
sets its whole page in Plus Jakarta Sans: with the system face for paragraphs, every screen mixed two faces, and Stan's
consumer pages never do. A headline may set one word in the 800 italic (`emphasise` in the kit), as the hero's lead
does.

## Shape

| Thing | Stan's value |
|---|---|
| Primary pill | radius 100px, padding 20×35 (hero) / height 48 (forms) |
| Chips and tags | radius 50px, padding 10×13, white on colour |
| Cards | 28px (pricing card), 20px (getstanley `--radius-card`), 16px (`--radius-rung-card`), 12px (admin) |
| Large surfaces | 28–36px (`--radius-2xl`, `--radius-3xl`) |
| Inputs | radius 10–12px, 1px `--line` border, 48px tall |
| Bubble badge | A circle in `#7e72ff` with a 3–4px lighter ring (`#aaa7ff`), a glossy 3D object inside and a small uppercase white label curving along the bottom; sits on the purple surface and overlaps the card next to it |
| Progress | 5px bar, radius 12, `#6355ff` fill on a light track |
| Hero edge | The purple hero ends in a slanted edge, low on the left and high on the right |

## Elevation

| Name | Recipe |
|---|---|
| `--card-shadow` | `0 1px 2px #1a14660f, 0 12px 24px -10px #2a1f9926, 0 32px 56px -24px #2a1f9933` (violet, long, soft) |
| `--sh` | `0 2px 7px #6355ff0a, 0 14px 28px -10px #4d3df220` |
| Purple button | `0 12px 28px rgba(99,85,255,.18)` |
| Navy trial button | `0 40px 40px rgba(0,0,0,.1)` |
| Store card | `0 5px 15px rgba(0,0,0,.15)` |
| `--stan-box-shadow` | `0px 15px 50px rgba(0,29,109,.07)` |

## Motion

| What | Stan's values |
|---|---|
| Standard transition | 0.3s, `cubic-bezier(.215,.61,.355,1)` (`--s-transition-easing`, ease-out-cubic) |
| Overshoot ("pop") | `cubic-bezier(.34,1.56,.64,1)` (`--sx-pop`); 0.3–0.55s on selected cards, icons and chevrons |
| Press (stores) | `scale(.98)` over 0.18s, `cubic-bezier(.2,.8,.2,1)`; Tailwind `active:scale-97` also used |
| Tap pulse | `s-scale`: 1 → 1.04 → 1 over 0.15s, `cubic-bezier(.25,.8,.25,1)` |
| Selection nudge | `plan-nudge`: scale .96 → 1 over 0.5s with the pop curve |
| Hover lift | `translateY(-1px…-3px)` and a deeper violet shadow |
| Float | `hx-float`: −7px and back over 7s, ease-in-out, forever (cards in the hero) |
| Pulse ring | `kf-pulse`: two violet rings breathing out over 2.4s |
| Strong ease-out | `cubic-bezier(.23,1,.32,1)` (getstanley.ai `--ease-out`, stores `--ease-out-strong`) |
| Reveal | opacity and transform, 0.3–0.5s ease, as a section scrolls in |
| Progress | width 0.3s ease-in-out |

## Icons

- **Bubble badges** carry identity: a purple circle, a lighter ring, a glossy object (calendar, mortarboard, download
  arrow on a yellow coin) and an uppercase label.
- **Feature icons** ("Meet Stanley"): a white glyph on a purple rounded square, about 8px radius.
- **Social icons**: filled glyphs, white on navy circles (footer) or grey on white (stores).
- **Stan's iOS app** tab bar: simple glyphs, white on purple.
- **Integrations**: brand logos in white circles with a soft shadow, chained by a dotted line.

Rounded, filled and friendly; never thin outlines on their own. For Stan CONNECT this maps to Phosphor in `fill` and
`duotone` weights (white with a mint, yellow or purple second colour), `bold` for small UI glyphs, and our own SVG
bubble badges where an icon carries identity.

## Patterns worth copying

1. **Purple surface, heavy white headline, mint pill with an arrow** (`stan-home-hero.webp`). The page's one primary
   action is mint with navy text, and it is the loudest thing on screen.
2. **Creator card** (`stan-creator-cards.jpg`): a photo filling a radius-20 card, name in PJS 700 white over a bottom
   shade, handle at 60% white, platform glyph and follower count, and a white pill with an emoji and their niche. Their
   store overlaps the card's edge.
3. **Tilted, overlapping cards** (`stan-home-hero.webp`, `getstanley-hero.jpg`): a card tilted about 3–8°, overlapping
   another, with a long soft shadow. The hero's cards are skewed with perspective; getstanley's tweet card sits at about
   +3° and its photo at about −4°.
4. **Bubble badges** around the product (`stan-zero-fees-bubbles.jpg`).
5. **The hand-drawn yellow mark**: a ring around "0%", a swoosh under "anyone" (`stan-mission-mobile.jpg`).
6. **Highlighter** behind a key word (`getstanley-hero.jpg`): a rounded lavender block.
7. **Price list** (`stan-simpler-solution.jpg`): emoji, bold label, small grey "Replaces …" line, figure on the right,
   a struck-through total and a navy pill.
8. **Stats** in Stan's app (`stan-ios-app-store-shots.jpg`): small grey label over a big navy figure, a mint up-badge.
9. **Initials tiles** in Stan Community: pastel squares (lavender, mint) with dark initials.
10. **Form flow** (`stan-signup-mobile.jpg`): a short progress bar on top, a 32px heading with one emoji, a muted
    subtitle, 48px fields with a leading glyph, a full-width purple pill.
11. **Mobile top bar** (`stan-mission-mobile.jpg`): solid purple, white logo, no line under it.
