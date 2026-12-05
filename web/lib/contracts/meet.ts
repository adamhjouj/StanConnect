import { z } from 'zod';

export const meetWantInput = z.strictObject({ want: z.boolean() });
export const meetSettingsInput = z.strictObject({
  origin: z.string().trim().min(2).max(120).optional(),
  pushToken: z.string().regex(/^ExponentPushToken\[[\w-]{10,180}\]$/).optional(),
  calendar: z.strictObject({ ticket: z.uuid(), verifier: z.string().min(43).max(128) }).optional(),
});
export const meetCalendarInput = z.strictObject({ challenge: z.string().regex(/^[a-f0-9]{64}$/) });
/** `heart` locks the spot the moment both people heart it; `like` only counts once you've both swiped the whole deck. */
export const meetPlaceInput = z.strictObject({ name: z.string().min(1).max(80), vote: z.enum(['heart', 'like', 'pass']) });
export const meetSuggestInput = z.strictObject({ name: z.string().trim().min(2).max(80) });
export const meetTimesInput = z.strictObject({
  ranking: z.array(z.number().int().min(0).max(9)).min(1).max(10).refine(list => new Set(list).size === list.length),
});

export type MeetIdea = { title: string; detail: string };
/** `address` and `why` are empty on a spot someone typed in; `suggestedBy` names them. */
export type MeetPlace = { name: string; address: string; why: string; mapsUrl: string; suggestedBy?: string };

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

export type Meet = {
  calendar: boolean;
  calendarAvailable: boolean;
  origin: string | null;
  badge: number;
  sent: string[];
  received: { userId: string; name: string; handle: string | null; createdAt: string; pitch: MeetPitch }[];
  matches: {
    userId: string;
    name: string;
    handle: string | null;
    partnerReady: boolean;
    plan: MeetPlan | null;
  }[];
};
