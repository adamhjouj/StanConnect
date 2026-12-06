import { z } from "zod";
import { onboardingSchema } from './onboarding';

const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const version = z.number().int().positive();
const initialVersion = z.number().int().nonnegative();
const text = (max: number) => z.string().trim().min(1).max(max);
const url = z.string().trim().max(2048).url().refine((value) => /^https?:\/\//i.test(value));
const links = z.array(url).max(3);
const tags = z.array(text(40)).max(5);
const stage = z.enum(["emerging", "building", "established"]);
const path = z.enum(["founding", "curator", "invited", "application"]);
const inspirationHandle = z.string().regex(/^[a-z0-9._]{1,30}$/).nullish();
const membershipStatus = z.enum(["profile_pending", "waitlisted", "under_review", "admitted", "rejected", "withdrawn", "suspended"]);
const inviteStatus = z.enum(["issued", "redeemed", "revoked", "expired"]);
const reportCategory = z.enum(["safety", "incorrect_evidence", "attendance_correction", "deletion", "other"]);
const token = z.string().regex(/^[0-9a-f]{64}$/);

export const profileCityLimit = 64;

const cardFields = {
  displayName: z.string().trim().max(80),
  bio: z.string().trim().max(500),
  city: z.string().trim().max(profileCityLimit),
  timezone: text(64),
  links,
  nicheTags: tags,
  formatTags: tags,
  stage: stage.nullable(),
  strengthTags: tags,
  needTags: tags,
  cardShare: z.boolean(),
};

const settingsFields = {
  aiConsent: z.boolean(),
  pairEvidenceConsent: z.boolean(),
  followerCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  followerReportedAt: instant.nullable(),
  travelNote: text(500).nullable(),
};

export const profileInputSchema = z.object({
  expectedVersion: initialVersion,
  ...cardFields,
  ...settingsFields,
}).strict();
export const profileSchema = z.object({ userId: id, ...cardFields, version });
export const settingsSchema = z.object({ ...settingsFields, profileComplete: z.boolean(), version });

const evidenceFields = {
  kind: z.enum(["caption", "transcript", "profile_note"]),
  text: text(2000),
  sourceUrl: url.nullable(),
  pairShare: z.boolean(),
  circleShare: z.boolean(),
};
export const evidenceInputSchema = z.object(evidenceFields).strict();
export const evidenceUpdateSchema = evidenceInputSchema.extend({ expectedRevision: version });
export const evidenceDeleteSchema = z.object({ expectedRevision: version }).strict();
export const evidenceSchema = z.object({ id, ...evidenceFields, revision: version });

export const membershipSchema = z.object({
  circleId: id,
  userId: id,
  path: path.or(z.literal("stanley")),
  status: membershipStatus,
  inviteId: id.nullable(),
  inspirationHandle,
  inviteAllowance: z.number().int().nonnegative(),
  admittedAt: instant.nullable(),
  reviewedBy: id.nullable(),
  publicReason: z.string().nullable(),
  version,
});
export const circleSchema = z.object({
  id, name: z.string(), city: z.literal("Toronto"), timezone: z.string(),
  cadenceDays: z.union([z.literal(7), z.literal(14)]), active: z.boolean(), isDemo: z.boolean(), version,
});
export const currentRoundSchema = z.object({
  id, circleId: id, startsAt: instant, endsAt: instant, optInCutoff: instant,
  status: z.enum(["open", "locked", "matched", "closed"]), version,
  timezone: z.string(), cadenceDays: z.union([z.literal(7), z.literal(14)]),
  minLeadMinutes: z.number().int(), responseWindowMinutes: z.number().int(), planningWindowMinutes: z.number().int(),
  algorithmVersion: z.string(),
});
const summaryResult = z.object({
  schemaVersion: z.literal(1),
  claims: z.array(z.object({
    text: text(180), evidence: z.array(z.object({ evidenceId: text(180), quote: z.string().min(1).max(240) })).min(1).max(3),
  })).max(3),
  limitations: z.array(text(180)).max(3),
});
const approvedSummary = z.object({ origin: z.enum(["ai", "template"]), result: summaryResult });
export const ownerSummarySchema = approvedSummary.extend({
  result: summaryResult.nullable(),
  status: z.enum(["idle", "generating", "ready", "fallback"]),
  inputHash: z.string(), version, approvedAt: instant.nullable(),
  sources: z.array(z.object({
    id: z.string(), ownerId: id, kind: evidenceFields.kind.or(z.literal("profile_field")),
    text: z.string(), sourceUrl: url.nullable(), revision: version,
  })).optional(),
});
export const meSchema = z.object({
  userId: id,
  instagramHandle: z.string().max(30).nullish(),
  hasVerifiedEmail: z.boolean(),
  profile: profileSchema.nullable(),
  settings: settingsSchema.nullable(),
  membership: membershipSchema.nullable(),
  circle: circleSchema.nullable(),
  curator: z.boolean(),
  onboarding: onboardingSchema.optional(),
  /** This API lets the member start their account over, to run through onboarding again. */
  demoReset: z.boolean().optional(),
  destination: z.enum(["/onboarding", "/placement", "/apply", "/application", "/circle"]),
  evidence: z.array(evidenceSchema),
  summary: ownerSummarySchema.nullable(),
});

const provenanceSchema = z.object({
  kind: path.or(z.literal("stanley")),
  label: z.string(),
  inviter: z.object({ userId: id, displayName: z.string() }).nullable(),
});
export const directoryCardSchema = profileSchema.extend({
  provenance: provenanceSchema,
  completedMeeting: z.boolean(),
});
export const memberDetailSchema = directoryCardSchema.extend({
  summary: approvedSummary.nullable(),
  evidence: z.array(evidenceSchema.omit({ pairShare: true, circleShare: true })),
  connection: z.lazy(() => connectionSchema).nullable(),
});
export const circleDirectorySchema = z.object({
  circle: circleSchema,
  members: z.array(directoryCardSchema),
  groupMemberIds: z.array(id).optional(),
  currentRound: currentRoundSchema.nullable(),
  activeRound: currentRoundSchema.nullable(),
  activeRoundId: id.nullable(),
  activeMatchId: id.nullable(),
  completedMeetings: z.number().int().nonnegative(),
});

const applicationFields = { effortStatement: text(2000), sourceLinks: links };
export const applicationInputSchema = z.object({ circleId: id, ...applicationFields }).strict();
export const applicationUpdateSchema = z.object({ expectedVersion: version, ...applicationFields }).strict();
export const applicationSchema = z.object({
  id, circleId: id, userId: id, ...applicationFields, submittedAt: instant, version,
});
export const applicationStatusSchema = z.object({ membership: membershipSchema.nullable(), application: applicationSchema.nullable() });
export const withdrawMembershipSchema = z.object({ circleId: id, expectedVersion: version }).strict();

const acknowledgement = { knows: z.literal(true), attributionConsent: z.boolean() };
export const issueInviteSchema = z.object({
  circleId: id, recipientEmail: z.string().trim().max(254).email(), ...acknowledgement,
}).strict();
export const inviteActionSchema = z.object({ expectedStatus: inviteStatus }).strict();
export const inspectInviteSchema = z.object({ token }).strict();
export const redeemInviteSchema = z.object({ token, ...acknowledgement }).strict();
export const inviteSchema = z.object({
  id, circleId: id, sponsorId: id, recipientEmail: z.string(), status: inviteStatus,
  expiresAt: instant, createdAt: instant, redeemedAt: instant.nullable(),
  replacesInviteId: id.nullable(), closeReason: z.string().nullable(),
});
export const inviteAllowanceSchema = z.object({
  allowance: z.number().int().nonnegative(), used: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(), available: z.number().int().nonnegative(),
});
export const inviteListSchema = z.object({ invites: z.array(inviteSchema), allowance: inviteAllowanceSchema });
// Link-bearing results must be reduced to inviteId/status for gateway replay receipts.
export const issuedInviteSchema = z.object({
  inviteId: id, status: inviteStatus, invite: inviteSchema.optional(), link: z.string().nullable(),
  linkReissueRequired: z.boolean(),
});
export const inviteInspectionSchema = z.object({
  inviter: z.object({ userId: id, displayName: z.string() }), circle: circleSchema,
  inspirationHandle,
  expiresAt: instant, profileComplete: z.boolean(),
});

export const assertConnectionSchema = z.object({ memberId: id, ...acknowledgement }).strict();
export const respondConnectionSchema = z.object({
  expectedVersion: version, action: z.enum(["acknowledge", "decline"]), attributionConsent: z.boolean(),
}).strict();
export const editConnectionSchema = z.discriminatedUnion("action", [
  z.object({ expectedVersion: version, action: z.literal("withdraw") }).strict(),
  z.object({ expectedVersion: version, action: z.literal("set_attribution"), attributionConsent: z.boolean() }).strict(),
]);
export const connectionSchema = z.object({
  id, circleId: id, member: z.object({ userId: id, displayName: z.string() }),
  status: z.enum(["pending", "active", "declined", "withdrawn"]),
  acknowledged: z.boolean(), otherAcknowledged: z.boolean(), attributionConsent: z.boolean(),
  version,
});
export const connectionsSchema = inviteListSchema.extend({ connections: z.array(connectionSchema) });

export const reportInputSchema = z.object({
  circleId: id, subjectId: id.nullable(), matchId: id.nullable(), category: reportCategory,
  note: text(2000), block: z.boolean(),
}).strict();
export const reportSchema = z.object({
  id, circleId: id, reporterId: id, subjectId: id.nullable(), matchId: id.nullable(),
  category: reportCategory, note: z.string(), block: z.boolean(), status: z.enum(["open", "resolved"]),
  createdAt: instant,
});
export const curatorReportSchema = reportSchema.extend({ resolutionNote: z.string().nullable(), resolvedBy: id.nullable() });
export const resolveReportSchema = z.object({
  expectedStatus: z.enum(["open", "resolved"]), resolution: text(2000),
}).strict();
export const reviewMembershipSchema = z.object({
  expectedVersion: initialVersion, path: path.exclude(["invited"]),
  action: z.enum(["admit", "waitlist", "reject", "start-review"]),
  publicReason: text(1000), privateNote: text(2000).nullable().optional(),
}).strict();
export const membershipModerationSchema = z.discriminatedUnion("action", [
  z.object({ expectedVersion: version, action: z.literal("suspend"), reason: text(1000) }).strict(),
  z.object({ expectedVersion: version, action: z.literal("restore"), reason: text(1000),
    status: z.enum(["admitted", "waitlisted"]) }).strict(),
]);
export const updateAllowanceSchema = z.object({ expectedVersion: version, allowance: z.number().int().min(0).max(2147483647) }).strict();
export const curatorOverviewQuery = z.object({
  circleId: id.optional(), applicationId: id.optional(), limit: z.coerce.number().int().min(1).max(100).optional(),
}).strict();
export const curatorOverviewSchema = z.object({
  circle: circleSchema,
  counts: z.object({ admitted: z.number(), waitlisted: z.number(), underReview: z.number(), openReports: z.number() }),
  members: z.array(z.object({ membership: membershipSchema, displayName: z.string().nullable(), profileComplete: z.boolean() })),
  applications: z.array(z.object({
    membership: membershipSchema, application: applicationSchema.extend({ privateReviewNote: z.string().nullable() }),
    profile: profileSchema.nullable(), evidence: z.array(evidenceSchema), history: z.array(z.object({
      action: z.string(), actorId: id.nullable(), createdAt: instant, metadata: z.record(z.string(), z.unknown()),
    })),
  })),
  invites: z.array(inviteSchema), reports: z.array(curatorReportSchema),
  blocks: z.array(z.object({ blockerId: id, blockedId: id, createdAt: instant })),
  currentRound: currentRoundSchema.nullable(), rounds: z.array(currentRoundSchema),
  activeRound: currentRoundSchema.nullable(), activeRoundId: id.nullable(),
  activeMatchId: id.nullable(), completedMeetings: z.number().int().nonnegative(),
  runs: z.array(z.object({
    id, roundId: id, kind: z.enum(["initial", "rematch", "expire", "close"]), createdAt: instant,
    result: z.record(z.string(), z.unknown()),
  })),
  unresolvedMatchIds: z.array(id),
  venues: z.array(z.object({ id, circleId: id, name: z.string(), address: z.string(), city: z.string(),
    sourceUrl: url, checkedAt: instant, active: z.boolean(), version })),
});

// Paths omit /api. Token inspection validates a body without creating a receipt.
export const memberEndpoints = [
  { method: "GET", path: "me", input: null, output: meSchema },
  { method: "PUT", path: "me/profile", input: profileInputSchema, output: meSchema },
  { method: "POST", path: "me/evidence", input: evidenceInputSchema, output: evidenceSchema },
  { method: "PUT", path: "me/evidence/:id", input: evidenceUpdateSchema, output: evidenceSchema },
  { method: "DELETE", path: "me/evidence/:id", input: evidenceDeleteSchema, output: z.object({ id, revision: version }) },
  { method: "POST", path: "applications", input: applicationInputSchema, output: applicationStatusSchema },
  { method: "PUT", path: "applications/me", input: applicationUpdateSchema, output: applicationStatusSchema },
  { method: "GET", path: "applications/me", input: null, output: applicationStatusSchema },
  { method: "POST", path: "memberships/withdraw", input: withdrawMembershipSchema, output: membershipSchema },
  { method: "GET", path: "circle", input: null, output: circleDirectorySchema },
  { method: "GET", path: "circle/members/:id", input: null, output: memberDetailSchema },
  { method: "GET", path: "connections", input: null, output: connectionsSchema },
  { method: "POST", path: "connections", input: assertConnectionSchema, output: connectionSchema },
  { method: "POST", path: "connections/:id/respond", input: respondConnectionSchema, output: connectionSchema },
  { method: "PUT", path: "connections/:id", input: editConnectionSchema, output: connectionSchema },
  { method: "GET", path: "invites", input: null, output: inviteListSchema },
  { method: "POST", path: "invites", input: issueInviteSchema, output: issuedInviteSchema },
  { method: "POST", path: "invites/:id/reissue", input: inviteActionSchema, output: issuedInviteSchema },
  { method: "POST", path: "invites/:id/revoke", input: inviteActionSchema, output: inviteSchema },
  { method: "POST", path: "invites/inspect", input: inspectInviteSchema, output: inviteInspectionSchema, readOnly: true },
  { method: "POST", path: "invites/redeem", input: redeemInviteSchema, output: membershipSchema },
  { method: "POST", path: "reports", input: reportInputSchema, output: reportSchema },
  { method: "GET", path: "curator/overview", input: curatorOverviewQuery, output: curatorOverviewSchema },
  { method: "POST", path: "curator/memberships/:id/review", input: reviewMembershipSchema, output: membershipSchema },
  { method: "POST", path: "curator/memberships/:id/status", input: membershipModerationSchema, output: membershipSchema },
  { method: "PUT", path: "curator/memberships/:id/allowance", input: updateAllowanceSchema, output: membershipSchema },
  { method: "POST", path: "curator/reports/:id/resolve", input: resolveReportSchema, output: curatorReportSchema },
] as const;

export const memberSchemas: Partial<Record<string, z.ZodType>> = Object.fromEntries(
  memberEndpoints.flatMap(({ method, path, input }) => input ? [[`${method} /${path}`, input]] : []),
);

export type Me = z.infer<typeof meSchema>;
export type Membership = z.infer<typeof membershipSchema>;
export type MemberProfile = z.infer<typeof profileSchema>;
export type ProfileInput = z.infer<typeof profileInputSchema>;

export function profileInput({ profile, settings }: Me): ProfileInput {
  return {
    expectedVersion: profile?.version ?? 0,
    displayName: profile?.displayName ?? '',
    bio: profile?.bio ?? '',
    city: profile?.city ?? '',
    timezone: profile?.timezone ?? 'America/Toronto',
    links: profile?.links ?? [],
    nicheTags: profile?.nicheTags ?? [],
    formatTags: profile?.formatTags ?? [],
    stage: profile?.stage ?? null,
    strengthTags: profile?.strengthTags ?? [],
    needTags: profile?.needTags ?? [],
    // For the demo, everyone is available to everybody until they switch it off.
    cardShare: profile?.cardShare ?? true,
    aiConsent: settings?.aiConsent ?? true,
    pairEvidenceConsent: settings?.pairEvidenceConsent ?? true,
    followerCount: settings?.followerCount ?? null,
    followerReportedAt: settings?.followerReportedAt ?? null,
    travelNote: settings?.travelNote ?? null,
  };
}
export type Evidence = z.infer<typeof evidenceSchema>;
export type CircleDirectory = z.infer<typeof circleDirectorySchema>;
export type MemberDetail = z.infer<typeof memberDetailSchema>;
export type Connections = z.infer<typeof connectionsSchema>;
export type CuratorOverview = z.infer<typeof curatorOverviewSchema>;
