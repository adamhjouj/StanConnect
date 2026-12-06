import { createContext, useContext, type ComponentType, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
// One file per icon, so the bundle carries only these and not Phosphor's 1,500.
import { ListIcon } from 'phosphor-react-native/src/icons/List';
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { ArrowDownIcon } from 'phosphor-react-native/src/icons/ArrowDown';
import { ArrowRightIcon } from 'phosphor-react-native/src/icons/ArrowRight';
import { ArrowUpIcon } from 'phosphor-react-native/src/icons/ArrowUp';
import { ArrowUpRightIcon } from 'phosphor-react-native/src/icons/ArrowUpRight';
import { AddressBookIcon } from 'phosphor-react-native/src/icons/AddressBook';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { CalendarDotsIcon } from 'phosphor-react-native/src/icons/CalendarDots';
import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { ChatCircleIcon } from 'phosphor-react-native/src/icons/ChatCircle';
import { ChatsCircleIcon } from 'phosphor-react-native/src/icons/ChatsCircle';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { CoffeeIcon } from 'phosphor-react-native/src/icons/Coffee';
import { ConfettiIcon } from 'phosphor-react-native/src/icons/Confetti';
import { CopyIcon } from 'phosphor-react-native/src/icons/Copy';
import { CrosshairIcon } from 'phosphor-react-native/src/icons/Crosshair';
import { CrownIcon } from 'phosphor-react-native/src/icons/Crown';
import { DotsThreeIcon } from 'phosphor-react-native/src/icons/DotsThree';
import { EnvelopeIcon } from 'phosphor-react-native/src/icons/Envelope';
import { EyeIcon } from 'phosphor-react-native/src/icons/Eye';
import { FilmSlateIcon } from 'phosphor-react-native/src/icons/FilmSlate';
import { FireIcon } from 'phosphor-react-native/src/icons/Fire';
import { GitBranchIcon } from 'phosphor-react-native/src/icons/GitBranch';
import { GlobeHemisphereWestIcon } from 'phosphor-react-native/src/icons/GlobeHemisphereWest';
import { HandWavingIcon } from 'phosphor-react-native/src/icons/HandWaving';
import { HouseIcon } from 'phosphor-react-native/src/icons/House';
import { HandshakeIcon } from 'phosphor-react-native/src/icons/Handshake';
import { HeartIcon } from 'phosphor-react-native/src/icons/Heart';
import { HourglassIcon } from 'phosphor-react-native/src/icons/Hourglass';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { InstagramLogoIcon } from 'phosphor-react-native/src/icons/InstagramLogo';
import { KeyIcon } from 'phosphor-react-native/src/icons/Key';
import { LightningIcon } from 'phosphor-react-native/src/icons/Lightning';
import { LinkSimpleIcon } from 'phosphor-react-native/src/icons/LinkSimple';
import { LockSimpleIcon } from 'phosphor-react-native/src/icons/LockSimple';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { MapPinIcon } from 'phosphor-react-native/src/icons/MapPin';
import { MedalIcon } from 'phosphor-react-native/src/icons/Medal';
import { PaperPlaneTiltIcon } from 'phosphor-react-native/src/icons/PaperPlaneTilt';
import { PencilLineIcon } from 'phosphor-react-native/src/icons/PencilLine';
import { PencilSimpleIcon } from 'phosphor-react-native/src/icons/PencilSimple';
import { PlayIcon } from 'phosphor-react-native/src/icons/Play';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { PulseIcon } from 'phosphor-react-native/src/icons/Pulse';
import { QuestionIcon } from 'phosphor-react-native/src/icons/Question';
import { SealCheckIcon } from 'phosphor-react-native/src/icons/SealCheck';
import { ShieldCheckIcon } from 'phosphor-react-native/src/icons/ShieldCheck';
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { StarIcon } from 'phosphor-react-native/src/icons/Star';
import { ThumbsDownIcon } from 'phosphor-react-native/src/icons/ThumbsDown';
import { ThumbsUpIcon } from 'phosphor-react-native/src/icons/ThumbsUp';
import { TicketIcon } from 'phosphor-react-native/src/icons/Ticket';
import { TiktokLogoIcon } from 'phosphor-react-native/src/icons/TiktokLogo';
import { TrayIcon } from 'phosphor-react-native/src/icons/Tray';
import { TrophyIcon } from 'phosphor-react-native/src/icons/Trophy';
import { UserIcon } from 'phosphor-react-native/src/icons/User';
import { UsersThreeIcon } from 'phosphor-react-native/src/icons/UsersThree';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { YoutubeLogoIcon } from 'phosphor-react-native/src/icons/YoutubeLogo';
import { brand, stan } from './theme';

/**
 * Stan CONNECT's icons: Phosphor, which matches Stan's rounded, filled glyphs, in one size and weight system.
 *
 * - `bold` (the default) for glyphs beside text: rows, buttons, links, bars.
 * - `fill` for a state that is on (a selected tab, a liked pitch) and for glyphs on colour.
 * - `duotone` for a glyph that carries a second Stan colour, in badges and empty states.
 *
 * Sizes come from `glyph`, not from each call site.
 */
export type GlyphWeight = 'bold' | 'fill' | 'duotone';
export type GlyphProps = {
  size?: number; color?: string; weight?: GlyphWeight;
  /** The second colour of a duotone glyph, at full strength by default. */
  tone?: string; toneOpacity?: number;
  style?: StyleProp<ViewStyle>; 'aria-hidden'?: boolean;
};
export type Glyph = ComponentType<GlyphProps>;

/** The four sizes: inline with small text, in a row or button, in a bar, in a badge. */
export const glyph = { inline: 16, row: 20, bar: 22, badge: 28 } as const;

/** A colour every glyph inside takes unless it sets its own: a link's or a button's label colour. */
const GlyphColor = createContext<string | null>(null);
export function GlyphProvider({ color, children }: { color: string; children: ReactNode }) {
  return <GlyphColor value={color}>{children}</GlyphColor>;
}

type PhosphorProps = {
  size?: number; color?: string; weight?: GlyphWeight; duotoneColor?: string; duotoneOpacity?: number;
  style?: StyleProp<ViewStyle>;
};

function make(Icon: ComponentType<PhosphorProps>, name: string): Glyph {
  function StanGlyph({ size = glyph.row, color, weight = 'bold', tone, toneOpacity, style, 'aria-hidden': hidden }: GlyphProps) {
    const inherited = useContext(GlyphColor);
    const ink = color ?? inherited ?? stan.ink;
    return <Icon size={size} color={ink} weight={weight} style={style}
      duotoneColor={weight === 'duotone' ? tone ?? brand[300] : undefined}
      duotoneOpacity={weight === 'duotone' ? toneOpacity ?? (tone ? 1 : 0.4) : undefined}
      {...(hidden ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const } : {})} />;
  }
  StanGlyph.displayName = name;
  return StanGlyph;
}

// Named for what they show in this app; the lucide names the screens used before map onto them.
export const Activity = make(PulseIcon, 'Activity');
export const ArrowDown = make(ArrowDownIcon, 'ArrowDown');
export const ArrowRight = make(ArrowRightIcon, 'ArrowRight');
export const ArrowUp = make(ArrowUpIcon, 'ArrowUp');
export const ArrowUpRight = make(ArrowUpRightIcon, 'ArrowUpRight');
export const Award = make(MedalIcon, 'Award');
export const BadgeCheck = make(SealCheckIcon, 'BadgeCheck');
export const Bell = make(BellIcon, 'Bell');
export const BookUser = make(AddressBookIcon, 'BookUser');
export const CalendarDays = make(CalendarDotsIcon, 'CalendarDays');
export const Check = make(CheckIcon, 'Check');
export const ChevronDown = make(CaretDownIcon, 'ChevronDown');
export const ChevronLeft = make(CaretLeftIcon, 'ChevronLeft');
export const ChevronRight = make(CaretRightIcon, 'ChevronRight');
export const CircleQuestionMark = make(QuestionIcon, 'CircleQuestionMark');
export const Clapperboard = make(FilmSlateIcon, 'Clapperboard');
export const Clock3 = make(ClockIcon, 'Clock3');
export const Coffee = make(CoffeeIcon, 'Coffee');
export const Confetti = make(ConfettiIcon, 'Confetti');
export const Copy = make(CopyIcon, 'Copy');
export const Crown = make(CrownIcon, 'Crown');
export const Ellipsis = make(DotsThreeIcon, 'Ellipsis');
export const Eye = make(EyeIcon, 'Eye');
export const Fire = make(FireIcon, 'Fire');
export const Focus = make(CrosshairIcon, 'Focus');
export const GitBranch = make(GitBranchIcon, 'GitBranch');
export const Globe = make(GlobeHemisphereWestIcon, 'Globe');
export const Home = make(HouseIcon, 'Home');
export const Handshake = make(HandshakeIcon, 'Handshake');
export const HandWaving = make(HandWavingIcon, 'HandWaving');
export const Heart = make(HeartIcon, 'Heart');
export const Hourglass = make(HourglassIcon, 'Hourglass');
export const Inbox = make(TrayIcon, 'Inbox');
export const Info = make(InfoIcon, 'Info');
export const Instagram = make(InstagramLogoIcon, 'Instagram');
export const KeyRound = make(KeyIcon, 'KeyRound');
export const Lightning = make(LightningIcon, 'Lightning');
export const Link2 = make(LinkSimpleIcon, 'Link2');
export const Lock = make(LockSimpleIcon, 'Lock');
export const Mail = make(EnvelopeIcon, 'Mail');
export const MapPin = make(MapPinIcon, 'MapPin');
export const Menu = make(ListIcon, 'Menu');
export const MessageCircle = make(ChatCircleIcon, 'MessageCircle');
export const MessagesSquare = make(ChatsCircleIcon, 'MessagesSquare');
export const PenLine = make(PencilLineIcon, 'PenLine');
export const Pencil = make(PencilSimpleIcon, 'Pencil');
export const Play = make(PlayIcon, 'Play');
export const Plus = make(PlusIcon, 'Plus');
export const RotateCw = make(ArrowClockwiseIcon, 'RotateCw');
export const Search = make(MagnifyingGlassIcon, 'Search');
export const Send = make(PaperPlaneTiltIcon, 'Send');
export const ShieldCheck = make(ShieldCheckIcon, 'ShieldCheck');
export const Sparkle = make(SparkleIcon, 'Sparkle');
export const Star = make(StarIcon, 'Star');
export const ThumbsDown = make(ThumbsDownIcon, 'ThumbsDown');
export const ThumbsUp = make(ThumbsUpIcon, 'ThumbsUp');
export const Ticket = make(TicketIcon, 'Ticket');
export const TikTok = make(TiktokLogoIcon, 'TikTok');
export const Trophy = make(TrophyIcon, 'Trophy');
export const UserRound = make(UserIcon, 'UserRound');
export const UsersRound = make(UsersThreeIcon, 'UsersRound');
export const X = make(XIcon, 'X');
export const YouTube = make(YoutubeLogoIcon, 'YouTube');
