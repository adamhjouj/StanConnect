# UI revamp: audit and direction

Branch `ui-revamp`. JS only, so the existing dev build loads it from Metro with no native rebuild.

## Direction

> The fourth pass (below) replaces this direction where they conflict: the app is now on Stan's own colours, type,
> shapes, icons and motion, from `docs/ui-revamp/STAN_SYSTEM.md`.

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

## Fourth pass: a Stan product

Brief: `docs/ui-revamp/BRIEF-4.md`. It replaces the direction above where they conflict: the app is no longer a quiet
indigo iOS app with three rich moments, but a member of Stan's family, on Stan's colours, type, shapes, icons and motion.
The source for every value is `docs/ui-revamp/STAN_SYSTEM.md`, read from Stan's own CSS and pages (stan.store, the admin
sign-up, a public creator store, Our Mission, the blog, getstanley.ai, and the App Store screenshots of Stan's two apps).
Screens before this pass are in `docs/ui-revamp/pass4/before/`, after in `pass4/after/`, motion in `pass4/motion/`.

### System

- **Tokens.** `src/ui/theme.ts` and `src/native/global.css` were rebuilt from STAN_SYSTEM.md; each colour names its Stan
  source. Stan's purple (#6355ff) with the admin's 50–950 scale, Stan's navy text (#131f60), the grey section page
  (#f2f4f8) under white cards, the mint call to action (#30ffb4 on navy), cream, gold, sky and coral secondaries, Stan's
  card/brand/on-colour shadows, the gloss gradient, radii and a type scale. Pass 3's per-tab washes are gone.
- **Type.** Plus Jakarta Sans, Stan's face, in 400, 500, 600, 700, 800 and the 800 italic, through expo-font from the
  package already installed. Every native text style names a family, paragraphs included (getstanley.ai sets its whole
  page in it), so nothing falls back to SF Pro. A headline may set one word in the italic, as Stan's hero does
  (`emphasise('Who *inspires* your videos?')`).
- **Icons.** Phosphor (`phosphor-react-native`, plain JS on react-native-svg) through `src/ui/glyphs.tsx`: bold beside
  text, fill for an on state or a glyph on colour, duotone for two Stan colours; four sizes. Stan CONNECT's own glossy
  icons (`src/ui/StanArt.tsx`: podium, ticket, coffee, globe, calendar, pin, chat, spark, crown, group, play, wave) sit in
  bubble badges where identity matters: empty states, Meet's setup, the Feed's coffee card, the leaderboard. Tab icons are
  the filled SF Symbols in both states, tinted Stan's muted and purple.
- **People are our own glyphs** (`UserRound`, `UsersRound` in `glyphs.tsx`, and the `group` art). Phosphor's filled
  people join each head onto its body in one keyhole shape, and Adam read the contacts badge as chef's hats. A person is
  now a solid round head, a clear gap, then shoulders wider than the head; two people overlap, with a gap cut around the
  front one. The Groups tab uses `person.2.fill`, the same two people, where `person.3.fill` ran three bodies into one
  band. Checked at real size on the onboarding contacts step, the globe's faces, Network's People tile and place chips,
  the joined-a-group toast, the profile card and the tab bar.
- **One surface on top.** Every stack draws Stan's purple bar with white titles and a light status bar, and every tab
  root and pushed page opens on a purple band that carries the bar down and ends in the slanted edge of Stan's home hero.
  At rest, pulled and scrolled, bar, status bar and page are one surface. The Network tab's globe sits on the same purple.
- **One kit** (`src/ui/StanKit.tsx`), which the shared `Kit` now draws through:
  - one press response (sink to 97% on Stan's store curve, spring back on their overshoot; Reduce Motion dims);
  - one button: Stan's pill, mint with an arrow for the loudest action, then purple, white, soft, ghost, on-colour and
    danger; `inline` centres it on a row;
  - one card (white, cream, tint, brand, navy, mint, gold; Stan's shadow; optional tilt);
  - one avatar (photo or initials in Stan Community's tints, optional ring) and a face pile;
  - one row, one section header, one sheet header, one chip, one bubble badge, a coin, Stan's highlighter and hand-drawn
    ring and underline, a stat and a count-up number;
  - one entrance for cards landing (`landIn`: up 14 and from 94% on Stan's overshoot), and `landInAfter(delay)` for the
    first cards of a list;
  - one count-up (`CountUp`): with an `id` it counts the first time a figure is seen in a session and then just shows it
    (the frequency rule); without one it counts each time, for a moment that is itself rare. Alive's second copy is gone;
  - one empty state (`Empty`): Stanley for a screen, or `art` for a glossy badge inside a panel;
  - two round buttons, on purpose: the kit's for surfaces of ours, and a glass one (`MemberTabs` `RoundButton`) for the
    bars we draw ourselves (a chat, the Profile stage), so it matches the system's glass buttons on every other bar.

### One profile card

Every tap on a person opens the same card (`src/circle/Profile.tsx`), built like the creator cards on Stan's home page:
their photo filling the top (or their initials on the purple gloss), name, handle, a tag and their city; what they make,
real numbers counting up, where they stand, who you are both inspired by on a tilted cream sticker, their links, and one
mint action. It grows out of the tap with Stan's overshoot and a small untilt, drags down to close and goes back into the
tap; Reduce Motion fades it.

Opens from: the globe (replacing its own sheet), the group leaderboard (replacing the expanding row), a post's author on
the Feed and in groups, the circle directory, a match's partner, the person in a chat's bar, the creator at the top of a
group's sheet, Other Inspo Groups, and every face in Meet (pitches, the ticket, planning, people in your circle).

### Screens

- **Meet** (redone with the unslop process; audit first). The audit found grey hairlines cutting the page into a settings
  list, a grey intro repeating the title, the system font at 600 everywhere, 37 raw colours from no palette, icons in
  tinted circles, a purple primary where Stan's is mint, an indigo cover on the pitch video, Liquid Glass on a white page
  and grey shadows. Rebuilt in the brief's order:
  - Connectly speaks from the purple band in a white bubble, over three bubble badges that count up (want to meet,
    planning, coming up).
  - The next meetup is a white Stan ticket laid over the band's slanted edge and turned a little: the spot's photo, how
    soon in mint, when and where, a perforation, and the person with a mint Maps button.
  - Pitches are Stan cards: the pitch video on Stan's gloss with the person's face and a white play button, Connectly's
    collab ideas on cream tiles numbered on yellow coins, a wide mint Want to meet beside a quiet Not now. They land on
    Stan's overshoot.
  - Planning: setup steps on a cream card with the glossy calendar and pin; spot cards in Stan's colours with a white
    chip, mint and coral stamps, a tilted card waiting under them, white vote buttons and a glossy purple heart; the time
    ranker is a cream card with Stan's pills and coins; the suggest field is Stan's pill input.
  - Copy uses first names; no raw colours are left.
- **Meet reveal** (kept as a rich moment): now on Stan's purple. White rims on the faces, a mint shock ring, a burst in
  white, mint, yellow and lilac, the spot landing as a tilted white ticket, Open in Maps as the mint pill and Done as a
  white-on-purple pill. Motion: `docs/ui-revamp/pass4/motion/p4-reveal.mp4`.
- **Network.** The bar, status bar and globe sit on Stan's purple down to the feed's white sheet. The globe takes a look:
  white coastlines and rim over lighter purple land, routes in mint and yellow, the mark lit white, a mint radar. The
  white-page look stays the default for onboarding and the website. CONNECT turns white with a ringed mark; the bar's
  buttons are Stan's white circles.
- **Feed.** The first four cards land one after another on Stan's overshoot, once a session and again for a new post.
  Your groups sit on the band as faces ringed in white (mint for a video in the last two days; New group is
  dashed). Stanley talks from a white speech bubble. Coffee this week is a white card with the glossy cup in a gold
  bubble and the mint pill. Section headings are Stan's; a busy group's count is a gold chip; video covers have Stan's
  white play button.
- **Groups.** The lead line moves onto the band in white. Tiles are framed in white with Stan's shadow, turned a little
  either way, and land one after another; Home is a mint chip. "This week" and "Other Inspo Groups" get Stan's section
  headings, and the discover list is a white card. Its Join pills are Stan's soft purple: six mint pills made the
  loudest colour ordinary. (These edits landed inside the merge commits another agent made in this worktree, 7b587d4
  and b2f9028, not in commits of their own.)
- **A group's sheet.** The mint Home chip the tiles use and a soft Instagram pill, centred on one row; an empty Videos tab
  is the glossy play badge, matching its Leaderboard tab.
- **Leaderboard.** Rows and the podium open the profile card. Your place sits in a yellow bubble badge, turned a little,
  and your progress bar is mint.
- **Player card** (kept as a rich moment): its foils and card stocks are rebuilt from Stan's colours (Stan purple, navy,
  deep purple, orchid; prism, aurora, sunset and gold foils from Stan's coral, yellow, mint, sky and lilac), with Stan's
  radius and on-colour shadow. Saved choices still load. The Profile stage is Stan's darkest purple (`brand[950]`) in
  place of an off-palette near-black.
- **Onboarding.** Each step's mark is Stan CONNECT's art in a turned bubble badge (three people for contacts, the
  sparkle for a finished profile); each headline sets one word in the italic; the creator picker's Continue is the mint
  pill, a pick a mint check, the search field Stan's white outlined input; the Network step's Continue is the kit's mint
  pill in place of its own purple button.
- **Messages, Stanley and a chat.** Both composers and Search are Stan's white outlined field, and Send is the mint disc
  with a navy arrow. A chat's bar, the last white bar in the app, is Stan's purple with the person ringed in white;
  tapping them opens their card.
- **New Inspo Group.** The @ sits in a bubble badge and "creator" is set in the italic.
- **Pushed pages** (your group, This round, Connections, Inbox): section pills inset from the edge and the first line
  clear of the band's slant (see below).

### Alignment fixes

Found by eye in the Simulator, screen by screen, before and after each change:

- **Buttons in rows rode high.** The kit's pill aligns itself to the start so it keeps its width in a column, which in a
  row pinned it to the top: Join sat 12 points above its row's centre, and Find a match, Maps, Not now and Ask again rode
  high too. An `inline` button centres on its row. Chips do the same, so the group sheet's row centres its children.
- **Group tiles touched the band.** The grid starts 16 points under the slanted edge.
- **An unreadable pill.** The group sheet's "Creator profile" set white text on Stan's pale tint; it is the kit's soft
  pill.
- **Stanley's row touched the bar** in Messages: 14 points above it.
- **Section pills met the screen's edge** on pushed pages: the selected one touched it. Their inset was a class on the
  scroll view's content container, which didn't apply; it is a style.
- **Text on the slant.** A pushed page's first line sat on the band's slanted edge, which runs deepest on the left where
  text starts: 14 points.
- **A note ran into its card** (3 points apart) in every `Panel`: its `gap-2.5` class didn't apply. Its spacing is a
  style, and every other half-step class in native code (`gap-1.5`, `gap-0.5`, `h-3.5`, `py-2.5`, `size-0.5`) became a
  style with the same value.
- **Search was a 40-point grey capsule** beside 48-point white fields elsewhere: it is Stan's field.
- **Player card figures crowded** ("Building" against "Short video"): 24 to 22 points.
- **The contacts badge read as a cloud**: three overlapping white heads merged at badge size. The art is redrawn so three
  people read, the middle one forward in yellow.

### For the native pass

These need a native rebuild or native code, so they were not done in JS:

- **Stan's display face.** Stan's site sets its biggest headlines in a custom display cut; the closest loadable face is
  Plus Jakarta Sans 800, which is what every title uses (see STAN_SYSTEM.md, Type).
- **The tab bar.** NativeTabs draws the system's Liquid Glass bar; it takes Stan's colours, filled SF Symbols and Plus
  Jakarta Sans labels, but not Stan's own icons or a purple bar. Custom tab images or a JS tab bar would need the tab
  layout rebuilt.
- **Bar buttons on Feed and Groups** are native toolbar items, drawn as the system's glass circles on the purple bar.
  Stan's white circles (used on Network, where the bar is ours) need either a JS header or custom bar button views.
- **Haptics** for presses, votes and the reveal: expo-haptics is not in the installed dev build.
- **Shared-element transitions** from a tapped face into the profile card: Reanimated's shared transitions need a build
  flag. The card grows out of the tap point instead.
- **Splash screen and app icon** in Stan's purple, and **dark mode**: native config.
- **Status bar on sheets**: system sheets keep their own status bar style.
- **The Feed's collapsed title sits left of centre**: its bar has one native button on the left and three on the right,
  and the system lays the title out between them.

### Not verified

- **The Welcome landing and email sign-in.** In this Simulator build the session can't be read from the keychain, so the
  app opens on its offline state (`pass4/after/offline.jpg`) and the landing never loads. Its code already uses Stan's
  patterns (marker swipe, drawn underline, the globe, Instagram's own gradient on its button) and was left as it was,
  apart from one half-step class.
- **An open round and a match page**: test mode has no open round, so This round shows its empty state.
- **Message sides in test mode.** The demo thread puts every message on the left, as the other person's: its authors
  don't match the demo persona's id. That is the demo data, not the layout.
- **Video of the Feed's landing cards**: watched frame by frame in a recording, which was deleted for disk space (the
  disk had under 1 GB free, and Stim would not start for the same reason).
- The keychain message ("Your saved contacts couldn't be loaded") comes from the Simulator build, as before.
- iPad, Android and dark mode were not looked at.

## Adam's fixes after the fourth pass

Before and after shots are in `docs/ui-revamp/pass4/{before,after}/`, under the names given here.

### Every face renders

**Why faces were blank.** The app stored Instagram's photo links: signed CDN URLs that expire within days. Once one
lapsed, the image failed and the face showed nothing better than a pale initials tile. The server only had fresh links
for some creators anyway, because Instagram blocks its public profile page from servers, and test mode's creators have
no links at all.

**The fix, from the root.**

- **`GET /avatars/<handle>`** (`server/avatarImages.ts`) serves a creator's photo by Instagram handle. It looks up a fresh
  link, fetches the photo from Instagram's CDN once and keeps the bytes for a day. It serves them with a long cache and
  answers 404 when Instagram has no photo to give. It's public, like the photo, and sits before the origin check,
  because an image request names no origin. Redirects off Instagram's CDN and anything that isn't an image are refused.
- **`useAvatar`** (`src/ui/avatar.ts`) picks where a face comes from, best first:
  1. the copy saved on the device (`Library/Caches/avatars`, through expo-file-system, which is already installed);
  2. the link we were given;
  3. the API's copy by handle.

  An error moves to the next source. A link that failed is skipped by every other face for the session. A face that
  loads is saved for next time, so it shows at once and survives both an expired link and the API being down (checked:
  with the API stopped, the picker still showed every face).
- **No face is ever blank.** `PersonAvatar` draws the initials first and lays the photo over them when it loads. The
  initials are on a glossy bubble in one of six Stan colours (`faceTone`, picked from the name so a person keeps it
  everywhere), not a pale tile.
- **Everywhere.** One path serves every face:
  - `PersonAvatar`, and through it `FacePile` and Kit's `Avatar`;
  - the creator picker, Groups tiles and their blurred covers, Feed and video covers;
  - the globe's markers (`MapAvatar`, which used a generic person glyph before), the chat bar, the profile card's photo;
  - the HoloCard's own photo, Meet's reveal faces and Stanley's contact lookups.

  A creator's handle is passed wherever it's known. A name is never turned into a handle, because a member called Leon
  is not @leon.
- **No stock faces.** Test mode's made-up people (`src/preview.ts`) wore randomuser.me portraits, and its made-up studios
  wore picsum photos. They are gone: made-up people show their initials. Test mode also limits handle lookups to the real
  creators and the two personas it names (`limitAvatarLookups`), so a made-up handle such as `priya.makes` can never show
  a stranger's photo.

**Shots:** `onboarding-creator-photos`, `onboarding-creator-fallback` (Ali Abdaal, whose photo Instagram won't give,
on his bubble), `network-globe-photos` and `groups-creator-photos`.

**For the phone:** the route ships with the API. Until the hosted API is deployed with it, the phone gets the new initials
bubbles, plus any link that is still fresh.

### Groups set themselves up in the background

Joining no longer waits on Stanley: placement writes the group rows in one call (another session's commit, "Join Inspo
Groups instantly"). The group exists at once and onboarding moves on. Its videos are pulled afterwards; the API waits at
most 1.5 s for them and otherwise reports the group as `pending` while it keeps loading.

What was missing is how a group looks while it fills. Opened then, it showed a small Stanley, a line of grey text and
empty space.

- **The sheet** (`GroupSettingUp`, `src/circle/GroupSetup.tsx`) shows Stanley on his phone inside a slow ring of
  sparkles, titled "Stanley is *setting up* this group". Under him, three steps tick over: joined, pulling the latest
  videos, watching each one and writing what it's about. A line says it fills in by itself. It is one live, busy
  progress element for VoiceOver, and Reduce Motion stills Stanley and the sparkles.
- **The hand-over.** The feed is read again every 6 s while any group is setting up (as it already was). When the videos
  arrive, `Arriving` lands them in, so the card gives way to them rather than blinking out. No refresh is needed.
- **The tile** wears a "Setting up" pill with Stanley's face in place of its latest-video badge.
- **Test mode** now behaves the same way: a group joined in this session is `pending` for 12 s, then ready.

**Shots:** `group-setting-up` (before and after), `group-tile-setting-up`, and `group-set-up` (the same sheet once the
group is ready, untouched; test mode has no videos, so it ends on its empty state).

### The Network shows rough locations, then finds the real ones

**What was wrong.** Anyone whose city wasn't known was put in Toronto: creators Stanley named without a city, and
contacts he was still researching. They piled into one pill there, and zoomed in, the pile fanned into a ring around
Toronto, claiming people were somewhere they weren't. Nothing went back to find the cities.

**Now:**

- **Stanley looks creators' cities up in the background.**
  - `POST /api/me/creator-places` (`server/creatorPlaces.ts`) takes up to 24 handles of creators with no city and asks
    Stanley where each is based, one keyed request per creator.
  - The first read asks him and later reads collect his answer, so nothing new is stored. A creator's whereabouts are
    public, so an answer is kept in memory for everyone.
  - He answers with a city, or with the country or region alone when that is all a public source says, or nothing.
  - The Network asks every 5 s while any creator is unanswered.
- **Three states on the globe** (`whereabouts` in `people.ts`):
  - **A city**, exact, as before.
  - **A country or region**, at its rough centre. The marker has a dashed edge and a slow radar ping behind it. People
    placed roughly group only with each other. Zoomed in, they stay one pill and never fan into a ring.
  - **Nothing yet.** They stay off the globe until Stanley knows something, rather than standing in Toronto.

  You are still in Toronto, the circle's home.
- **Found, they glide.** When a city arrives for someone shown in their country, their marker glides there over 1.6 s,
  lifting and growing a little mid-way, then joins anyone already in that city. A new route arc runs to it. Someone who
  arrives with nothing known before pops in where they are.
- **A note in the globe's bottom-right corner** (`FindingPlaces`) counts the search down: a pin with a radar ring going
  out from it, "Finding 2 locations" and the faces still being found. When the last is found it says "All found" with a
  mint tick, then fades. It counts creators Stanley hasn't answered for and contacts he is still researching, and is a
  polite live region for VoiceOver.
- **The tiles and chips are honest.** "Cities" counts only real cities. A place chip for someone placed roughly names the
  country. Their profile card shows the country until the city is known.
- **Test mode** creators arrive with only their country and are found a few seconds apart.

**Shots:**
- before: `network-locations` and `network-locations-zoomed` (the creator, who is in Nottingham, piled with you in
  Toronto and fanned into a ring);
- after: `network-locations` (rough markers in the US and the UK, the corner note) and `network-locations-found`;
- `network-locations-glide`: four frames of mkbhd gliding from the US's centre to New York.

**Not verified end to end:** Stanley's own answers to the new prompt. The lookup is unit-tested against his request
shapes (`server/creatorPlaces.test.ts`), and test mode shows the client side, but no real lookup has run.

### The globe follows the list as it scrolls

**What was wrong.** Scrolling the Network's list more than 24 points set off a fixed 260 ms animation. The globe's area
was cut to a 112-point strip in the page's layout, so the list's frame resized under the finger and the sheet jumped.
The shrunken globe landed behind the contacts notice, and some frames showed a white band where the globe had been. It
came back only on a pull from the very top.

**Now** (`Screen.tsx`, `StageList.tsx`):

- **The list is a sheet that slides up over the globe's area.** The list fills the screen under the top bar. Its white
  sheet starts below the globe and moves up with your finger.
- **The globe shrinks with the scroll position, frame by frame.**
  - It follows the list's scroll position on the UI thread, sized to fit the purple space left above the sheet.
  - At 112 points it stops shrinking and stays, and the rows go under it.
  - Nothing is laid out again while this happens. The purple behind the globe moves up, and the globe's drawing surface
    keeps its size and is only moved and scaled, so it never goes blank, clips or jumps.
- **It never stops part of the way.** Two native snap points, full size and small, settle a scroll that ends in between.
  Beyond the small size the list scrolls freely.
- **The sheet keeps its rounded top.** Rows that scroll under the small globe pass beneath rounded corners drawn on the
  globe's lower edge, rather than meeting the purple in a hard line.
- **The notes on the globe stay out of the way.**
  - The "Finding locations" note, the notice and the whole-globe button ride down the globe's lower edge and fade in the
    first 40% of the shrink.
  - The contacts notice fades the same way, so nothing sits over the small globe.
- **Getting the globe back.** Tap the small globe, scroll back to the top, tap a row whose person is on the globe, or
  open Connectly. Each scrolls the list back to the top.
- **Pull to refresh still works.** A pull past the top leaves the globe at full size and opens a purple gap under it,
  with the white spinner moved down into it (`progressViewOffset`). A bounce at the bottom shows white, never purple.
- Connectly's updates still replace the globe under the Ask bar. The contacts notice no longer floats over them; the old
  layout cut it off there too.

**Checked** by scrolling the real list in the Simulator and recording it:
- slow and fast scrolls down, back up and past the top;
- a tap on the small globe;
- Connectly opened with updates.

Test mode's feed has 3 rows, which collapses the globe only part of the way. The full collapse was recorded with the
feed padded to 15 rows by a local change that was not committed.

**Shots:**
- before: `network-scroll` (rest, mid-scroll, the shrunken globe behind the notice);
- after: `network-scroll` (the same 3-row feed: as far as it scrolls, at rest, and a pull past the top);
- after: `network-scroll-long` (15 rows: mid-shrink with the notice fading, fully shrunk, rows passing under it).

## The stream viewer (stream.typefloat.com)

Brief: `docs/ui-revamp/BRIEF-5-stream.md`, plus Adam's note to build it from the pass 4 system rather than near it. The
viewer is the page on the projector: Leon's and Parth's phones and Leon's iPad on VDO.Ninja feeds, and Stanley's API
activity. It is now a Stan page in the same family as the app. Screenshots are in `docs/ui-revamp/stream/`.

Adam's follow-up replaced the Beeper chat card with the iPad. Telegram, open on Stanley's chat, is now the third live
feed, so the page no longer signs in to Beeper. Its code, the Matrix SDK and the policy's Beeper address are gone. His
next note turned the iPad to portrait, as tall as the iPhone 17, so the three devices stand side by side as a set.

### System

- **Tokens.** `web/demo-viewer/public/viewer.css` opens with the app's tokens as CSS variables, at the values in
  `src/ui/theme.ts` and `src/native/global.css`, each naming its Stan source:
  - the brand scale 50–950;
  - navy, muted and faint text;
  - the page, soft and line greys;
  - the mint call to action, cream, and danger;
  - mint, gold, silver, iris and primary-dark from `palette`;
  - the gloss stops, the four shadows, the radii and Stan's four curves.

  No colour outside STAN_SYSTEM.md is used. Translucent colours are those tokens with transparency.
- **Type.** Plus Jakarta Sans in 400, 500, 600, 700, 800 and the 800 italic. The build copies the files, with their
  OFL licence, from `@expo-google-fonts/plus-jakarta-sans` 0.4.2, the package the app loads through expo-font, into
  `public/fonts/`. The files are served from the page's own origin, as its content security policy requires.
- **Icons.** Phosphor bold, the app's set: link, full screen, close and arrow. Their paths are copied from
  `phosphor-react-native` 3.0.6 into `public/icons/`, with its MIT licence, and drawn as masks in the text colour. Stan's
  yellow swoosh is the kit's `Scribble` underline path.
- **Stanley's moods** come from his own animations in `assets/stanley/`:
  - waving: inviting you to set up;
  - sleeping: the relay is off;
  - idle: waiting, or caught up;
  - scrolling his phone: a call arrived in the last 12 seconds.

  They are resized to 320 px, which brings them from 9.8 MB to 2 MB. Reduce Motion shows his still render.

### The page

- **Stage.** Stan's purple is the surface, lit from the top with Stan's gloss stops. A faint version of the hero's
  slanted edge runs low on the left and high on the right.
- **Top bar.** Stan's mobile top bar: white logo on purple, no line under it. Set up feeds or Edit feeds is Stan's white
  "Sign Up" pill. Reset demo, Copy viewer link and Full screen are white-on-purple pills with Phosphor glyphs.
- **Story column.**
  - "Watch creators *connect*", in 800 with tight tracking: one italic word on the yellow swoosh.
  - A lead in Stan's light purple.
  - Stanley in a white bubble over a white speech card, turned 1°. The card's title follows his mood ("Hi, I'm Stanley
    👋", "Working on it", "All caught up", "Resting for now", "I can't reach the relay"). Below it are the
    `POST /v1/requests` chip and the status line, which turn mint while he works.
  - A bubble badge on the card's corner counts his API calls up (900 ms, ease-out) and bumps on the pop curve when one
    arrives, while Stanley hops.
- **Phones.** Glossy objects in Stan's colours, both at one scale in millimetres from Apple's body dimensions, as large as
  the stage allows:
  - the iPhone 13 mini is in Stan's silvers, the iPhone 17 in Stan's lavenders;
  - each has its own dark glass border, a sheen across the glass, and Stan's violet shadow thrown long;
  - they are turned −2.5° and +2°.

  Before a feed is live, the screen is the Stan Connect mark on a purple gloss, with three bouncing dots while waiting.
  It fades away as the feed arrives.
- **People.** Each person is a bubble badge on their phone's outer corner: their photo, a white rim, and their name in
  white capitals curving along the bottom, as Stan's CALENDAR and COURSES badges are drawn. The bubble's colour is the
  feed's state, in the kit's bubble tones:
  - purple: no feed;
  - yellow: waiting;
  - mint: live, with two mint rings breathing out over 2.4 s.

  Under each phone, the status is a chip in the same colour, then the name in 800 and the model.
- **iPad.** The third feed, in the column the chat card had, as a glossy object like the phones:
  - an iPad Pro 13″ in portrait, at Apple's proportions: a 215.5 × 281.6 mm body, a 198.6 × 264.8 mm display behind an
    even 8.4 mm border, and concentric corners. Its screen is 3:4, the shape of the iPad's own portrait screen share;
  - the volume buttons on the right edge near the top, the top button on the top edge at the right, and the front
    camera halfway down the right edge, where they sit on the M4 model in portrait;
  - Stan's silvers, the same dark glass, sheen and long violet shadow, turned −1.5°;
  - as tall as the iPhone 17. At its real size it would be almost twice as tall, so it is drawn on the phones' scale at
    the iPhone 17's height. All three take their size from one scale that fits the row: at 1920×1080 the iPhone 17 and
    the iPad are both 692 px tall and the iPad is 530 px wide. The phones are the size they were beside the landscape
    iPad;
  - the same bubble badge, tones, rings, caption and Waiting for setup screen. Its bubble holds Stanley on a white disc,
    labelled IPAD, because he is purple and would vanish on the purple bubble. It sits just inside the iPad's top-right
    corner, rather than hanging off it like the phones', so the volume buttons stay in view. Parth's bubble still hangs
    off his phone towards the iPad, so the iPad stands 9 mm further off to leave it room.
- **Studio.** Stanley's card has a second row for Stanley Studio's latest montage, shown only once the relay has seen a
  `POST /v1/montages`: gold while it works ("Studio · Editing"), mint when ready, red if it failed. Adam's brief asked to
  keep the Studio badge. It had been taken off the page on `main` in 9dfc297, while the relay still reported it, so it
  is back in this smaller form.
- **Empty state.** Before anything is set up, Stanley waves from his card: "Set up the phone and iPad feeds and I'll
  show my research here as it happens", with the page's one mint pill, Set up feeds →.
- **Motion.**
  - The page arrives once: the top bar fades in, the copy and cards land on Stan's overshoot, the phones rise on the
    strong ease-out, and the bubbles pop.
  - Bubbles and Stanley float 7 px over 7 s.
  - When a feed goes live, a mint ring rolls off the phone.
  - Reduce Motion stops all of it and shows numbers at their values.
- **Full screen for the projector.** Only the stage and the logo remain, with the three devices side by side at one
  height. Exit full
  screen shows while the pointer moves, and the pointer and button hide 2.5 s after it stops.
- **Dialog.** Stan's sheet: white, radius 28, a 32 px heading with one italic word ("Set up the *feeds*"), and the round
  close button.
  - Fields are 48 px with Stan's outline and a purple focus ring, and the first field takes focus. The iPad's field
    follows the phones'.
  - Stanley's optional activity key sits on a cream card.
  - The mint pill is the action.
  - Errors use Stan's red on its tint.
- **Reset demo.** Leon's Reset demo (e79d6d0 on `main`) came in when `main` was merged after the iPad change. Its dialog
  is the same Stan sheet, "Reset the *demo*". What is cleared and what is kept sit on a red tint and a mint tint. Reset
  Leon is a red pill, the page's one action that deletes data. Its behaviour, key handling and copy are Leon's.

### Behaviour kept

The following are unchanged:
- VDO.Ninja feed assignment and its link checks, now for three feeds.
- The iframes' `cleanoutput`, `transparent` and `noaudio`, so audio stays muted on the iPad too.
- The viewer link's hash format. It gains `ipad=` after `parth=`; a link without it opens with the iPad waiting for setup.
- Clear feeds.
- The relay's activity polling.
- Every element ID the scripts use, apart from the Beeper card's.

Copy viewer link's note now clears after 4 seconds.

### Checked

Run with `npx wrangler dev --config web/demo-viewer/wrangler.jsonc`, with the real `_headers` content security policy.
- **Activity.** Calls were recorded through the local activity store with a relay key, and read with the viewer's key.
- **Browsers.** Screenshots were taken in headless Camoufox (Firefox):
  - 1920×1080, 1440×900, 1280×800, 1024 and 390 wide;
  - Full screen, which the headless browser draws at 1366×768, before and after the pointer rests;
  - Reduce Motion, emulated.

  1920×1080 was checked again in headless Chromium, in the window and in full screen.
- **Flows.** These were walked in the browser:
  - set up through the form, then clear;
  - a bad link (the error and the red field);
  - a new API call (working, count-up, bump);
  - Copy viewer link (the note lands and clears).

  With the iPad, again in the browser:
  - all three links through the form: the hash carries `ipad=`, and all three frames load with `noaudio=1`;
  - an old two-feed link: both phones wait for their streams and the iPad waits for setup;
  - the same link on two devices, and a bad iPad link, refused with "the iPad" named;
  - a montage accepted and then editing, through the local activity store: the Studio row appears in gold;
  - Reset demo with no key ("Enter the reset key.") and with a key against a local Worker that has no reset secrets,
    which refuses with 503 before reaching Supabase ("The reset didn't go through."). No reset was run.
- **Simulated.** VDO.Ninja's "live" message only comes from its own origin. So the live screenshots set that state by
  script. The phone screens are pass 4 screenshots. The iPad's is a plain portrait chat drawn for the test, not
  Telegram.

**Fixed while checking:**
- Each phone's long shadow fell across its caption, greying the name; the caption now sits above it.
- Leon's bubble ran off the left edge at 1024 px.
- The story column spread apart at 1024 px and aligned right on a phone.
- With the iPad: its bubble's rings widened the page at 1024 px, and on a phone the top bar's three buttons stretched it
  to 493 px. The page now clips sideways and the buttons wrap.
- In portrait, the iPad's bubble at the top-right corner hid its volume buttons. It moved just inside the corner.
- Parth's bubble came within 6 px of the iPad at laptop sizes; the iPad now stands 9 mm off, 12 px or more at every size
  checked (1280×800 to 1920×1080).

**The pass 4 test.** Put beside `reference/stan-home-hero.webp` and the finished app's Feed (`stream/three-way.jpg`), the
viewer reads as the same company. The three share:
- the purple surface, the heavy white headline with one italic word, and the mint pill with an arrow;
- bubble badges with curved white capitals around a tilted phone;
- white cards with Stan's violet shadows.

The differences:
- Stan's bubbles hold glossy 3D objects, where the viewer's hold faces and a number.
- Once the feeds are live, mint is in the live badges rather than a pill, because the page has no action left to push.

**Not verified:**
- A real VDO.Ninja stream, from the phones or the iPad.
- Telegram on the iPad: how large its text needs to be to read on the projector.
- The projector itself.
- Chrome on the presentation laptop, beyond headless Chromium at 1920×1080.

## Left alone on purpose

- The globe's white-page look, kept for onboarding and the website; the Network tab draws it in the purple look.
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
