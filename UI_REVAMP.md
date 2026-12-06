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

## Third pass: adding life

After using the second pass, Adam's verdict was that the app "still feels bland", with "too much blank white", and is "not fun
nor engaging nor interactive". This pass keeps the layouts and adds colour, real data, motion and feedback. Only the
leaderboard was rebuilt. Before and after screenshots are in `docs/ui-revamp/life/before/` and
`docs/ui-revamp/life/after/`, and short Simulator recordings are in `docs/ui-revamp/life/motion/`.

### Palette: where each colour comes from

`palette` in `src/ui/theme.ts` adds Stan's secondary colours. Every value is taken from Stan's own products:

| Tokens | Source | Used for |
|---|---|---|
| `iconFrom` #6d55ff, `iconTo` #3e69ff | The app icon's gradient, `assets/stan-connect-icon.svg` | Your place on the leaderboard |
| `primary`, `primaryLight`, `primarySoft`, `primaryDark` | stan.store's `--stan-primary-*` tokens | The people tile, the post tile, ink on sky |
| `mint`, `mintSoft`, `mintLight`, `mintDark` | stan.store's `--stan-positive-*` | Up a place, cheers, meetups, the countdown chip, Meet's wash |
| `gold`, `goldSoft`, `goldLight` | stan.store's `--stan-yellow-*` | First place, the crown, standing cards, XP chips |
| `flame`, `flameSoft`, `flameLight` | stan.store's `--stan-orange-*` | Third place, one creator hue |
| `coral`, `coralLight` | stan.store's `--stan-negative-*` | Down a place |
| `sky`, `skyLight`, `skyFaint` | stan.store's `--stan-cerulean`/blue tokens | The cities tile, "New" on the board, Groups' wash |
| `orchid`, `orchidLight` | stan.store's `--stan-purple-*` | Avatar tone, creator hue |
| `navy` | stan.store's `--stan-text-dark` | Figures, the deep end of covers |
| `silver`, `silverLight` | stan.store's `--stan-gray-dark` and light gray | Second place, bar tracks |
| `iris100`–`iris700`, `paper` | getstanley.ai's `--iris-*` and `--bg` | Feed's wash, avatar tone, bars; the page colour |
| `stanley`, `dome`, `eyes` | Sampled from Stanley's render and gifs | Reserved for Stanley illustration |
| `chart` | getstanley.ai's `--chart-*` order | Series that need telling apart |
| `lift` | stan.store's card shadow, violet-tinted | Floating notes, badges |

Two helpers spread the palette without inventing colours. `personTone(name)` gives everyone without a photo one of four
tints (iris, mint, orchid, sky) with its own dark shade for the initials, the same on every screen. `creatorHue(handle)`
gives each creator one of five strong colours for their video covers and group tiles. Gold, silver and flame stay free
for the medals.

### Globe: the choppiness

- **Cause.** The globe drew from `setInterval(draw, 1000 / 30)` on the JS thread. On an iPhone 13 mini, frames arrived
  39 to 43ms apart on average, with gaps up to 65ms: under 30fps and uneven. The avatar markers take their positions
  from the same frames, so they jumped too.
- **Not the cause.** The per-frame work is small. Drawing the scene takes about 1.7ms, and placing the markers
  (projecting each cluster into a shared value the UI thread reads) takes about 0.35ms. Markers re-render only when the
  clusters change, not per frame.
- **Fix.** The globe now draws from `requestAnimationFrame`, one frame per display refresh. On the same phone, frames
  arrive every 16.7ms, the worst 16.8ms. The tab's globe still pauses when the tab is hidden or the app is in the background.
- **Simulator.** The Simulator's emulated GL takes about 115ms a frame for this scene, so smoothness can only be judged
  on a phone.
- **Clipping.** The globe's layer is now clipped, so avatars a zoom pushes off it no longer float over the status bar.

### Screens

| Screen (files in `life/`) | Files | What changed |
|---|---|---|
| Network (`network`, `network-fly`, `network-person`; motion `network-fly.mp4`) | `NetworkPulse.tsx`, `MemberTabs.tsx`, `Screen.tsx`, `people.ts` | Under the globe, three tinted tiles count the people on your globe, the cities they're in and what happened this week. They count up the first time they're seen in a session. A row of place chips follows, biggest first, each with the faces of who's there. Tapping one flies the globe to that city; Everywhere brings the whole globe back, and the chip for the place on screen is filled. A Latest overline heads the activity |
| Leaderboard (`leaderboard`, `leaderboard-detail`, `leaderboard-climb`; motion `leaderboard-open.mp4`, `leaderboard-climb.mp4`) | `Leaderboard.tsx`, `MemberTabs.tsx` | Rebuilt. Your place is pinned on the icon gradient: rank, the gap to the person above, what would pass them ("Two posts today put you ahead"), a bar towards their XP and when the week resets. The top three stand on a podium: faces ringed in gold, silver and flame, a crown on first, blocks that rise and XP that counts up on first view. Everyone else gets a bar against the leader, and your row is tinted. Arrows show who moved since this phone last showed the board: mint up, coral down, sky for new. Tapping anyone opens their week, with posts against meetups as a split bar, the XP from each and the gaps either side. How XP is earned is two tiles instead of a paragraph. A post or check-in that lifts you up the board brings a cheer ("You're 2nd now. Up from 3rd.") |
| Feed (`feed`, `feed-stream`, `feed-end`) | `MemberTabs.tsx`, `FeedCards.tsx`, `InstagramVideo.tsx` | Members' posts in your groups run between the videos: who, where, when, the text in a bubble of the author's colour, the XP it earned and Reply in the group. A gold card under Coffee gives your place in your home group's week and opens its leaderboard. Each creator's covers take their own Stan colour instead of all being indigo. The Feed ends with Stanley waving, "You're all caught up", and a way to find another group |
| Groups (`groups`, `groups-join`, `groups-longpress`; motion `groups-join.mp4`) | `MemberTabs.tsx` | The empty paper under the tiles now holds This week, one standing card per group, and Other Inspo Groups, each a tap from joining. Joining brings a cheer. Tiles take their creator's colour. Long-pressing a tile opens an action sheet: Videos, Leaderboard, Creator profile, and Leave for groups other than your home group |
| Meet (`meet`) | `Meet.tsx` | The Up next ticket says how soon in a mint chip: In 3 days, Tomorrow, Today, In 20 min, Happening now |
| Empty and error states (`empty-state`) | `Kit.native.tsx`, `StanleyMood.tsx` | Stanley holds the space: asleep when there's nothing yet, idle when a page couldn't load or wasn't found. The screen's icon stays as a badge pinned to him |
| Stanley at work | `Stanley.tsx` | While populating a group or placing contacts, Stanley scrolls his phone instead of a still face bobbing |
| Everyone without a photo | `Kit.native.tsx`, `theme.ts` | Initials avatars take their person's tint instead of all being indigo on pale indigo |

### Motion, exactly

Frequent touches get feedback in under 200ms; big motion is kept for rare moments; nothing staggers on every visit.

- **Count-ups** (Network tiles, podium XP): 0 to the value over 900ms, easing out, the first time each number is seen in
  a session. Later visits and later changes show the number directly. Screen readers hear the final value.
- **Bars** (leaderboard rows, your progress): grow from the left over 900ms on first view, 60ms apart down the list,
  once a session. On the UI thread.
- **Podium**: the blocks rise over 700ms on first view, first place first, then second at 120ms and third at 220ms.
- **Detail** under a tapped row: fades up 8 points over 220ms.
- **Place chips**: the globe flies to the city at its own pace (the existing focus animation).
- **Cheers** (a new rank, a group joined): a mint note settles in over 220ms, stays 3.5s, fades out over 200ms, with one
  burst of 22 bits in mint, gold, iris, sky and flame flying out and falling over 1.1s.
- **Stanley**: his own gifs, waving at the Feed's end, asleep in empty states, idle in error states, scrolling his phone
  while he works.
- **Presses**: everything tappable answers on touch: buttons sink 3%, rows tint, links and chips dim. A press audit
  found four controls with no pressed state (unselected segments, a video's two links, Read more) and gave them one.
- **Reduce Motion**: numbers and bars appear at their values, blocks stand at full height, bursts don't fire, Stanley is
  his still render, and notes fade without moving.

### Real data where the space was empty

- Network: counts of people, cities and this week's activity, and the places themselves, all from the people already on
  the globe and the activity feed.
- Feed and Groups: your standing in each group and members' posts, from the group leaderboards the app already reads.
  The Feed reads each group's board once and shares it between the posts and the standing card.
- Groups: the discover list that was only inside the join panel.
- Meet: how soon the next meetup is.

### Alignment fixes

The large title sits 16 points from the screen's edge. These didn't line up with it:

1. Feed: the Test mode badge, Stanley row, Coffee and standing cards, section title, and loading and error states were at 20.
2. Feed: the group rail's first ring was at 18.
3. Feed: each video's creator row and Stanley's take were inset 4 more than the cover under them.
4. Groups: the lead line and the loading, error and feedback states were at 20.
5. Meet: the lead line and each section were at 20, beside a ticket at 16.
6. Leaderboard: rows started 12 in from the podium and tiles; their content now lines up, and your row's tint reaches past it.
7. Feed posts: the bubble and reply link now start under the name (50), not 4 past it.
8. Orphans: multi-line text that could end on one word (group descriptions, feed rows, Stanley's takes, post bubbles,
   empty states, leads, leaderboard details) uses iOS's push-out line breaking. "Short documentaries about / makers"
   now wraps as "Short documentaries / about makers".
9. The large title had stopped folding into the bar on Feed, Groups and Meet when they got their washes. The wash sat in a
   view before the list, and iOS only collapses a large title when the list is the page's first view. The wash now rides
   inside the list.

### Preview data

`src/preview.ts` changed so this could be shown. The preview board's XP adds up (10 a post, 50 a meetup), its week ends at
a fixed time so movement survives a relaunch, and your preview posts count, so two posts carry you past Jules. Movement
arrows appear when the board differs from the one this Simulator last showed.

### Not done, and why

- **Haptics**: expo-haptics isn't in the installed dev build, and @expo/ui 58.1 has no sensory feedback. A celebration is
  visual only.
- **Shared-element transitions**: Reanimated 4 needs its shared-transition static feature flag, which is build
  configuration. Opening a group from a tile is the system sheet's slide.
- **Streaks**: there is no streak data. **Who's new nearby**: people on the web carry no date they joined. Neither was
  faked.
- **Globe while a person is focused**: the same frame loop runs then, but its timing was only measured while spinning, on
  the 13 mini. Focus wasn't measured on its own.
- **Bundle size**: the four Stanley gifs add about 9MB to the app. React Native decodes their frames on demand into a
  bounded buffer, so they don't sit decoded in memory.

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
