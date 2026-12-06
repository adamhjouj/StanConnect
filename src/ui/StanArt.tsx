import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import { shoulders } from './glyphs';
import { brand, palette, stan } from './theme';

/**
 * Stan CONNECT's own icons: small glossy objects drawn in Stan's colours, for the places that carry identity (empty
 * states, section badges, the leaderboard, Meet). They sit inside a `BubbleBadge`, as Stan's hero puts a calendar, a
 * mortarboard and a download coin inside theirs. Each is drawn on a 64-point grid and lit from the top left.
 */
export type ArtName = 'podium' | 'ticket' | 'coffee' | 'globe' | 'calendar' | 'pin' | 'chat' | 'spark' | 'crown' | 'group' | 'play' | 'wave';

export function StanArt({ name, size = 40 }: { name: ArtName; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Defs>
      <LinearGradient id="white" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor={brand[100]} /></LinearGradient>
      <LinearGradient id="cream" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor={stan.cream} /></LinearGradient>
      <LinearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={palette.goldSoft} /><Stop offset="1" stopColor={palette.gold} /></LinearGradient>
      <LinearGradient id="mint" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={palette.mintSoft} /><Stop offset="1" stopColor={palette.mint} /></LinearGradient>
      <LinearGradient id="purple" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={brand[400]} /><Stop offset="1" stopColor={brand[600]} /></LinearGradient>
      <LinearGradient id="coral" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={palette.flameSoft} /><Stop offset="1" stopColor={palette.coral} /></LinearGradient>
      <LinearGradient id="silver" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor={palette.silver} /></LinearGradient>
      <LinearGradient id="flame" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={palette.flameSoft} /><Stop offset="1" stopColor={palette.flame} /></LinearGradient>
      {name === 'group' && <Mask id="groupCut" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <Rect width="64" height="64" fill="#ffffff" />
        <Circle cx={people.front.cx} cy={people.front.cy} r={people.front.r + 4} fill="#000000" />
        <Path d={people.front.body} fill="#000000" stroke="#000000" strokeWidth="8" />
      </Mask>}
    </Defs>
    {art[name]}
  </Svg>;
}

const shade = 'rgba(19, 31, 96, 0.18)';

// The two people of `group`, on the 64-point grid.
const people = {
  front: { cx: 23.5, cy: 24, r: 10.4, body: shoulders(23.5, 40.5, 19.7, 59.2, 2.5) },
  back: { cx: 43.7, cy: 16.5, r: 9.1, body: shoulders(43.7, 31.5, 16.5, 51.2, 2.5) },
};

const art: Record<ArtName, React.ReactNode> = {
  // Three steps, gold in the middle, a star over first place.
  podium: <G>
    <Ellipse cx="32" cy="57" rx="24" ry="3" fill={shade} />
    <Rect x="7" y="30" width="17" height="25" rx="4" fill="url(#silver)" />
    <Rect x="23.5" y="20" width="17" height="35" rx="4" fill="url(#gold)" />
    <Rect x="40" y="36" width="17" height="19" rx="4" fill="url(#flame)" />
    <Path d="M32 5 l3.1 6.3 6.9 1 -5 4.9 1.2 6.9 -6.2 -3.3 -6.2 3.3 1.2 -6.9 -5 -4.9 6.9 -1z" fill="#ffffff" />
    <Rect x="29" y="28" width="6" height="12" rx="3" fill="rgba(255,255,255,0.55)" />
  </G>,
  // A cream ticket with a purple stub and a perforation.
  ticket: <G transform="rotate(-12 32 32)">
    <Ellipse cx="32" cy="52" rx="24" ry="3" fill={shade} />
    <Path d="M8 18 h48 a4 4 0 0 1 4 4 v5 a5 5 0 0 0 0 10 v5 a4 4 0 0 1 -4 4 H8 a4 4 0 0 1 -4 -4 v-5 a5 5 0 0 0 0 -10 v-5 a4 4 0 0 1 4 -4z" fill="url(#cream)" />
    <Path d="M42 18 h14 a4 4 0 0 1 4 4 v5 a5 5 0 0 0 0 10 v5 a4 4 0 0 1 -4 4 H42z" fill="url(#purple)" />
    <Path d="M42 21 v22" stroke="#ffffff" strokeWidth="2" strokeDasharray="3 3" />
    <Rect x="11" y="25" width="22" height="4" rx="2" fill={brand[500]} />
    <Rect x="11" y="33" width="15" height="3.5" rx="1.75" fill={brand[200]} />
    <Circle cx="51" cy="32" r="4" fill={stan.cta} />
  </G>,
  // A white cup with mint steam.
  coffee: <G>
    <Ellipse cx="30" cy="57" rx="20" ry="3" fill={shade} />
    <Path d="M23 6 c-3 4 3 6 0 10 M31 4 c-3 4 3 6 0 10" stroke={stan.cta} strokeWidth="3.5" strokeLinecap="round" fill="none" />
    <Path d="M12 22 h34 v16 a14 14 0 0 1 -14 14 h-6 a14 14 0 0 1 -14 -14z" fill="url(#white)" />
    <Path d="M46 27 h3 a7 7 0 0 1 0 14 h-4" stroke="#ffffff" strokeWidth="4.5" fill="none" strokeLinecap="round" />
    <Rect x="12" y="22" width="34" height="5" rx="2.5" fill={brand[500]} />
    <Path d="M17 31 c0 8 4 14 10 15" stroke="rgba(255,255,255,0.9)" strokeWidth="3" strokeLinecap="round" fill="none" />
  </G>,
  // A white globe with purple meridians, a mint orbit and a gold dot.
  globe: <G>
    <Circle cx="32" cy="32" r="21" fill="url(#white)" />
    <Path d="M11 32 h42 M32 11 c-8 6 -8 36 0 42 M32 11 c8 6 8 36 0 42 M15 21 c10 4 24 4 34 0 M15 43 c10 -4 24 -4 34 0" stroke={brand[300]} strokeWidth="2.4" fill="none" />
    <Ellipse cx="32" cy="32" rx="29" ry="10" transform="rotate(-24 32 32)" stroke={stan.cta} strokeWidth="3.5" fill="none" />
    <Circle cx="54" cy="21" r="4.5" fill={palette.gold} />
    <Circle cx="25" cy="24" r="4" fill="rgba(255,255,255,0.9)" />
  </G>,
  // A white page with a purple header and a gold day.
  calendar: <G transform="rotate(-6 32 32)">
    <Ellipse cx="32" cy="56" rx="22" ry="3" fill={shade} />
    <Rect x="10" y="12" width="44" height="42" rx="8" fill="url(#white)" />
    <Path d="M10 20 a8 8 0 0 1 8 -8 h28 a8 8 0 0 1 8 8 v5 H10z" fill="url(#purple)" />
    <Rect x="19" y="7" width="5" height="10" rx="2.5" fill={brand[700]} />
    <Rect x="40" y="7" width="5" height="10" rx="2.5" fill={brand[700]} />
    <Circle cx="20" cy="34" r="3" fill={brand[200]} /><Circle cx="32" cy="34" r="3" fill={brand[200]} /><Circle cx="44" cy="34" r="3" fill={brand[200]} />
    <Circle cx="20" cy="45" r="3" fill={brand[200]} /><Circle cx="32" cy="45" r="5" fill={palette.gold} /><Circle cx="44" cy="45" r="3" fill={brand[200]} />
  </G>,
  // A coral pin with a white heart of a dot.
  pin: <G>
    <Ellipse cx="32" cy="57" rx="11" ry="3" fill={shade} />
    <Path d="M32 56 C 20 42 13 34 13 25 a19 19 0 0 1 38 0 c0 9 -7 17 -19 31z" fill="url(#coral)" />
    <Circle cx="32" cy="25" r="7.5" fill="#ffffff" />
    <Path d="M20 18 a14 14 0 0 1 9 -6" stroke="rgba(255,255,255,0.8)" strokeWidth="3.5" strokeLinecap="round" fill="none" />
  </G>,
  // A white speech bubble with three purple dots, a mint one behind.
  chat: <G>
    <Path d="M30 14 h20 a10 10 0 0 1 10 10 v8 a10 10 0 0 1 -10 10 h-2 l-1 7 -7 -7 h-10 a10 10 0 0 1 -10 -10 v-8 a10 10 0 0 1 10 -10z" fill="url(#mint)" />
    <Path d="M14 20 h24 a10 10 0 0 1 10 10 v10 a10 10 0 0 1 -10 10 h-12 l-9 8 v-8 h-3 a10 10 0 0 1 -10 -10 v-10 a10 10 0 0 1 10 -10z" fill="url(#white)" />
    <Circle cx="17" cy="35" r="3.5" fill={brand[500]} /><Circle cx="26" cy="35" r="3.5" fill={brand[500]} /><Circle cx="35" cy="35" r="3.5" fill={brand[500]} />
  </G>,
  // A gold four-point sparkle and a small one.
  spark: <G>
    <Path d="M28 6 C 30 22 34 26 50 28 C 34 30 30 34 28 50 C 26 34 22 30 6 28 C 22 26 26 22 28 6z" fill="url(#gold)" />
    <Path d="M49 40 C 50 47 51 48 58 49 C 51 50 50 51 49 58 C 48 51 47 50 40 49 C 47 48 48 47 49 40z" fill="#ffffff" />
  </G>,
  // A gold crown with three white jewels.
  crown: <G>
    <Ellipse cx="32" cy="54" rx="21" ry="3" fill={shade} />
    <Path d="M10 22 l11 10 l11 -16 l11 16 l11 -10 l-4 26 H14z" fill="url(#gold)" />
    <Rect x="14" y="44" width="36" height="6" rx="3" fill={palette.gold} />
    <Circle cx="10" cy="21" r="4" fill="#ffffff" /><Circle cx="32" cy="14" r="4" fill="#ffffff" /><Circle cx="54" cy="21" r="4" fill="#ffffff" />
  </G>,
  // Two people, as the contact glyph draws them: a white one in front and a mint one behind, each a round head over
  // wider shoulders with a gap between, and a gap cut around the front one so the two never merge into one shape.
  group: <G>
    <G mask="url(#groupCut)">
      <Circle cx={people.back.cx} cy={people.back.cy} r={people.back.r} fill="url(#mint)" />
      <Path d={people.back.body} fill="url(#mint)" />
    </G>
    <Circle cx={people.front.cx} cy={people.front.cy} r={people.front.r} fill="url(#white)" />
    <Path d={people.front.body} fill="url(#white)" />
  </G>,
  // A white video card with a purple play button.
  play: <G transform="rotate(8 32 32)">
    <Ellipse cx="32" cy="56" rx="20" ry="3" fill={shade} />
    <Rect x="14" y="8" width="36" height="46" rx="8" fill="url(#white)" />
    <Circle cx="32" cy="31" r="11" fill="url(#purple)" />
    <Path d="M29 25.5 v11 l9 -5.5z" fill="#ffffff" />
    <Rect x="19" y="45" width="18" height="3.5" rx="1.75" fill={brand[200]} />
  </G>,
  // A waving hand in gold, with mint motion lines.
  wave: <G>
    <Path d="M23 54 c-7 -4 -12 -12 -13 -20 c-1 -4 4 -5 6 -2 l4 6 V16 a3.5 3.5 0 0 1 7 0 v14 V11 a3.5 3.5 0 0 1 7 0 v19 V14 a3.5 3.5 0 0 1 7 0 v17 v-10 a3.5 3.5 0 0 1 7 0 v19 c0 9 -5 15 -12 17z" fill="url(#gold)" />
    <Path d="M50 9 c4 2 6 5 7 9 M54 4 c5 3 8 7 9 12" stroke={stan.cta} strokeWidth="3.5" strokeLinecap="round" fill="none" />
  </G>,
};
