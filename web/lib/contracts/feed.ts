import { z } from 'zod';
import { instagramHandleInput } from './placement';
import type { MatchSummary } from './round';

export const followInput = z.strictObject({
  handle: instagramHandleInput,
  following: z.boolean(),
});

export const groupInput = z.strictObject({ handle: instagramHandleInput });
export const groupPostInput = z.strictObject({ handle: instagramHandleInput, text: z.string().trim().min(1).max(500) });
export const groupCheckinInput = z.strictObject({
  handle: instagramHandleInput, lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
});

/** Leaderboard rules, shared by the API that awards XP and the screen that explains it. */
export const groupXp = {
  post: 10,
  meetup: 50,
  /** Only the first few posts in 24 hours earn XP, so the board rewards showing up over spamming. */
  dailyPosts: 3,
  /** Two check-ins are the same place within this many metres and minutes. Phone GPS is often 30–60 m off indoors; tune here. */
  metres: 150,
  minutes: 10,
} as const;

/** This week's XP in one Inspo Group, and the group's latest posts. */
export type GroupLeaderboard = {
  /** The reader's own user ID. */
  me: string;
  resetsAt: string;
  /** `handle` is the member's Instagram handle, where they have one: their photo loads by it. */
  entries: { userId: string; name: string; xp: number; posts: number; meetups: number; handle?: string | null }[];
  /** `xp` is 0 once the author is past the day's XP-earning posts. `photo` is a meetup photo's path on the API. */
  posts: { id: string; userId: string; name: string; text: string; xp: number; createdAt: string; photo?: string | null;
    authorHandle?: string | null }[];
};

/** `met` names the members this check-in just earned meetup XP with; `nearby` counts everyone checked in beside you. */
export type GroupCheckin = { met: string[]; nearby: number; xp: number };

export type CreatorPost = {
  id: string;
  url: string;
  publishedAt: string;
  video: boolean;
  videoUrl?: string | null;
  caption: string | null;
  preview:
    | { status: 'pending' | 'unavailable' }
    | { status: 'ready'; text: string; source: 'video' | 'caption' }
    | null;
};

export type CreatorGroup = {
  handle: string;
  avatar?: string | null;
  knownFor?: string | null;
  /** Who the creator is, once Stanley has looked them up: their name, what they make and where they are based. */
  name?: string | null;
  about?: string | null;
  place?: string | null;
  latestReel?: CreatorPost | null;
  posts: CreatorPost[];
  mediaStatus: 'pending' | 'ready' | 'unavailable' | 'unconfigured';
};

export type CreatorFeed = {
  homeGroup: string | null;
  followed: CreatorGroup[];
  discover: string[];
};

export type NetworkVideo = Pick<CreatorPost, 'id' | 'url' | 'publishedAt' | 'caption'> & {
  handle: string;
  avatar: string | null;
};

export type NetworkActivityFeed = {
  status: 'ready' | 'pending' | 'unconfigured';
  videos: NetworkVideo[];
};

export type Inbox = {
  matches: (MatchSummary & { createdAt: string; partnerName: string | null })[];
};
