import { z } from 'zod';

export const meetWantInput = z.strictObject({ want: z.boolean() });
export const meetSettingsInput = z.strictObject({
  origin: z.string().trim().min(2).max(120).optional(),
  pushToken: z.string().regex(/^ExponentPushToken\[[\w-]{10,180}\]$/).optional(),
  calendar: z.strictObject({ ticket: z.uuid(), verifier: z.string().min(43).max(128) }).optional(),
});
export const meetCalendarInput = z.strictObject({ challenge: z.string().regex(/^[a-f0-9]{64}$/) });
export const meetPlaceInput = z.strictObject({ name: z.string().min(1).max(80), heart: z.boolean() });
export const meetTimesInput = z.strictObject({
  ranking: z.array(z.number().int().min(0).max(9)).min(1).max(10).refine(list => new Set(list).size === list.length),
});

export type MeetIdea = { title: string; detail: string };
export type MeetPlace = { name: string; address: string; why: string; mapsUrl: string };

export type MeetPitch = {
  video: 'pending' | 'ready' | 'unavailable';
  videoUrl: string | null;
  ideas: MeetIdea[] | null;
};

export type MeetPlan = {
  status: 'scheduling' | 'choosing' | 'planned' | 'failed';
  startAt: string | null;
  /** The spot you both hearted. */
  place: MeetPlace | null;
  /** Spots Stanley found that you haven't swiped yet. */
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
