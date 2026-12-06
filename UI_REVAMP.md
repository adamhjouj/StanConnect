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
| Meet tab | Two shadows at 0.16 to 0.18 opacity (Shadowboxing) | Shadows at 0.08. (main reordered the tab itself; that order is kept) |
| Feed | `weight="bold"` on seven labels, a "more" ellipsis that actually opened a page | Semibold; a chevron |
| Inspo Group sheet | Closed only by an X (X-Button Sheet) | Grabber added; swipe down already worked. X kept for VoiceOver and Android |
| Onboarding | Steps swapped with a hard cut | Each step rises 8pt and fades in, 220ms. Reduce Motion keeps only the fade |
| Stanley chat | Messages popped in | A new message rises in; history on arrival does not animate |
| Borders (Connectly bubble, Meet times, Placement cards, map legend and controls) | 1px outlines | Hairlines |

Motion rule used throughout: animate only what is rare or a direct answer to a touch. No staggered list entrances, nothing that replays every visit.

## Second pass: screen by screen

The first pass (the audit above) changed tokens and parts, so the screens still looked the same. This pass redesigned each
screen's layout, type and composition, and was checked in the iOS Simulator (iPhone 18 Pro, iOS 27.2) in preview mode
(`EXPO_PUBLIC_PREVIEW=1`), with demo mode (`EXPO_PUBLIC_DEMO=1`) for Welcome and onboarding. Before and after screenshots
are in `docs/ui-revamp/before/` and `docs/ui-revamp/after/`, under the same file name.

### Shared

- **Tab roots** (Feed, Groups, Meet) use iOS large titles in the brand face, collapsing into the bar on scroll, with their
  actions in the native toolbar instead of a hand-rolled header. `src/circle/TabPage.tsx` holds the page, a segmented
  control, and pull to refresh, which replaces the refresh buttons. Test mode is a small badge under the title.
- **Type scale** in `src/ui/theme.ts`: large title, title, section, figure and overline. Body text has iOS line heights
  (`src/native/global.css`).
- **Fields** are filled rather than outlined, so a field no longer looks like a secondary button. Secondary buttons are
  indigo-tinted pills.
- **Avatars** with no photo show initials in the brand face on the indigo tint, at any size.
- **Cards** have no outline: grouped content sits on white with rounded corners, and lists use hairlines that start at the text.
- The Meet tab no longer shows a 0 badge.

### Screens

| Screen | Files | What changed |
|---|---|---|
| Feed (`feed`) | `MemberTabs.tsx` | Large title with new group, search, messages and notifications in the toolbar. A row of group faces with an indigo ring on groups that posted in the last two days. Stanley as a pinned conversation. A coffee card leading to rounds. Each post now opens with the creator, when they posted and how many posts this week, over a video cover built from their picture in indigo duotone with the post's first line as the title, and Stanley's note signed with his face |
| Feed post, Messages, Notifications, Search, New group (`feed-post`, `messages`, `notifications`, `search`, `new-group`) | `MemberTabs.tsx`, `StanleyChat.tsx`, `InstagramVideo.tsx` | White pushed pages. Message rows with a 50pt face, unread badge on its shoulder, and a hairline that starts at the text. Notifications split into New and Earlier. Search is a filled iOS search capsule. New group leads with a mark and lists other groups with Join pills |
| Match and Stanley chats (`match-chat`, `stanley-chat`) | `MemberTabs.tsx` | Rebuilt as message threads: bubbles with tails, runs grouped, time stamps after a 30-minute gap, a capsule composer whose send arrow fills when there is text, and the composer docked to the keyboard (it used to slide off screen). Stanley's thread opens on his face and signs his replies with it |
| Groups (`groups`) | `MemberTabs.tsx` | A two-column grid of group tiles: the creator's picture blurred into an indigo duotone cover, their face in a white ring, a New badge with the age of the last post, and Home on your own group. Joining opens inline from the toolbar's plus |
| Group sheet and leaderboard (`group-sheet`, `leaderboard`, `leaderboard-posts`) | `MemberTabs.tsx` | The sheet opens on the creator: a large face, handle, what they're known for, a Creator profile link, and a Home chip. Videos and Leaderboard are a segmented control. The leaderboard ranks with tabular figures, #1 in indigo, and your own row shaded |
| Meet (`meet`, `meet-plan`, `meet-spots`, `meet-pitch`) | `Meet.tsx`, `Connectly.tsx` | Large title. Connectly speaks in a chat bubble from the Stan mark instead of an animated cartoon. A planned meetup is a dark ticket with the spot's photo, "You're meeting …", date, place and Open in Maps. Planning is two numbered steps (calendar, then where you're coming from). Suggestions and requests are sections with a person row and two buttons; spot cards vote with round white buttons |
| Meet reveal (`meet-reveal`, `meet-reveal-arrival`) | `MeetReveal.tsx`, `StanConnect.tsx` | Your face and your match's fly in from either side and meet, which lights the screen with a ring and a burst of dots. This replaces the four-point stars that collided and the stars that kept twinkling. The spot lands as a ticket: photo, overline, name in the brand face instead of the italic serif, address, a perforation, and who picked it |
| Profile (`profile`, `profile-edit`, `profile-edit-stanley`, `advanced-sheet`) | `Member.tsx`, `ProfileMenu.ios.tsx`, `Kit.native.tsx` | The holo card on a dark stage with an indigo glow and a halo behind the card, under a light CONNECT title. Edit profile uses the calmer kit. The Advanced sheet no longer runs off the side of the screen |
| Onboarding (`onboarding-contacts`, `onboarding-choose-contacts`, `onboarding-inspirations`) | `Onboarding.tsx`, `Placement.tsx`, `app/(member)/_layout.tsx` | The CONNECT bar gives way to the step menu and a row of progress bars. Each step leads with a mark, a 32pt brand-face title and its question, and keeps its buttons at the bottom of the screen. The contact list's privacy note becomes fine print under the list. The creator picker drops the Onboarding label, uses a filled search field and an outline-free list, and stacks the count, Continue and Skip for now at the bottom |
| Welcome (`welcome`) | `Welcome.tsx`, `GlobeGlow.tsx` | The globe sits in a soft pool of indigo light. The rest of Welcome was already the strongest screen and is kept |
| Sign in (`sign-in`) | `Shell.native.tsx` | The sheet opens with the Stan mark and the small round close button the other sheets use, over the filled field and a full-width button |
| Network (`network`) | `Screen.tsx`, `MemberTabs.tsx` | The globe sits in the same light as on Welcome; the list header takes the section style |
| Group page, This round, Connections, Member (`circle`, `rounds`, `connections`, `member`) | `Member.tsx` | The group page puts the round in one row with a calendar mark and lists creators as an inset list (face, name, how they joined, niches in one indigo line) instead of a tall card each. An empty round page shows the centred empty state. Invitations show what's available as a figure over a bar of used, reserved and available. A member's page opens like a contact card: large face, name, city and stage, a pill for a reported meeting, and Can share and Interested in as a grouped list |
| Error page (`error-page`) | `Kit.native.tsx` | The shared empty state: unboxed, centred, a large indigo mark and a brand-face title |

Motion added in this pass: new chat messages rise in; the reveal described above. Nothing staggers, and Reduce Motion
skips both.

## Left alone on purpose

- The globe scene's colours, shared with the Network tab's 3D scene.
- PlusJakartaSans 800 for titles and figures: it is the brand face.
- The section links row (Circle, This round, Connections, Profile, Curator) still sits under the bar on pushed pages.
  Connections and Curator have no other way in, so removing it needs a navigation decision.
- Labels the Maestro demo flow (`.maestro/demo.yaml`) taps or asserts are unchanged.

## Not verified

- The match page (`/matches/:id`) and Inbox have no preview data ("This isn't available in preview mode"), so they were
  not seen. They use the shared kit, so they changed with it, but their layouts were not redesigned.
- The email sign-in sheet was seen with preview and demo mode both off. Sending a code needs the API, so only its first
  state (the email field) was seen.
- The full Maestro demo was not run end to end. Its onboarding and network steps were walked by hand in demo mode.
- Needs a native rebuild, so not done: haptics, splash screen colour, dark mode.
- In this Simulator build the keychain is unavailable, so Reset onboarding fails and the Network tab says saved contacts
  couldn't be loaded. Those messages come from the build, not the redesign.
