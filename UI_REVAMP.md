# UI revamp: audit and direction

Branch `ui-revamp`. JS only, so the existing dev build loads it from Metro with no native rebuild.

## Direction

- **Product.** Stan CONNECT puts creators into small groups around the creators who inspire them, and gets them to meet.
- **Character.** Warm, confident, a little playful.
- **World.** Stan's own: the indigo of the app icon, and Stanley, the periwinkle orb in a glass dome.
- **Moments.** The globe, the holo player card and the Meet reveal. These keep their colour and depth. Everything else is quiet.
- **Signature.** Stanley's real face marks anything Stanley did (chat, suggestions, "thinking" states). Nothing else gets a mascot or an AI glyph.

Colour: one accent (`#4f56f6`, Stan indigo, 4.5:1 on white and under white text), one ink (`#191635`), three text roles, one tint. All of it lives in `src/ui/theme.ts` and `src/native/global.css`.

## Audit, section by section

Tells are named after the Expo design-system skill's native-slop list.

| Section | What looked generated | What it is now |
|---|---|---|
| Colour, everywhere | 173 hand-typed hexes across 30 files: four near-identical purples, six greys, several inks (Dark-Mode Amnesia, no system) | One token file. Every native screen reads `stan.*` |
| Cards (`Panel`, `Block`) | Every section in a white card with a 1px grey outline, title inside the card (Everything's a Card, Wireframe Borders) | Section title and description sit on the page; the card holds only content, with a hairline edge. No card when there is nothing to hold |
| Loading | Centred spinner between every state (Spinner Blink) | Three skeleton rows shaped like the list that is coming |
| Empty states | Boxed card with a grey icon | Unboxed, centred, icon on an indigo wash |
| Pushed pages (Circle, Rounds, Match, Connections, Profile pages, Inbox) | Hand-rolled header: logo lockup, custom back button, title as body text (Hand-Rolled Header) | The system navigation bar: real title, back chevron, edge swipe back, scroll-to-top. The page heading names the bar |
| Disclosures | Two icons swapped on toggle | One chevron that rotates, 180ms ease-out |
| Stanley | A code-drawn robot head with antenna and magnifying glass that looked nothing like Stan's Stanley | The real render, cropped to his dome. He floats while he works; the speech bubble lost its drawn tail and outline |
| AI markers | Sparkle icon on collab ideas, "It's set", Suggested, Ask Connectly, the map's Connectly button and both map notices, plus a sparkle on the Welcome tagline | Numbers on the ideas, a map pin on the confirmed spot, Stanley's face on his suggestions, a search glyph on Ask, an info glyph on notices. No sparkles left in the native app |
| Welcome | Tagline mixed four type treatments in three lines: marker chip, sparkle, serif italic, bold | Marker swipe and the drawn underline stay (they are the brand's hand). Serif italic, bold run and sparkle are gone |
| Meet tab | The Montage style setting sat above the people waiting on an answer. Two shadows at 0.16 to 0.18 opacity (Shadowboxing) | Ordered by what needs you: requests, plans, people to ask, then the setting. Shadows at 0.08 |
| Feed | `weight="bold"` on seven labels, a "more" ellipsis that actually opened a page | Semibold; a chevron |
| Inspo Group sheet | Closed only by an X (X-Button Sheet) | Grabber added; swipe down already worked. X kept for VoiceOver and Android |
| Onboarding | Steps swapped with a hard cut | Each step rises 8pt and fades in, 220ms. Reduce Motion keeps only the fade |
| Stanley chat | Messages popped in | A new message rises in; history on arrival does not animate |
| Borders (Connectly bubble, Meet times, Placement cards, map legend and controls) | 1px outlines | Hairlines |

Motion rule used throughout: animate only what is rare or a direct answer to a touch. No staggered list entrances, nothing that replays every visit.

## Left alone on purpose

- The globe, holo card and Meet reveal: these are the moments.
- PlusJakartaSans 800 for titles and figures: it is the brand face.
- The section links row (Circle, This round, Connections, Profile, Curator) still sits under the bar on pushed pages. Connections and Curator have no other way in, so removing it needs a navigation decision.

## Not verified

- Nothing here has been seen on a device or simulator (this Mac has no Xcode). Checked by typecheck, lint and tests only. First things to look at on the phone: the nav bar on pushed pages, Stanley's crop, and the Meet tab order.
- Needs a native rebuild, so not done: haptics, splash screen colour, dark mode.
