import { z } from 'zod';
import { instagramHandleInput } from './placement';
import type { MatchSummary } from './round';

export const followInput = z.strictObject({
  handle: instagramHandleInput,
  following: z.boolean(),
});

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
  latestReel?: CreatorPost | null;
  posts: CreatorPost[];
  mediaStatus: 'pending' | 'ready' | 'unavailable' | 'unconfigured';
};

export type CreatorFeed = {
  homeGroup: string | null;
  followed: CreatorGroup[];
  discover: string[];
};

export type Inbox = {
  matches: (MatchSummary & { createdAt: string; partnerName: string | null })[];
};
