import { z } from "zod";

export const algorithmVersion = "local-greedy-v1" as const;
export const creatorStages = ["emerging", "building", "established"] as const;
export const roundIntents = ["conversation", "friendship", "advice", "motivation", "filming"] as const;
export const roundStates = ["open", "locked", "matched", "closed"] as const;
export const matchStates = [
  "offered", "planning", "scheduled", "completion_pending", "completed",
  "completion_disputed", "closed_declined", "closed_expired", "closed_cancelled",
  "closed_unconfirmed",
] as const;
export const runKinds = ["initial", "rematch", "expire", "close"] as const;

const uuid = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const expectedVersion = z.number().int().positive();
const stage = z.enum(creatorStages);
const unique = <T extends string>(items: T[]) => new Set(items).size === items.length;
const shortText = (max: number) => z.string().trim().min(1).max(max);
const httpUrl = z.string().url().max(2048).refine(
  (url) => /^https?:\/\//i.test(url), "Use an HTTP or HTTPS source link",
);

export const entryBody = z.object({
  expectedVersion: z.number().int().nonnegative(),
  intents: z.array(z.enum(roundIntents)).min(1).max(5).refine(unique),
  slots: z.array(instant).min(1).max(96).refine(unique),
  venueIds: z.array(uuid).min(1).max(20).refine(unique),
  stageLimits: z.array(stage).max(3).refine(unique).nullable().optional(),
  stagePreference: stage.nullable().optional(),
  shareConsent: z.literal(true),
}).strict();
export const entryVersionBody = z.object({ expectedVersion }).strict();
export const rejoinBody = z.object({ expectedVersion: expectedVersion.optional() }).strict();
export const respondBody = z.object({
  expectedVersion,
  expectedStatus: z.literal("offered"),
  response: z.enum(["accept", "decline"]),
}).strict();
export const proposalBody = z.object({
  expectedVersion,
  venueId: uuid,
  slotStart: instant,
}).strict();
export const approvalBody = z.object({ expectedVersion }).strict();
export const cancelBody = z.object({
  expectedVersion,
  expectedProposalVersion: z.number().int().nonnegative(),
}).strict();
export const messageBody = z.object({ text: shortText(1000), clientMessageId: uuid }).strict();
export const messageQuery = z.object({
  cursor: z.string().max(100).regex(/^[^,]+,[0-9a-fA-F-]{36}$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
}).strict();
export const completionBody = z.object({
  expectedVersion,
  answer: z.enum(["met", "did_not_meet"]),
}).strict();
const venueFields = {
  name: shortText(100),
  address: shortText(240),
  city: z.literal("Toronto"),
  sourceUrl: httpUrl,
  checkedAt: instant,
};
export const venueCreateBody = z.object({
  ...venueFields, circleId: uuid, active: z.boolean().optional(),
}).strict();
export const venueUpdateBody = z.object({ ...venueFields, expectedVersion, active: z.boolean() }).strict();
export const roundCreateBody = z.object({
  circleId: uuid,
  startsAt: instant,
  endsAt: instant,
  optInCutoff: instant,
  cadenceDays: z.union([z.literal(7), z.literal(14)]).optional(),
  minLeadMinutes: z.number().int().min(16).max(1440).optional(),
  responseWindowMinutes: z.number().int().min(1).max(10080).optional(),
  planningWindowMinutes: z.number().int().min(2).max(10080).optional(),
}).strict();
export const previewBody = z.object({}).strict();
export const runBody = z.object({ kind: z.enum(runKinds) }).strict();
export const closeUnconfirmedBody = z.object({ expectedVersion }).strict();

export type CreatorStage = typeof creatorStages[number];
export type RoundIntent = typeof roundIntents[number];
export type RoundState = typeof roundStates[number];
export type MatchState = typeof matchStates[number];
export type RunKind = typeof runKinds[number];
export type WaitlistReason = "no_compatible_partner" | "odd_count" | "pool_exhausted";
export type MemberResponse = "pending" | "accepted" | "declined";
export type MeetingAnswer = "met" | "did_not_meet";

export interface Slot {
  startAt: string;
  endAt: string;
}

export interface Venue {
  id: string;
  circleId: string;
  name: string;
  address: string;
  city: "Toronto";
  sourceUrl: string;
  checkedAt: string;
  active: boolean;
  version: number;
}

export type VenueSnapshot = Pick<Venue, "name" | "address" | "city" | "sourceUrl" | "checkedAt">;

export interface RoundSummary {
  id: string;
  circleId: string;
  startsAt: string;
  endsAt: string;
  optInCutoff: string;
  timezone: string;
  cadenceDays: 7 | 14;
  minLeadMinutes: number;
  responseWindowMinutes: number;
  planningWindowMinutes: number;
  algorithmVersion: typeof algorithmVersion;
  status: RoundState;
  version: number;
}

export interface RoundEntry {
  version: number;
  optState: "joined" | "withdrawn";
  poolState: "eligible" | "paused" | "allocated" | "finished";
  intents: RoundIntent[];
  slots: Slot[];
  venueIds: string[];
  stageLimits: CreatorStage[] | null;
  stagePreference: CreatorStage | null;
  priorUnmatched: number;
  waitlistReason: WaitlistReason | null;
  shareConsent: boolean;
}

export interface MatchSummary {
  id: string;
  status: MatchState;
  version: number;
  currentVersion: number;
}

/** GET /rounds/:id */
export interface RoundDetail {
  round: RoundSummary;
  venues: Venue[];
  entry: RoundEntry | null;
  activeMatchId: string | null;
  matches: MatchSummary[];
}

export interface MatchCard {
  userId: string;
  displayName: string;
  bio: string;
  city: string;
  links: string[];
  nicheTags: string[];
  formatTags: string[];
  stage: CreatorStage;
  strengthTags: string[];
  needTags: string[];
}

export interface ContextPerson { userId: string; displayName: string }
export interface InvitationArrow { fromUserId: string; toUserId: string }
export type MatchContext =
  | { tier: 0; kind: "common_inviter" | "common_connection"; label: string; people: ContextPerson[] }
  | { tier: 1; kind: "invitation_path"; label: string; people: ContextPerson[]; arrows: InvitationArrow[] }
  | { tier: 2; kind: "circle"; label: string };

export interface MatchEvidence {
  id: string;
  ownerId: string;
  kind: "caption" | "transcript" | "profile_note" | "profile_field";
  text: string;
  sourceUrl: string | null;
  revision: number;
}

export interface MatchBriefCreator {
  userId: string;
  aiConsent: boolean;
  nicheTags: string[];
  formatTags: string[];
  strengthTags: string[];
  needTags: string[];
  intents: RoundIntent[];
  evidence: MatchEvidence[];
}
export interface MatchBriefInput { schemaVersion: 1; creators: [MatchBriefCreator, MatchBriefCreator] }

export interface MatchProposal extends Slot {
  version: number;
  venueId: string;
  venueSnapshot: VenueSnapshot;
  timezone: string;
  authorId: string | null;
  origin: "system" | "member";
  planningDeadline: string;
  createdAt: string;
}

/** GET /matches/:id and /curator/matches/:id. Brief endpoint owns generation. */
export interface MatchDetail extends MatchSummary {
  roundId: string;
  circleId: string;
  timezone: string;
  scheduledVersion: number | null;
  responseDeadline: string;
  planningDeadline: string;
  suggestedSlot: Slot;
  context: MatchContext;
  partner: MatchCard | null;
  participants: { userId: string; card: MatchCard | null; response: MemberResponse }[];
  ownResponse: MemberResponse | null;
  proposal: MatchProposal | null;
  approvalCount: number;
  ownApproved: boolean;
  sharedSlots: Slot[];
  sharedVenues: Venue[];
  ownReport: { proposalVersion: number; answer: MeetingAnswer; submittedAt: string } | null;
  counterpartReported: boolean;
  canMessage: boolean;
  planNotice: string | null;
  /** Included by the restricted domain projection. The gateway supplies brief sources. */
  briefInput?: MatchBriefInput | null;
  brief: {
    status: "idle" | "generating" | "ready" | "fallback" | "redacted";
    origin: "ai" | "template";
    result: unknown;
    sources?: MatchEvidence[];
  };
}

export interface RoundMessage {
  id: string;
  authorId: string;
  text: string;
  clientMessageId: string;
  createdAt: string;
}
export interface MessagePage { messages: RoundMessage[]; nextCursor: string | null; canMessage: boolean }
export interface MessagePartner { name: string | null; handle: string | null; avatar: string | null }

export interface PreviewPair {
  a: string;
  b: string;
  score: number;
  slot: Slot;
  venueId: string;
  context: MatchContext;
}
export interface PreviewUnmatched {
  userId: string;
  reason: WaitlistReason;
  exclusions: string[];
}
export interface RoundPreview {
  algorithmVersion: typeof algorithmVersion;
  evaluationAt: string;
  inputHash: string;
  pairs: PreviewPair[];
  unmatched: PreviewUnmatched[];
  eligibleCount: number;
}
export interface RoundRun {
  id: string;
  kind: RunKind;
  inputHash: string;
  evaluationAt: string;
  matchIds: string[];
  unmatched: PreviewUnmatched[];
  snapshotHash: string | null;
  createdAt: string;
}
export interface CuratorRoundDetail {
  round: RoundSummary;
  snapshotHash: string | null;
  venues: Venue[];
  runs: RoundRun[];
  entries: { userId: string; displayName: string | null; entry: RoundEntry }[];
  matches: (MatchSummary & { a: string; b: string })[];
}
export interface CuratorRounds { rounds: RoundSummary[] }
export interface CuratorVenues { venues: Venue[] }
export interface RoundCircleProjection {
  activeRound: RoundSummary | null;
  activeRoundId: string | null;
  activeMatchId: string | null;
  completedMeetings: number;
}
export interface CuratorRoundProjection extends RoundCircleProjection {
  venues: Venue[];
  unresolvedMatchIds: string[];
}

/**
 * Route paths exclude /api. Writes also get Idempotency-Key from the gateway.
 * Entry, withdraw and rejoin return RoundEntry; match transitions return MatchSummary;
 * message POST returns RoundMessage; venue writes return Venue; round creation returns
 * RoundSummary; preview returns RoundPreview; run returns RoundRun.
 */
export const roundSchemas: Partial<Record<string, z.ZodType>> = {
  "PUT /rounds/:id/entry": entryBody,
  "POST /rounds/:id/withdraw": entryVersionBody,
  "POST /rounds/:id/rejoin": rejoinBody,
  "POST /matches/:id/respond": respondBody,
  "POST /matches/:id/proposals": proposalBody,
  "POST /matches/:id/approve": approvalBody,
  "POST /matches/:id/cancel": cancelBody,
  "GET /matches/:id/messages": messageQuery,
  "POST /matches/:id/messages": messageBody,
  "POST /matches/:id/completion": completionBody,
  "POST /curator/venues": venueCreateBody,
  "GET /curator/venues/:id": z.object({}).strict(),
  "PUT /curator/venues/:id": venueUpdateBody,
  "POST /curator/rounds": roundCreateBody,
  "POST /curator/rounds/:id/preview": previewBody,
  "POST /curator/rounds/:id/run": runBody,
  "POST /curator/matches/:id/close-unconfirmed": closeUnconfirmedBody,
};
