import { z } from 'zod';

export const meetWantInput = z.strictObject({ want: z.boolean() });
/** The looks a creator can pick for their own Montage Pitch. */
export const montageStyles = ['clean', 'anime', 'sports', 'retro'] as const;
export type MontageStyle = typeof montageStyles[number];
export const meetSettingsInput = z.strictObject({
  montageStyle: z.enum(montageStyles).optional(),
  /** The creator's own montage Worker. Null goes back to the shared one. */
  montage: z.strictObject({ url: z.url({ protocol: /^https$/ }).max(190), key: z.string().trim().min(8).max(200) }).nullable().optional(),
  origin: z.string().trim().min(2).max(120).optional(),
  pushToken: z.string().regex(/^ExponentPushToken\[[\w-]{10,180}\]$/).optional(),
  calendar: z.strictObject({ ticket: z.uuid(), verifier: z.string().min(43).max(128) }).optional(),
});
export const meetCalendarInput = z.strictObject({ challenge: z.string().regex(/^[a-f0-9]{64}$/) });
/** `heart` locks the spot the moment both people heart it; `like` only counts once you've both swiped the whole deck. */
export const meetPlaceInput = z.strictObject({ name: z.string().min(1).max(80), vote: z.enum(['heart', 'like', 'pass']) });
export const meetSuggestInput = z.strictObject({ name: z.string().trim().min(2).max(80) });
export const meetMessageInput = z.strictObject({ text: z.string().trim().min(1).max(1000) });
export const meetTimesInput = z.strictObject({
  ranking: z.array(z.number().int().min(0).max(9)).min(1).max(10).refine(list => new Set(list).size === list.length),
});

export type MeetIdea = { title: string; detail: string };
/** `address` and `why` are empty on a spot someone typed in; `suggestedBy` names them. Every spot has a photo at `imageUrl`: one without is never offered. */
export type MeetPlace = { name: string; address: string; why: string; mapsUrl: string; imageUrl: string; suggestedBy?: string };

export type MeetPitch = {
  video: 'pending' | 'ready' | 'unavailable';
  videoUrl: string | null;
  ideas: MeetIdea[] | null;
};

export type MeetPlan = {
  status: 'scheduling' | 'choosing' | 'planned' | 'failed';
  startAt: string | null;
  /** The spot you're meeting at: locked the moment you both heart it. */
  place: MeetPlace | null;
  /** Spots Connectly found or your match suggested that you haven't swiped yet. */
  deck: MeetPlace[];
  /** Hour-long slots both calendars have free. */
  times: string[];
  /** Your time indexes, most convenient first. */
  ranking: number[] | null;
  partner: { swiped: boolean; ranked: boolean };
};

/** What ties you to another member through your Contact Edges and Inspo Edges. */
export type MeetTie = {
  userId: string;
  /** One of you has the other in their contacts. */
  contact: boolean;
  /** Their content inspires you. */
  inspires: boolean;
  mutualContacts: number;
  /** Creators who inspire you both. */
  inspo: string[];
};

/** Higher means a closer tie. Knowing each other counts most, then looking up to them, then what you share. */
export function tieScore(tie?: MeetTie) {
  return tie ? (tie.contact ? 8 : 0) + (tie.inspires ? 4 : 0) + Math.min(tie.mutualContacts, 3) * 2 + tie.inspo.length : 0;
}

export function tieLabel(tie?: MeetTie) {
  if (!tie) return null;
  return [
    tie.contact ? 'In your contacts' : tie.mutualContacts ? `${tie.mutualContacts} mutual contact${tie.mutualContacts > 1 ? 's' : ''}` : '',
    tie.inspires ? 'Inspires you' : '',
    tie.inspo.length ? `Both inspired by ${tie.inspo.slice(0, 2).map(handle => `@${handle}`).join(' and ')}` : '',
  ].filter(Boolean).join(' · ') || null;
}

export type Meet = {
  calendar: boolean;
  calendarAvailable: boolean;
  origin: string | null;
  montageStyle: MontageStyle;
  /** The host of your own montage Worker, when you've connected one. */
  montageHost: string | null;
  badge: number;
  sent: string[];
  /** Members you're tied to through contacts or shared inspiration. */
  ties: MeetTie[];
  /** Members who joined an Inspo Group you're in this week, each with a montage of their work. Nobody has asked to meet yet. */
  suggested?: { userId: string; name: string; handle: string | null; group: string; pitch: MeetPitch }[];
  received: { userId: string; name: string; handle: string | null; createdAt: string; pitch: MeetPitch }[];
  matches: {
    userId: string;
    name: string;
    handle: string | null;
    partnerReady: boolean;
    plan: MeetPlan | null;
  }[];
};

/** One message in a pair's private chat. `authorId` is null for Stanley; `photo` is a path on the API. */
export type MeetMessage = { id: string; authorId: string | null; text: string; photo: string | null; createdAt: string };
/** `group` is the Inspo Group a meetup photo posts to: the one both are in, or your home group. */
export type MeetChat = { messages: MeetMessage[]; group: string | null };
/** Where to take the meetup photo: a page on the API, opened in the browser. */
export type MeetSelfie = { path: string };
