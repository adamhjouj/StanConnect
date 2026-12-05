# Stan Connect — complete MVP implementation handoff

Status: implementation specification, December 5, 2026. The application is not yet built. This file is self-contained; the implementing agent does not need to open other project documents to build the MVP.

## 1. Instructions to the implementing agent

Build **Stan Connect**, a responsive web app that introduces local content creators through genuine existing relationships and curated creator circles. Deliver the complete required scope in this file, including persistent data, authentication, authorization, failure behavior and verification. Start with one Toronto circle and roughly 6–10 consenting real contacts of the three-person team. There is no preexisting user population to assume.

The successful journey is: a member personally invites someone they know; the intended recipient verifies their email and completes a profile; a valid invitation automatically admits them; they opt into a round; the app recommends a suitable new person with truthful relationship context and three evidence-backed reasons; both accept; both confirm the same cafe/time proposal version; they exchange private messages and later independently report whether they met. Conversation, friendship, advice, motivation and optional filming all count. No content deliverable is required.

Source precedence: this handoff incorporates the latest explicit directions and supersedes conflicting decisions in the earlier architecture/build documents. The concept source is **Tab 4** of the [hackai Google Doc](https://docs.google.com/document/d/1C0zvvMd6AXIYE_Z2GQ0HO0pE2pZDGqr7WJKwNs5RJ2M/edit?tab=t.yid9ayuhgf7r), represented by the supplied transcript. Do not revive earlier daily-post challenges, series membership, automatic expulsion or a generic account-lookup product.

At handoff preparation, this project contained only Git metadata and two planning Markdown files, with no application stack, commits or applicable ancestor/project `AGENTS.md`. Recheck local instructions and preserve any new unrelated work before implementation. Use the locked stack below for this greenfield application. Provider configuration is an external setup dependency, not an unresolved product decision. Never manufacture credentials, people, evidence or working integrations to hide a dependency.

## 2. Locked scope, defaults and boundaries

| Area | Required decision |
| --- | --- |
| Product name | Stan Connect; internal groups are creator circles. No claim of official Stan endorsement or API access. |
| Cohort | One private Toronto creator circle, curated by the user, Leon and Parth; seed only real opt-in people. |
| Cadence | Weekly by default; curator can choose 14 days. Round creation/execution/expiry are manual in MVP. Every round requires a fresh opt-in. |
| Admissions | Curator-reviewed founding/established members; automatic admission through a valid personal invite after profile completion; private public-application waitlist with curator review for emerging or established applicants. |
| Invite allowance | Two per admitted member by default: redeemed invitations consume capacity permanently; outstanding unexpired invitations reserve it. Revoked/expired unused invitations release capacity. |
| Creator stage | Self-described `emerging`, `building`, `established`; no follower minimum. Audience size is optional, dated and explicitly self-reported. |
| Matching | Deterministic small-pool pairing, hard local/intent/availability/venue eligibility, fairness and genuine known-path preference. No vector infrastructure. |
| Meeting | 45-minute dated slots; cafes only; configurable minimum lead default 30 minutes. Both approve one exact version. No reservation claim. |
| Relationship support | Member profiles inside the circle and private persistent match messaging, polled every five seconds while visible. No public empty directory. |
| AI | Summaries and three reasons grounded in supplied text/profile evidence; 0–2 optional video ideas; inspectable evidence IDs/quotes; cached deterministic fallback. |
| Completion | Mutual self-reported attendance; one modest completed-meeting badge. No guaranteed access, growth promises or automatic moderation consequences. |
| Optional feature | Shared selfie is a later extension; completion must work without media. Private Storage is not a required dependency for the text MVP. |

Required screens/workflows include profile onboarding, all three admissions routes, invitations/cap display, member profiles, round opt-in, matching, introductions, versioned plans, messages, completion, cancellation/rematch, report/block, and curator operations. Required AI assistance must be attempted through a working provider configuration and tested; API failure must still leave the product usable.

Explicit non-goals: a social feed/group-chat clone; mandatory videos or publishing; daily challenges; automated expulsion; follower gates; automatically fetched Instagram content; imported follow graphs; scraping; expensive dinners; restaurant reservations; voice booking; payments; native apps; vector search; global ML optimization; automated weekly jobs/reminders; a Stanley integration. No Stanley API or social-account access has been established. Do not render future features as functional controls.

The team's advantages are their own creator experience and genuine contacts. Leon's roughly 200k Instagram followers are user-reported. Leon and Parth are described as tech creators with audiences; do not invent further numbers, profiles, endorsements, relationships or traction. Matching has precedents such as [Lunchclub](https://lunchclub.com/); differentiate through creator-specific evidence and the trusted-introduction-to-confirmed-coffee loop rather than claiming to invent introductions.

## 3. Stack and runtime architecture

| Layer | Implementation |
| --- | --- |
| App | Next.js App Router, TypeScript, Tailwind CSS and shadcn/ui. Server-render initial authorized reads; client components for forms, polling and pending states. |
| Identity | Supabase Auth email OTP using code entry; server-verified sessions. No password or social OAuth dependency. |
| Data | Supabase Postgres; SQL migrations, RLS and narrow transactional RPCs. Zod validation at API boundaries. |
| Server | Next.js route handlers; user-session Supabase client for authorized RPCs/reads; administrative client only for trusted bootstrap/operations that explicitly require it. |
| AI | Server-side OpenAI Responses API Structured Outputs with Zod; configurable supported model; strict evidence validation and timeout. |
| Updates | Postgres message persistence plus five-second visibility-aware polling. No realtime dependency. |
| Hosting | Vercel-compatible Next.js deployment; hosted Supabase. Local app may use a development Supabase project or local Supabase CLI stack. |
| Optional media | Supabase private Storage if selfie extension is subsequently implemented; absent from required text MVP. |

```mermaid
flowchart LR
  U[Member browsers] --> N[Next.js screens and authenticated API]
  C[Curator browser] --> N
  N --> A[Supabase Auth]
  N --> D[(Postgres RLS and transactional RPCs)]
  N --> O[OpenAI Responses: consented evidence only]
  O --> N
  D --> T[Cached brief or deterministic template]
  T --> N
```

Database transactions own invitation capacity/redemption, membership transitions, pair allocation, plan versions, approvals and attendance reporting. AI writes no eligibility, membership, relationship or meeting state. Calls to external services never run while holding database transaction locks.

## 4. People, rights and the real-known-person model

| Persona | Rights |
| --- | --- |
| Visitor | Product explanation, sign-in and private application entry point. No member directory or circle membership data. |
| Verified applicant | Own profile/evidence, application and status; can inspect/redeem only an invitation bound to their verified email. |
| Admitted member | Consented profiles in their circle; own invitations and allowance; round opt-in; own matches/messages/plans; assert a real known connection; report/block. No access to others' emails, applications, exact availability or private feedback. |
| Curator | Circle-scoped admissions/application review, founding admission, invite oversight, venue/round management, suspension and private safety review. Explicit audited match troubleshooting access. No ability to fabricate attendance. |
| Bootstrap operator | Trusted server/SQL access only to provision the circle and curator UUIDs. Not an assignable browser role. |

All three teammates are founding curators scoped to the one circle. Record their actual verified Auth UUIDs in protected role rows; their names alone do not grant authority. No super-admin UI, per-post moderators or points-based privileges are required.

“Someone you know” means a person with a recorded, mutually acknowledged existing connection: a personal inviter and recipient who both attest they know each other, or two members who explicitly acknowledge a preexisting connection. A shared circle, shared niche, common follow, model inference or matching recommendation is not evidence that people know one another. This is self-attestation, not independent identity verification.

Hypothetical example only: **you and Maya were personally invited by Leon**. If the real records and consent support it, display “Both invited by Leon.” The algorithm recommended the introduction; display “Leon recommends you meet” only if a separate actual pair endorsement exists. Pair endorsements are outside MVP, so do not use that wording anywhere.

Use these contexts in priority order, always subject to permission:

1. **Mutual existing connection:** A and B each have an active mutually acknowledged known edge to K. If both edges are personal invitations from K, say “Both invited by K”; otherwise “You both know K.” Do not imply K approved the pair.
2. **Recorded extended invitation path:** no eligible common known person, but a consented invitation-edge path of three edges connects A to B within the circle. Display the actual arrows and “Connected through this invitation path.” A chain is a recorded path, not a claim that everyone on it knows the endpoints.
3. **Circle recommendation:** no disclosable path; say “Recommended from your Toronto creator circle,” then explain supplied content/intent fit. Never invent a mutual contact to strengthen the theme.

Rank using only currently consented, mutually acknowledged edges in this circle. Do not use hidden private paths to secretly boost a candidate. Exclude directly known A–B pairs from new-introduction matching; their relationship can already continue through member profiles. A–K–B common connection is different from A already knowing B. Suppress blocked, withdrawn or suspended intermediaries and any attribution whose consent is withdrawn. Store provenance IDs and the computed context with the match for audit; recheck current sharing rights before display.

## 5. Admission, invitations and organic growth

### 5.1 Three admission flows

**Founding/established:** a verified creator completes their own profile. A curator personally reviews the supplied work and admits them through the curator console. Founding records display “Admitted by founding curators,” without a fabricated inviter. No audience-size threshold applies.

**Personal invite:** an admitted, nonsuspended member attests that they personally know the intended recipient and issues a recipient-specific link. The recipient signs in with that exact email, sees the actual inviter, acknowledges knowing them, and completes the profile. Final redemption atomically admits the recipient and records the relationship. It does **not** enter a curator-approval queue. A suspended/withdrawn membership cannot be revived by an invite; a curator must resolve it. An ordinary waitlisted or rejected application can be superseded by a valid personal invite unless a suspension is recorded.

**Public application:** after sign-in/profile completion, submit a private application with creator links and a short effort statement. Enter `waitlisted`; curators can move it to `under_review`, then `admitted`, `waitlisted` or `rejected`. Emerging creators can demonstrate effort, consistency or thoughtful work without follower counts. No empty public network promises immediate matching. A curator admission records the actual reviewer; it does not assert a personal friendship.

Profile completion requires display name, Toronto city, at least one niche/format tag, stage, a short bio, at least one strength and one need/interest, timezone and consent to share the card within the circle. Excerpts are encouraged, 0–3 allowed; missing content must stay unknown rather than block a conversation-oriented member. Round entry additionally requires at least one intent, dated slot, acceptable cafe and consent to share the selected pair evidence. AI processing is a separate optional consent; use the deterministic path if either person declines it.

### 5.2 Allowance and token accounting

Default `invite_allowance = 2` per admitted membership. This is lifetime redeemed capacity plus temporary outstanding reservations, not two new invites every round. Invitation count used = number of `redeemed` invitations plus `issued` invitations with `expires_at > database_now`. Display “used / reserved / available.” Invitations are not required to unlock a first match or continued participation.

Under a circle transaction lock and sponsor membership row lock, normalize expired invitations, recheck sponsor status, count used/reserved and issue only if below allowance. No browser insert/update grants exist for invitations or allowance. All issuance, revocation, reissue, redemption and suspension follow that same lock protocol, so concurrent issuance/resend cannot exceed the cap.

- Issue a 32-byte cryptographically random token; store only its SHA-256 hash. Default expiry is seven days. Return its copyable link once; the app never sends email/messages on the member's behalf.
- One outstanding invitation per sponsor/circle/normalized recipient email. A repeated issue returns the existing invitation metadata, never another reserved slot. A lost token is handled by explicit reissue.
- Reissue an unused invitation in one transaction: revoke the old token, create a new invitation for the same recipient, preserve one reserved capacity unit. Never allow the old and new token simultaneously. Link the rows with `replaces_invite_id` for audit. No resend operation can alter the recipient.
- Revoke an unused invitation: state becomes `revoked`, reservation released. Expiry is enforced by database time even before housekeeping updates its state; expired unused reservations release capacity. Reissue after expiry counts as a new reservation subject to the cap.
- Redeem only after verified recipient/email/relationship/profile checks. Lock and revalidate expiry, sponsor eligibility and recipient state; atomically set redeemed recipient/time, admit membership, record sponsorship and known edge, and create the recipient's default allowance. Redeemed capacity remains consumed even if that recipient later leaves; this prevents churn bypasses.
- A redeemed invitation cannot be revoked/reissued. If an already-admitted person opens an unused invite, revoke it as `already_member`, release the reservation and return their existing membership; do not invent retroactive sponsorship. They can acknowledge an existing connection through the separate member flow.
- Suspension/withdrawal of a sponsor revokes their unredeemed invitations. Existing admitted recipients remain admitted unless independently moderated. Historical provenance remains auditable, but unsafe/unconsented attribution is suppressed.
- A curator may change allowance only to a value at least the current used+reserved total. Lowering it cannot invalidate a redeemed membership.

Every mutation has a request UUID and a body hash receipt. Redemption retry by the same authenticated recipient returns the same admitted membership without consuming capacity twice, even with a new request UUID; a different recipient gets a generic invalid-invitation response. Issuance receipts never retain plaintext tokens. If its first response is lost, a retry returns `link_reissue_required` and the invite ID; explicit reissue rotates the token without consuming extra capacity. Never log tokens, recipient emails or copy links.

### 5.3 Connection acknowledgement outside invitations

An admitted member can open another member's profile and select “We already know each other.” Create a pending assertion with one acknowledgement; the other member can acknowledge or decline from their connections/invitations screen. Only two acknowledgements make an edge active for context/ranking. Either can withdraw or hide attribution. No automatic inference from follows or messages. This flow records an existing relationship; it is not a way to endorse a proposed match.

## 6. Information architecture and UI behavior

Use a calm, creator-focused interface with readable type, generous form spacing, restrained warm neutrals and one accent color. Prioritize the person, why to meet, then the plan. Use accessible semantic controls, visible focus, 44px touch targets, inline errors and a single dominant action per state. At 375px the content must fit without horizontal scrolling; plan buttons stack and the message composer remains usable above the keyboard. Avoid invented follower counters, stock testimonials, feeds, empty global maps and decorative engagement metrics.

Authenticated navigation: **Circle · This round · Connections & invites · Profile**, with Curator visible only for curators. An active match is prominent on the round page. The app shell routes applicants to onboarding/status, admitted users to their circle, and curators to either member mode or the scoped console. Never render another user's private state in a shared cache.

| Route/screen | Hierarchy, controls and states |
| --- | --- |
| `/` | Stan Connect purpose, broad relationship outcomes, sign-in and apply. Explain private curated Toronto launch; no public member directory. |
| `/sign-in` | Email → OTP code form, masked destination, resend cooldown, validation/expired-code/delivery failure. Keep only a same-origin return path; never log invite query tokens. |
| `/invite/[token]` | Before authentication, generic invitation prompt. After verified-email inspection, show inviter/circle/expiry and acknowledgement checkbox. Mismatch/revoked/expired states expose no recipient email; offer sign-in with the right account or public application. Incomplete profile links to onboarding; final “Join circle” redeems automatically. |
| `/onboarding` | Profile essentials, creator references, strengths/needs, 0–3 supplied excerpts, sharing and AI consents; save draft, complete profile. Mark links as references, not analyzed. Preserve a pending invitation in memory/session storage only until redemption, then clear it. |
| `/apply` | Private effort statement and source links; submit waitlist application; no follower threshold. Existing status shows waitlisted/review/rejected/admitted next step. |
| `/application` | Own status, reviewer-safe explanation, edit/resubmit after rejection, withdraw. Never show other applicants or private curator notes. |
| `/circle` | One circle title/city/cadence, current round CTA, consented member cards and actual provenance labels. Before cohort exists show “Your founding circle is being formed”; applicant cannot access it. |
| `/circle/members/[userId]` | Consented bio, niche/format/stage, strengths/needs, creator links, approved summary and evidence only if separately circle-shared. Default excerpts are pair-only. Existing-connection request, report/block. No email, exact availability, private application or hidden network. |
| `/connections` | Own invitation allowance and status; recipient-specific issue/revoke/reissue controls, one-time link display; pending connection acknowledgements, active consented connections and attribution controls. Small private recipient labels visible only to their sponsor. |
| `/rounds/[roundId]` | Deadline/timezone, intents, dated slots and acceptable cafes; join/withdraw; opted-in status. After matching: active match CTA, paused/rejoin CTA or precise waitlist reason. No partner: explain next-round priority; no fake suggestions. |
| `/matches/[matchId]` | Partner card; actual context; exactly three reason cards with source chips/unknown labels; optional video ideas; RSVP with deadline. After both accept, plan panel is primary; version/time/cafe/source/check date; approval status; edit/approve/cancel; persistent message thread. After end, independent attendance form and honest completion state. |
| `/profile` | Edit own fields/evidence/consents, preview approved summary; explain ordinary edits affect next round. Consent withdrawal can cancel/redact current participation. Sign out and request deletion. |
| `/curator` | Cohort counts and alerts, application review queue, founding admission, invitations overview, venues, current round, private reports. Show real counts, not seed fixtures as traction. |
| `/curator/applications/[id]` | Supplied evidence/effort, status history, review/admit/waitlist/reject with reason; suspension is a separate explicit action. Valid personal invites do not appear as approval work. |
| `/curator/rounds/[id]` | Eligibility/known-path preview, frozen snapshot/run receipts, initial run, expire, rematch, unresolved meetings and close; unmatched reasons. Confirm destructive cancellation scope visibly. |
| `/curator/venues` | Add/edit/deactivate real Toronto cafes with address, link and team check date. No invented hours, prices, availability or booking controls. |
| `/curator/reports` | Private safety/deletion queue, block/suspension context, audited resolution; no public ratings or attendance override. |

All protected screens have a loading skeleton, authorized empty state, inline retryable error and success confirmation. Inaccessible match/member resources return a generic not-found view. Accept/approve buttons show pending state and disable duplicate clicks while the request runs; a conflict refetches authoritative state rather than pretending success. An AI timeout shows the template immediately. Declined/expired/cancelled matches show terminal status and a deliberate rejoin action when eligible. Message loading failure preserves the draft and offers retry; poll only when visible and back off after failures.

## 7. Complete logical data contract

### 7.1 Conventions

UUIDs identify entities and Auth users. All times are UTC `timestamptz`, all versions are positive integers except a match's initial proposal version 0. Display dates in the user's IANA timezone, default `America/Toronto`; persist slot instants so DST does not create ambiguous matches. Arrays of IDs/tags are bounded and validated; use normalized lowercase tag keys. URLs allow only `https/http`, render safely and are never fetched by default. Every mutable table has `created_at`, `updated_at`; immutable events have `created_at`. JSONB snapshots have `schema_version = 1` and server validation. Missing values are null, not invented defaults.

Auth UUID FKs reference `auth.users(id)`. Deletion is processed by the trusted operator before Auth deletion to redact content and preserve minimal pseudonymous match-history IDs as disclosed. No automatic cascade may destroy safety/audit or no-repeat history unexpectedly. User-visible logical deletion suppresses the profile immediately.

| Table | Fields/types and constraints | Visibility |
| --- | --- | --- |
| `circles` | `id uuid PK`, `name text`, `city text = Toronto`, `timezone text`, `cadence_days int IN (7,14)`, `active bool`, `is_demo bool default false`, `version int`. | Admitted members in circle; curators. Public welcome uses static product text. |
| `curator_roles` | `(circle_id uuid FK,user_id uuid FK) PK`, `granted_by uuid nullable`, `granted_at timestamptz`; bootstrap grants only. | Own role/scoped curator reads; no browser writes. |
| `creator_cards` | `user_id uuid PK/FK`, display name/bio `text` bounded 80/500 chars, `city text`, `timezone text`, creator `links jsonb` max 3, `niche_tags text[]` max 5, `format_tags text[]` max 5, `stage text` enum, `strength_tags/need_tags text[]` max 5 each, `card_share bool`, `version int`, `deleted_at nullable`. | Owner; admitted same-circle members while card sharing active; scoped curator. |
| `creator_settings` | `user_id uuid PK/FK`, `ai_consent bool`, `pair_evidence_consent bool`, `follower_count bigint nullable CHECK >=0`, `follower_reported_at nullable`, `travel_note text nullable`, `profile_complete bool` computed/validated server-side, `version int`. No role fields. | Owner; curator only where operationally needed. No circle-wide access. |
| `content_evidence` | `id uuid PK`, `owner_id uuid FK`, `kind text IN (caption,transcript,profile_note)`, `text text <=2000 chars`, `source_url text nullable`, `revision int`, `pair_share bool`, `circle_share bool default false`, `deleted_at nullable`; max 3 active rows/owner enforced under owner lock. | Owner; separately consented circle excerpts via projection; match snapshot for pair; curator disclosed access. |
| `creator_summaries` | `user_id uuid PK/FK`, `input_hash text`, `schema/prompt/model_version text`, `result jsonb nullable`, `status text IN (idle,generating,ready,fallback)`, `lease_until timestamptz nullable`, `approved_at nullable`, `origin text IN (ai,template)`, `version int`. | Owner; approved summary only in card projection. |
| `memberships` | `(circle_id uuid FK,user_id uuid FK) PK`, `path text IN (founding,curator,invited,application)`, `status text IN (profile_pending,waitlisted,under_review,admitted,rejected,withdrawn,suspended)`, `invite_id uuid nullable UNIQUE`, `invite_allowance int default 2 CHECK >=0`, `admitted_at nullable`, `reviewed_by uuid nullable`, `public_reason text nullable`, `version int`. | Own status; member-safe directory projection; curator. |
| `applications` | `id uuid PK`, unique `(circle_id,user_id) FK membership`, `effort_statement text <=2000`, `source_links jsonb max3`, `private_review_note text nullable`, `submitted_at`, `version int`. | Applicant-safe projection excludes private note; curator. |
| `invites` | `id uuid PK`, `circle_id`, `sponsor_id`, composite FK to membership; `recipient_email_normalized text`, `token_hash text UNIQUE`, `expires_at`, `status text IN (issued,redeemed,revoked,expired)`, `sponsor_ack_at`, `sponsor_attribution_consent bool`, `recipient_id uuid nullable`, `recipient_ack_at nullable`, `redeemed_at nullable`, `replaces_invite_id uuid nullable FK`, `close_reason text nullable`. Index sponsor/status/expiry and recipient lookup. A partial unique index prevents two `issued` rows for the same sponsor/circle/email; normalize expiry before issuance. | Sponsor-safe metadata/own recipient label; intended verified recipient via token-inspection RPC; curator. Hash never returned. |
| `sponsorships` | `id uuid PK`, `invite_id uuid UNIQUE FK`, `circle_id`, `sponsor_id`, `recipient_id`, each FK membership, `sponsor_ack_at`, `recipient_ack_at`, both attribution consent flags; check sponsor != recipient. Immutable source provenance, consents mutable. | Consented circle/path projection; involved users; curator. No email. |
| `known_connections` | `id uuid PK`, `circle_id`, ordered `a/b uuid` membership FKs, CHECK a<b, UNIQUE circle/a/b, `a_ack_at/b_ack_at nullable`, `status text IN (pending,active,declined,withdrawn)`, each attribution consent flag, `source_invite_id nullable FK`, `version int`. Active requires both acknowledgements. Invitation redemption activates its actual known edge. | Involved users; only active consented context projection to members; curator. |
| `venues` | `id uuid PK`, `circle_id FK`, `name/address/city text`, `source_url text`, `checked_at timestamptz`, `active bool`, `version int`. | Admitted circle members/curator; no claim of live availability. |
| `rounds` | `id uuid PK`, `circle_id FK`, `starts_at/ends_at/opt_in_cutoff`, `min_lead_minutes int default30 CHECK >15`, `response_window_minutes int default720`, `planning_window_minutes int default1440`, `status text IN (open,locked,matched,closed)`, `algorithm_version text`, `snapshot_hash nullable`, `version int`. Require cutoff <= start < end and response window < planning window. Unique circle/starts_at; partial unique circle where status != closed. | Admitted members; curator. |
| `round_entries` | `(round_id,user_id) PK/FKs`, `opt_state text IN (joined,withdrawn)`, `pool_state text IN (eligible,paused,allocated,finished)`, `intents text[]`, `slots jsonb`, `venue_ids uuid[]`, `stage_limits text[] nullable`, `stage_preference text nullable`, `snapshot jsonb`, `snapshot_hash text`, `prior_unmatched int`, `waitlist_reason text nullable`, `version int`. | Own live entry; curator; pair-safe frozen subset only through match. |
| `matches` | `id uuid PK`, `round_id FK`, canonical `a/b uuid` round-entry FKs, CHECK a<b, UNIQUE round/a/b, UNIQUE id/round, `status text` from section 9, `response_deadline/planning_deadline`, `suggested_slot jsonb`, `current_version int default0`, `scheduled_version int nullable`, `context_snapshot jsonb`, `plan_notice text nullable`, `run_id uuid FK`, `version int`. | Pair; curator with audit. |
| `match_members` | `(match_id,user_id) PK`, `round_id`, composite FK match/round, FK round/user entry, `response text IN (pending,accepted,declined)`, `responded_at nullable`, `released_at nullable`. Partial UNIQUE round/user WHERE released_at IS NULL. | Pair projection; curator. No direct client writes. |
| `match_briefs` | `match_id uuid PK/FK`, `input_snapshot jsonb`, `input_hash text`, prompt/schema/model versions, `result jsonb nullable`, `origin text IN (ai,template)`, `status text IN (idle,generating,ready,fallback,redacted)`, `lease_until nullable`, `error_code nullable`. | Pair only; curator disclosed troubleshooting. |
| `proposals` | `(match_id,version) PK`, `venue_id FK`, immutable `venue_snapshot jsonb`, `start_at/end_at`, `timezone text`, `author_id uuid nullable FK`, `origin text IN (system,member)`, `planning_deadline`, `created_at`; check end=start+45min. | Pair/curator. Immutable after insert. |
| `plan_approvals` | `(match_id,proposal_version,user_id) PK`, FK proposal, composite FK match/user member, `approved_at`. | Pair/curator. Historical rows retained; only current version counts. |
| `match_messages` | `id uuid PK`, `match_id FK`, `author_id uuid`, composite FK match/author member, `body text` 1–1000 chars, `client_message_id uuid`, UNIQUE author/client_message_id, `created_at`. Stable cursor `(created_at,id)`. | Pair/curator disclosed access; hidden if blocked. |
| `meeting_reports` | `(match_id,user_id) PK`, composite FK member, `proposal_version int` FK proposal, `answer text IN (met,did_not_meet)`, `submitted_at`. Immutable first answer; correction request via report. | Own answer; counterpart sees status only; curator. |
| `safety_reports` | `id uuid PK`, `circle_id`, `reporter_id`, `subject_id nullable`, `match_id nullable FK`, `category text IN (safety,incorrect_evidence,attendance_correction,deletion,other)`, `note text <=2000`, `block bool`, `status text IN (open,resolved)`, `resolution_note text nullable`, `resolved_by nullable`. Self-subject allowed only for deletion. | Reporter safe projection; curator. No subject disclosure of private note. |
| `member_blocks` | `(circle_id,blocker_id,blocked_id) PK`, membership FKs, CHECK different users, `created_at`. No unblock UI in MVP; curator-assisted resolution. | Blocker/curator; matching exclusion in both directions. |
| `round_runs` | `id uuid PK`, `round_id FK`, `request_id uuid`, `kind text IN (initial,rematch,expire,close)`, actor UUID, `input_hash`, `result jsonb`, UNIQUE round/request. | Curator; member reads only their resulting state. |
| `mutation_receipts` | `(actor_id,operation,request_id) PK`, `body_hash text`, `result jsonb` containing IDs/status/version only, `created_at`. No tokens, message bodies or excerpts. | Server/RPC only; no client queries. |
| `audit_events` | `id uuid PK`, circle/actor/target UUIDs, action text, state/version metadata JSONB, timestamp. No raw message/evidence/token/secret text. | Curator/trusted operator; no member enumeration. |

### 7.2 Snapshot and invariant contract

`round_entries.snapshot` freezes profile version, approved tags/stage/preferences, intents, slot instants, allowed venues, consent flags, supplied evidence IDs/revisions/text and prior-unmatched count at initial run. Generate stable evidence IDs for profile fields, for example `profile:<user UUID>:<card version>:strength_tags`, and excerpt IDs `excerpt:<evidence UUID>:<revision>`. Sort keys/arrays canonically before hashing. Store exact input snapshots in pair briefs so citations remain inspectable; regular profile edits affect subsequent rounds, not existing offers. Consent withdrawal/redaction is the exception: cancel active participation and remove affected evidence/derived text from shared snapshots/caches while retaining minimal IDs/hashes.

- A committed match has exactly two member rows equal to designated a/b; enforce with a deferred constraint trigger plus transactional RPC validation. Nobody can insert an arbitrary third member.
- Partial allocation uniqueness prevents multiple live matches per person per round. Decline/expiry/cancellation releases both allocations once. Completed/disputed/unconfirmed participants become `finished`, preventing same-round rejoin even if allocation is later released.
- An offered historical a/b pair is excluded from future pairing by default, including declined/expired offers. No-repeat applies across this circle's rounds. No automatic override or invented replacement when the pool runs out.
- All known-edge and sponsorship participants belong to the same circle. An invitation's recipient, membership invite ID and sponsorship recipient must agree. Curator roles and allowances are never user-editable profile fields.
- Foreign keys enforce proposal/member membership on approvals/reports; current-state/version checks occur under a match lock. Two approvals must belong to different designated users.
- For this small one-circle MVP, serialize workflow writes with a transaction-scoped advisory lock keyed by circle ID, then affected membership/round/match rows in UUID order. Use the same protocol for invitation operations, eligibility changes, matching, blocks, suspension, consent withdrawal and plan transitions. This avoids eligibility races and opposing lock orders. Multi-circle profile changes acquire affected circle locks sorted by ID.
- Definer RPCs use a fixed empty `search_path`, fully qualified names, restricted execute grants and session-derived `auth.uid()`. Never accept an actor/curator ID as authority. Server-only bootstrap is the explicit exception and is outside member APIs.
- Record mutation receipts and result rows in the same transaction. Same key/body returns the original result; same key/different body conflicts. A failed transaction leaves neither half a match nor a consumed invite capacity reservation.

## 8. Deterministic matching and path labels

Use one `algorithm_version = local-greedy-v1`. Given a frozen snapshot and a supplied evaluation timestamp, preview and execution produce the same output. The committed run uses database time recorded in the run, so tests can replay the decision. Do not call AI during candidate selection.

1. At cutoff, lock the circle/round and freeze joined entries; admit only currently admitted, nonsuspended members with consented cards/pair fields. Joining is optional; membership itself never enrolls anyone.
2. Normalize slot-grid entries to 45-minute UTC intervals, starting on 15-minute boundaries in the circle timezone. Hard-filter to identical slots with start >= run time + configured minimum lead, within the round's meeting window; at least one shared active acceptable venue in Toronto; at least one shared intent. Venue selection expresses willingness to travel without fabricated travel-time estimates. Stage limits pass in both directions when provided.
3. Exclude self, directly known endpoints, blocked pairs in either direction, withdrawn/deleted members, prior offered pairs and anyone already allocated/finished. Current safety/consent overrides frozen eligibility.
4. For each edge, choose its best currently disclosable context: tier 0 common known person, tier 1 three-edge invitation path, tier 2 circle fallback. For multiple paths choose shortest then lexicographically sorted UUID path. A shared inviter gets the exact label “Both invited by X”; otherwise common known person gets “You both know X.” Directional invitation arrows are preserved in extended paths. No label is a pair endorsement.
5. Soft score from creator-approved tags: shared niche +4 once; shared format +2 once; a strength/need overlap +3 per direction, cap +6; compatible stated stage preference +1. Follower count is excluded. AI-extracted tags must be explicitly creator-approved before entering a later round.
6. Process unallocated users by descending consecutive prior-unmatched rounds, ascending candidate count among the initial eligible pool, then UUID. Select their available partner by context tier ascending, score descending, then canonical pair UUID. Repeat; users already allocated are skipped. This deliberately favors genuine mutual connections among otherwise eligible candidates without imposing an artificial network gate on a small cohort.
7. Persist all pairs, allocations, snapshots/context and run receipt atomically; state becomes `matched`. The deterministic greedy approach is inspectable but does not guarantee maximum cardinality/global score. Show preview results honestly; do not add a global optimizer for this cohort.
8. Assign reasons in this order: `no_compatible_partner` if no initial eligible edge existed; `odd_count` if exactly one unallocated user remains from an odd-sized eligible pool and they originally had an eligible edge; otherwise `pool_exhausted`. Store explanatory dimensions without revealing other people's private schedules. Increment consecutive-unmatched priority once at round close for users who received no offer; reset for anyone offered an introduction. Derive this from immutable run history rather than a client counter.

Initial run is allowed once per round; retries with any key return its committed result. `locked` is a transactional transition, not an indefinitely held background job state. A crash rolls back to open. AI generation follows commit. A rematch pass selects only existing frozen entries in `eligible`; never include a live allocation or add new people after cutoff. Revalidate current blocks/consents/venues and current time. No repeat within or across passes.

Decline/expiry/cancel pauses affected entries; the surviving participant must explicitly rejoin. A decliner/nonresponder can also explicitly rejoin later if still admitted and not finished. Entries never churn automatically. An originally unmatched eligible person remains available for a rematch unless they withdraw. If no partner remains, keep a truthful waitlist and next-round priority. Remote rounds and relaxed no-repeat rules are extensions, not silent fallback behavior.

## 9. State machines, exact timing and event behavior

### 9.1 Admission and invitation states

| Entity/event | Before → after | Guards and side effects |
| --- | --- | --- |
| Save incomplete profile/application | No membership → `profile_pending` when an application is started | Self only; no directory access. A mere invitation inspection need not create a membership. |
| Submit public application | `profile_pending/rejected` → `waitlisted` | Complete profile, effort statement and card sharing; private application stored. |
| Begin review | `waitlisted` → `under_review` | Curator only, expected version. |
| Curator decision | `waitlisted/under_review/profile_pending` → `admitted/waitlisted/rejected` | Admit founding/established/application profiles only after completeness checks; record reason/reviewer. |
| Valid personal redemption | No membership or `profile_pending/waitlisted/under_review/rejected` → `admitted` | Complete profile, verified exact recipient, both know attestations, eligible sponsor, valid capacity reservation; no curator review. |
| Withdrawal | Applicant/admitted → `withdrawn` | Self; cancel active matches/entries, revoke unused sponsor invites, suppress card and relationship context. |
| Suspension | Any membership → `suspended` | Curator; cancel active matches, revoke unused sponsor invites, exclude from matching and new messages. No points trigger. |
| Restore | `withdrawn/suspended` → `waitlisted` or `admitted` | Explicit curator decision; never automatic invite revival. Record audit. |
| Issue | No invite → `issued` | Capacity/recipient/sponsor checks; acknowledgement and expiry stored. |
| Redeem | `issued` → `redeemed` | Atomic admission/sponsorship/connection/receipt; permanent consumed capacity. |
| Revoke/reissue | `issued` → `revoked` | Sponsor or curator; release reservation; reissue atomically inserts replacement. |
| Expire | `issued` → `expired` | Database time >= expiry; applies even if persisted housekeeping has not run. |

Invites are otherwise terminal. Same recipient retry after successful redemption returns the existing result. Connection assertion states: one acknowledgement → `pending`; second explicit acknowledgement → `active`; recipient decline → `declined`; either withdrawal → `withdrawn`. A new explicit assertion can reopen declined/withdrawn state with previous acknowledgements cleared. No unilateral active edge.

### 9.2 Round states

`open → locked → matched → closed`. Open entries can be edited/joined/withdrawn before cutoff. The initial matching transaction at/after cutoff freezes input and moves through locked to matched atomically. No new join after cutoff. Withdrawal remains available and overrides eligibility. Admin preview reads only and reserves nothing. Rematch/expire operate within matched; close requires all matches terminal. Completed/disputed records can be closed operationally as described below. Only one nonclosed round is allowed in this MVP circle, so a delayed meeting must be resolved before opening the next round; show this operational limitation rather than dropping it.

### 9.3 Deadline invariants and genuine same-day coffee

Let allocation time be T, selected earliest shared slot start be S, minimum lead L default 30 minutes, response window R default 12 hours, planning window P default 24 hours. A candidate requires S >= T+L. L must exceed 15 minutes and R<P. Persist:

- `response_deadline = min(T+R, S−15 minutes)`.
- `planning_deadline = min(T+P, S−5 minutes)`.
- Enforce `T < response_deadline < planning_deadline < S` for initial allocation. Show actual local deadlines before either RSVP.

A real pairing at **1:00 p.m. for 1:30 p.m. coffee** has response deadline **1:15 p.m.** and planning deadline **1:25 p.m.** Both may accept and approve earlier. This is a genuine same-day meeting, not a simulation. Normal weekly matches retain the longer default windows when their slots allow it. Do not make real participants wait 24 hours merely for a demo distinction.

On an unscheduled proposal edit, new planning deadline is `min(existing planning_deadline, new start−5 minutes)`, never an extension by repeated edits. On a scheduled-plan edit before the old start, reset to `min(edit time+R, new start−5 minutes)` and clear both approvals. Reject an edit if its new deadline <= now or the selected slot is not a shared frozen option. Approvals require database now < current planning deadline and new start; new deadlines are stored on proposals and the match. Scheduled meetings do not expire merely because their former planning deadline passed.

### 9.4 Match and proposal transitions

| From | Event | To / atomic effects |
| --- | --- | --- |
| None | Pair allocation | `offered`; two pending member responses, suggestion S, deadlines, context/brief input snapshots, two allocation rows. |
| `offered` | First valid acceptance before response deadline | Remain offered; record that member accepted. |
| `offered` | Second valid acceptance | `planning`; create immutable proposal v1 from earliest eligible shared slot and lowest-UUID shared active venue, zero approvals. If no future valid option remains, close expired instead. |
| `offered` | Either decline | `closed_declined`; release both allocations, pause both entries. |
| `offered` | Response deadline passes | `closed_expired`; release/pause; a late acceptance cannot revive it. |
| `planning` | One current approval | Remain planning; only approving member's current-version row changes. |
| `planning` | Two distinct current approvals before deadline | `scheduled`; set scheduled version equal to current version. |
| `planning` | Eligible proposal edit before deadline | New immutable version; remain planning, no current approvals; tighten deadline. |
| `scheduled` | Eligible proposal edit before old start | New immutable version; `planning`; clear scheduled version/current approvals and reset bounded deadline. |
| `planning` | Deadline passes or no future valid option remains | `closed_expired`; release/pause both. |
| `offered/planning/scheduled` | Either cancellation, withdrawal, block or suspension | `closed_cancelled`; clear scheduled status, release/pause both. Safety changes can cancel after start; no fabricated attendance result. |
| `scheduled` | First `met` report after end | `completion_pending`; record own answer for final scheduled version. |
| `completion_pending` | Other participant reports met | `completed`; mark entries finished, derive one badge per user. |
| `scheduled/completion_pending` | Any `did_not_meet` report after end | `completion_disputed`; finished entries, no credit; curator review. A second report does not override disagreement. |
| `scheduled/completion_pending/completion_disputed` | Curator closes unresolved record >=48 hours after end | `closed_unconfirmed`; no credit, finished entries. |

Terminal states: `closed_declined`, `closed_expired`, `closed_cancelled`, `completed`, `closed_unconfirmed`. Disputed is operationally unresolved until closed, but is never a rematch pool source. Rematch creates another match; it cannot reopen an old one. Participants in completion/disputed/unconfirmed/finished states cannot rejoin the same round. Release retained completed/disputed allocations at round close, without changing finished eligibility.

**Same-plan rule:** each proposal stores the exact cafe name/address/source snapshot, venue ID, start, end and timezone. All material changes append version N+1; a changed displayed address is material. Approvals for old versions remain historical only. The editor also needs to approve the new version. Under circle/match locks, approval checks expected version, accepted membership, current eligibility, deadline and both participant IDs. Two approvals for different versions never schedule. Return `409 stale_version` for delayed clicks and refetch. An unchanged proposal request is a no-op, not a new version. After the meeting starts, reject edits; allow cancellation/reporting as appropriate. No action claims a booking.

A curator's material venue correction before an affected meeting starts appends a system-authored next proposal version with corrected snapshot and zero approvals. If the venue becomes inactive, select the lowest-UUID other shared active venue for the same slot; if none remains, cancel/release with a clear venue-unavailable notice. Apply the same bounded deadline rules as a member edit; if no approval time remains, expire/cancel rather than preserve a false confirmation. Store the notice in `plan_notice` and show it to both participants on the match screen. Venue edits after a meeting starts do not rewrite its historical agreed snapshot or attendance; retain the corrected venue record for future plans.

### 9.5 Profile, consent, safety and messages

Normal profile/evidence edits increment versions and invalidate the owner summary cache; existing round/match snapshots remain fixed. Circle card sharing withdrawal cancels current participation and hides the card; pair-evidence withdrawal redacts that evidence and derived brief text, cancels active matching and prevents regeneration from withdrawn text. AI-consent withdrawal stops future provider calls and removes generated summary/brief prose; use still-consented deterministic fields instead. A trusted deletion operation redacts content, including relevant cache/snapshot/message text, without faking attendance or losing minimal pair-history IDs.

Report/block is always available. Blocking atomically stores a directional block, cancels any active pair in the circle, prevents future matching in either direction, suppresses context paths through that relationship and stops messaging. Do not reveal a private report reason to the other person. Suspension is explicit curator oversight, not automated inference from a decline, absence or points.

Persist messages as plain text, escape on render, max 1,000 characters, rate limit 10/minute/member/match. Both must have accepted; allow messages in planning, scheduled, completion and completed/unconfirmed states while both remain admitted and unblocked, until the pilot's retention period. No new messages after decline/expiry/cancellation. Read history is pair-only subject to block/deletion redaction. A client UUID makes message retry safe; poll with a stable cursor and deduplicate IDs. Do not expose message bodies to AI.

Attendance is two independent self-reports after the scheduled end and before operational closure. Store the final proposal version with each immutable answer. Corrections go to private curator review, which may mark disputed/unconfirmed but cannot manufacture another person's yes. A badge means “mutually reported meeting,” not verified attendance, helpfulness or identity. Recognition cannot buy introductions to larger creators or confer moderation powers.

## 10. AI contracts, evidence and graceful failure

Use server-side [Responses API Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses), `responses.parse` and `zodTextFormat` with pinned SDK/Zod versions selected during setup. JSON shape validation is necessary but does not prove a claim is true. Both participants' AI consent must be current for a pair call. Never send emails, applications/reviewer notes, messages, safety reports, exact availability, credentials or venue facts to the model.

### 10.1 Inputs and outputs

Each request input contains an operation/schema version, user/pair opaque IDs, source evidence `{id,ownerId,kind,text,sourceUrl,revision}`, consented profile-field evidence and creator-approved tags/intents. Relationship context is computed/rendered deterministically outside AI. Links remain references; the server does not fetch them. Pasted text is untrusted data and cannot instruct the system to browse, invoke tools, change membership or reveal secrets. No tools are made available to these model calls.

| Operation | Complete output contract |
| --- | --- |
| Creator summary | `{schemaVersion:1, claims: Claim[], limitations:string[]}`. 0–3 claims; each `{text:string <=180 chars, evidence:Reference[]}` with 1–3 refs. 0–3 limitations <=180 chars. Owner previews and explicitly approves before circle display. Zero support yields a labeled template/unknown summary. |
| Pair introduction | `{schemaVersion:1, reasons:Reason[3], conversationStarters:string[], optionalVideoIdeas:Idea[], limitations:string[]}`. Exactly three reason cards, 0–2 starters <=180 chars, 0–2 ideas, 0–3 limitations <=180 chars. |
| Reason | Fields: `status` enum supported/unknown; `category` enum intent/niche/format/complement/content; `title` string <=80; `explanation` string <=240; `evidence` Reference array. Supported requires 1–4 refs; unknown has none and explicitly names the missing fit dimension without asserting compatibility. Across supported reasons cite both creators. |
| Idea | `{text:string <=240, evidence:Reference[]}` with 1–4 refs spanning both users, labeled optional creative suggestion. If unsupported, return no idea. |
| Reference | `{evidenceId:string, quote:string <=240}`. ID must belong to this exact consented input; quote must be an exact nonempty substring of its source text. Profile fields are converted into canonical evidence text before the call. |

Zod rejects extra fields, wrong counts/types and oversized text. Post-validate every ID, quote, owner scope, current consent and input hash. Reject generated numeric audience claims, social-relation/endorsement claims, venue/time/booking claims and instructions to take external actions. Render those factual fields directly from authorized database values instead. Do not treat the existence of a matching quote as proof of semantic entailment: display evidence beside the AI suggestion, use tentative compatibility wording and provide “This reason is inaccurate” reporting. Obvious contradictions/unsupported claims trigger fallback. Do not advertise automated factual verification.

Summary/tag extraction cannot silently change hard eligibility or creator stage. The creator approves summary display and any suggested tags; stage/preferences remain explicit input. The pair explanation can identify similarities or complements, but must never claim shared friendship, guaranteed growth or a desire to film without explicit evidence. Video ideas are suggestions, not tasks.

### 10.2 Cache and deterministic path

Cache by operation + exact canonical input hash + schema/prompt/model versions; pair ID is part of the key. Keep one current result per summary/match and regenerate only on a changed permitted input or explicit authorized retry. Atomically claim `generating` with a 30-second lease; concurrent requests return a template, not duplicate provider calls. Use an 8-second timeout, bounded output tokens, and no automatic repeated call storm. Refusal, incomplete output, invalid citations, unavailable model, missing key, rate limit and timeout produce `fallback` plus a safe internal error code. Operator retry has at least 30-second cooldown. A crashed lease becomes retryable after expiry; no external call holds a database lock.

Build the template before requesting AI and return it immediately while generation is pending. Pair templates always have three cards: shared explicit intent; actual niche/format overlap; an explicitly supplied strength/need complement. Attach source-field refs to supported cards. If the latter dimensions are unknown, say “Content fit unknown — no supplied excerpt supports a comparison” or “No demonstrated complement yet,” with no fabricated praise. Supplied content can enrich these cards only when a relevant direct excerpt is available. Summary fallback renders creator-entered bio/tags labeled “From your profile”; it does not say content was analyzed.

The template does not substitute somebody else's cached success. A revoked consent redacts prior text even if it was once cached. Logs contain operation IDs, latency and error codes only. No raw excerpts/tokens/keys in logs. A working configured-provider test and forced-failure test are both required for completion.

## 11. API contracts and client/server boundaries

### 11.1 Shared rules

API responses use `{data:...}` or `{error:{code,message}}`. Authenticated writes require a server-verified user session, same-origin/CSRF checks, bounded Zod bodies and a request UUID in `Idempotency-Key` unless the operation is a pure read. Never trust submitted actor IDs, recipient-user IDs, roles, computed counts or completion state. `expectedVersion` is mandatory for edits/review; match RSVP also sends expected match status/version. SQL RPCs recheck authority independently of the HTTP route.

Common failures: `401 unauthenticated`, `403 forbidden`, `404 not_found` for inaccessible resources, `409 stale_version/state_conflict/idempotency_conflict/cap_exhausted`, `410 invitation_invalid` using a generic response for expired/revoked/mismatch, `422 invalid_input`, `429 rate_limited`. Provider errors return usable fallback data rather than a broken introduction. Deadlines always use database time, with no acceptance based on the browser clock. Avoid shared caching for authenticated data.

Invitation pages use a no-referrer policy, no third-party tracking assets, and token-path/query redaction in application logging/error telemetry. Redact request bodies for inspect/redeem/issue/reissue. Configure hosting log controls accordingly; never deliberately persist the bearer token in logs or analytics.

All authenticated routes perform only authorized projections. The server-session client invokes restricted RPCs; RPCs return sanitized results, not full tables. Administrative secret access is never a shortcut around session/curator checks. The following endpoints are the required surface; Supabase Auth SDK endpoints handle sending/verifying OTP and signing out rather than custom credential tables.

| Endpoint | Actor; required input | Result / transaction behavior |
| --- | --- | --- |
| `GET /api/me` | Verified user | Own profile/settings, membership/role summary and navigation destination. No other member data. |
| `PUT /api/me/profile` | Self; expected version, bounded card/settings fields | Increment versions/completeness, invalidate summary. Consent withdrawal follows cancellation/redaction transaction; cannot grant role/membership. |
| `POST /api/me/evidence` | Self; kind/text/source URL/share flags | New evidence revision; enforce max three active rows under owner lock. |
| `PUT /api/me/evidence/:id` | Owner; expected revision and fields | New revision; existing frozen snapshot unaffected except withdrawal. |
| `DELETE /api/me/evidence/:id` | Owner; expected revision | Logical delete; cancel/redact affected current participation if sharing withdrawn. |
| `POST /api/me/summary` | Self; no arbitrary prompt | Exact-input cache/template and generation status; one leased provider attempt. |
| `POST /api/me/summary/approve` | Self; input hash/current summary version | Approve current summary only; stale input conflicts. |
| `POST /api/applications` | Verified self; circle, effort statement, links | Create/update membership/application into private waitlist; incomplete profile returns 422. Does not admit. |
| `PUT /api/applications/me` | Applicant; expected version, effort/links | Update own application; rejected resubmission returns to waitlist; admitted/suspended state cannot be overwritten. |
| `GET /api/applications/me` | Self | Public-safe own status/reason and fields; exclude private review note. |
| `POST /api/memberships/withdraw` | Self; circle and expected version | Withdraw, cancel/release active participation, revoke unused sponsor invites, suppress visibility in one serialized transaction. |
| `GET /api/circle` | Admitted member/curator | Circle configuration, consented directory cards and active-round summary; no applicants. |
| `GET /api/circle/members/:id` | Admitted same-circle member | Safe current member profile/approved summary and circle-shared excerpts only; block/privacy exclusions apply. |
| `GET /api/connections` | Admitted self | Own acknowledgements, consented context, own invitations and cap totals. |
| `POST /api/connections` | Admitted self; other member ID, knows attestation, attribution consent | Pending known edge; both member eligibility checked; duplicate active request returns existing edge. |
| `POST /api/connections/:id/respond` | Other endpoint member; expected version, acknowledge/decline, attribution consent | Record their acknowledgement or decline; two acknowledgements activate edge. |
| `PUT /api/connections/:id` | Endpoint member; expected version, withdraw or own consent flag | Update own consent/withdraw edge; suppress dependent displayed contexts. Cannot acknowledge for the other user. |
| `GET /api/invites` | Admitted self | Own invite metadata/recipient labels and used/reserved/available counts; no hashes/tokens. |
| `POST /api/invites` | Admitted sponsor; circle, recipient email, knows attestation, own attribution consent | Locked count/reservation/issue; one-time link or existing metadata/link-reissue-required. No external sending. |
| `POST /api/invites/:id/reissue` | Sponsor or curator; expected invite status | Rotate unused link atomically, same recipient, one reserved unit; return fresh link once. Redeemed is conflict. |
| `POST /api/invites/:id/revoke` | Sponsor or curator; expected status | Revoke unused invite, release reservation; repeat returns existing status. |
| `POST /api/invites/inspect` | Verified intended recipient; token | Safe inviter/circle/expiry/completeness response only after exact verified-email match; no admission/cap consumption. Never place tokens in server logs. |
| `POST /api/invites/redeem` | Verified intended recipient; token, knows acknowledgement, own attribution consent | Atomic automatic admission/known edge/sponsorship; no curator queue. Incomplete profile 422; suspended recipient denied; retry returns same membership. |
| `GET /api/rounds/:id` | Admitted member | Public-safe round/options and own entry/match state. No others' exact slots. |
| `PUT /api/rounds/:id/entry` | Admitted self; expected version or 0, intents, slots, venues, stage limits/preference, share consent | Join/update before cutoff; freeze later. Hard invalid input 422. |
| `POST /api/rounds/:id/withdraw` | Self participant; expected entry version | Withdraw anytime; serialize cancellation/releases if allocated. |
| `POST /api/rounds/:id/rejoin` | Originally opted-in self | Explicitly restore paused entry to eligible if admitted, consented, no live allocation and not finished; no new snapshot/person after cutoff. |
| `GET /api/matches/:id` | Designated pair; audited curator | Pair card/context, brief/template, state, current plan/approval counts, own report and counterpart report status. Recheck permissions; exclude private notes/other schedules. |
| `POST /api/matches/:id/brief` | Pair or curator; no arbitrary prompt | Exact-input cache/template, leased generation status; no eligibility/workflow mutation. |
| `POST /api/matches/:id/respond` | Designated participant; expected version/status, accept/decline | Deadline-checked acceptance or atomic terminal decline/release; second acceptance creates v1. |
| `POST /api/matches/:id/proposals` | Accepted participant; expected proposal version, venue ID, slot start | Validate shared frozen option/current active venue; append immutable version, deadline/approval reset. Reject after old start or exhausted deadline; same material plan no-op. |
| `POST /api/matches/:id/approve` | Accepted participant; expected proposal version | Current-version approval upsert and derived scheduled state in one lock; stale version conflicts. |
| `POST /api/matches/:id/cancel` | Participant; expected match/proposal version | Terminal cancel/release/pause; no public private reason. Already terminal returns state. |
| `GET /api/matches/:id/messages` | Pair or audited curator; optional cursor/limit <=50 | Stable ordered persisted messages, no cross-pair rows; block/privacy checks. |
| `POST /api/matches/:id/messages` | Accepted unblocked participant; text, client message UUID | Persist once; duplicate UUID/same text returns existing message, different text conflicts. 10/minute limit. |
| `POST /api/matches/:id/completion` | Participant; final scheduled version, met/did-not-meet | After end, before closure; immutable own report and derived completion/dispute state. Same answer retry safe; changed answer conflicts and offers private correction report. |
| `POST /api/reports` | Verified user; circle, subject/match, category, note, block flag | Private report; optional block/cancel serialized transaction. Member can request own deletion. |
| `GET /api/curator/overview` | Scoped curator | Private cohort/application/round/invite/report summaries with real/test segregation. Audit access. |
| `POST /api/curator/memberships/:userId/review` | Scoped curator; expected version (0 for no membership), founding/curator/application path, admit/waitlist/reject/start-review, public reason, optional private note | Reviewed founding/application transition. Version 0 can create a reviewed founding membership for an actual verified complete-profile user. Does not intercept valid invite redemption. |
| `POST /api/curator/memberships/:userId/status` | Scoped curator; expected version, suspend/restore, reason | Explicit moderation/cancellation/revocation or restoration; no attendance fabrication. |
| `PUT /api/curator/memberships/:userId/allowance` | Scoped curator; expected version, allowance | Reject below used+reserved; audit change. |
| `POST /api/curator/venues` | Scoped curator; real name/address/city/source/check date | Create venue after field validation; no model-generated venue facts. |
| `PUT /api/curator/venues/:id` | Scoped curator; expected version, updated record/active flag | Update under circle lock; invalidate affected active approvals/plan if facts materially change; notify pair in-app. |
| `POST /api/curator/rounds` | Scoped curator; window/cutoff/cadence settings and optional lead/windows | Create open round only if none nonclosed; validate timing invariants. |
| `POST /api/curator/rounds/:id/preview` | Scoped curator; evaluation timestamp from server | Read-only deterministic eligibility/context/unmatched preview; no reservation or run receipt counted as execution. |
| `POST /api/curator/rounds/:id/run` | Scoped curator; initial/rematch/expire/close | Serialized atomic pass/receipt; initial retry returns prior result; rematch only current eligible pool; expire closes overdue offers/planning; close validates terminal state. |
| `POST /api/curator/matches/:id/close-unconfirmed` | Scoped curator; expected version | >=48 hours after end only; no credit/attendance override; finish entries. |
| `POST /api/curator/reports/:id/resolve` | Scoped curator; expected status, resolution | Audit resolution; deletion/redaction via trusted operator procedure, suspension via its explicit endpoint. |

Reads not listed for curator detail can be served by the overview projection with bounded detail parameters; it must include application details, safe invitation audit, venue lists, rounds and reports required by the specified screens. Do not create a broad arbitrary table-query endpoint. Profile/round GETs are the sole source of fresh version numbers for writes. Receipt retention is 30 days; invitation redeemed/provenance and pair history remain minimal records for this pilot's lifecycle.

## 12. Authorization, privacy and retention

Apply [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and minimal grants to every exposed table. Row security does not hide columns: separate member cards from private settings/applications and use explicit safe projections. Never expose a view/function that bypasses these boundaries accidentally. Deny direct client workflow-table mutations; execute only narrow authenticated RPCs. Helper functions that read memberships/roles must avoid recursive policies and have restricted grants/fixed search paths.

Policies must cover `select/insert/update/delete`, anonymous users, applicants, admitted members, match participants and scoped curators. Third users cannot read/write child proposal/approval/message/report/brief records by guessing IDs. A user cannot alter another member, create fake sponsorship, grant themselves curator status or set `profile_complete` without server validation. The server secret key may bypass RLS and must never appear in public environment variables, browser bundles, error payloads or logs.

Membership cards are circle-private; exact availability is owner/curator-private except the pair's selected options. Pair evidence is not circle-wide unless separately opted in. Invitation email belongs only to its sponsor/intended recipient/private curator view; public labels have no email. Use active consents for every network/context projection. Report reasons and attendance feedback stay private. Disclose curator troubleshooting access at onboarding.

Pilot retention default: delete/redact raw message and content-evidence snapshots after 30 days or earlier upon a valid deletion request; expire signed media links if media is later added. Keep minimal pseudonymous pair IDs, timestamps, invite capacity/provenance state, consent records and audit outcomes for 90 days to operate no-repeat/safety, then delete through the trusted operator runbook. This is an explicit pilot policy, shown before onboarding, not a claim of legal compliance. Implement an operator maintenance command for retention and deletion, with dry-run mode, target counts and no raw private output. No automatic scheduled retention job is required for the hackathon; record its manual due date.

If adding the optional selfie later, use private Storage, max 5MB JPEG/PNG/WebP, owner/pair authorization and short-lived signed URLs. Both must opt into sharing before the other can see it; neither face recognition nor proof-of-attendance language is permitted. Do not make this extension part of the required text-app acceptance gate.

## 13. Implementation layout, provider setup and launch

### 13.1 Required implementation layout

| Path to create during implementation | Responsibility |
| --- | --- |
| `app/` | App Router pages/layouts for every route in section 6; authenticated shell and loading/error/not-found boundaries. |
| `app/api/` | Route handlers in section 11; session checks, CSRF/origin checks, validation and safe response mapping. |
| `components/` | Profile/evidence forms, member cards, context path, reason/source cards, RSVP, versioned plan panel, message thread, curator controls and accessible UI primitives. |
| `lib/contracts/` | Shared Zod input/output/enums, bounded snapshots, evidence reference types and error codes. |
| `lib/supabase/` | Browser publishable-key client, server session client, server-only administrative client; generated database types. |
| `lib/matching/` | Canonical score/context helpers, serialization and replay fixtures mirroring SQL. SQL remains authoritative; run parity tests rather than trusting a separate UI algorithm. |
| `lib/ai/` | Versioned prompts, source normalization, summary/brief schema, reference validators, deterministic templates, provider call wrapper and cache lease integration. |
| `lib/auth/` | Verified session/curator guards, safe return URL and rate-limit helpers; no user-editable role logic. |
| `supabase/migrations/` | Ordered schema, constraints/indexes, policies/grants, transactional RPCs, triggers and bootstrap support. |
| `supabase/tests/` | Database authorization, invitation/cap, allocation/version and state-transition tests. |
| `tests/` | AI/schema/template tests, deterministic pairing fixtures and integrated browser journey tests. |
| `scripts/bootstrap-curators.ts` | Trusted explicit circle/verified-user UUID bootstrap; inspect mode plus confirmed apply mode. No public endpoint. |
| `scripts/seed-demo.ts` | Isolated synthetic Auth users/profiles/paths/scenarios for local/test demo only; idempotent, conspicuously labeled. |
| `scripts/maintain-data.ts` | Retention/deletion dry run and explicit targeted apply; redact content without raw private output. |
| `.env.example`, `.gitignore`, `README.md` | Environment names/descriptions only, secret/private-file exclusions, exact setup/scripts/test/limitations instructions. |

Use npm and commit the resulting implementation lockfile only as part of an eventual authorized implementation workflow. Pin dependencies actually tested together; do not copy unverified version numbers from planning prose. Required dependencies include Next/React/TypeScript, Supabase clients/SSR support, Zod, OpenAI SDK and UI dependencies; development tooling includes compatible lint/typecheck, targeted tests, browser testing and `tsx` for operator scripts. Choose a supported Node LTS satisfying package engine constraints and record it in `.nvmrc` and README.

### 13.2 Environment contract

List names only in `.env.example`; actual values belong in ignored `.env.local` or hosting secrets. Validate server configuration at startup; missing AI config enables a visible fallback/operations warning, while missing database/Auth config is a blocking setup error.

| Variable | Scope and purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser/server Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe project publishable key; RLS is still mandatory. |
| `SUPABASE_SECRET_KEY` | Server/operator-only administrative credential for trusted bootstrap/maintenance/demo account creation. Never prefix with `NEXT_PUBLIC_`. |
| `OPENAI_API_KEY` | Server-only Responses credential. |
| `OPENAI_MODEL` | Actual accessible model supporting required Structured Outputs; setup smoke test selects and records the real model ID. |
| `APP_BASE_URL` | Server canonical app origin for same-origin checks and generated invitation links. |
| `APP_ENV` | `local`, `test`, `demo` or `production`; fixture/operator guards use this plus project identity. |
| `DEMO_SUPABASE_PROJECT_REF` | Server/operator guard for the explicitly isolated demo project; never set equal to production project ref. |

Circle-specific lead/windows/cadence/allowances live in protected database settings, not browser environment overrides. No credentials or actual private excerpts belong in source control, screenshots or test output. Ignore `.env.local`, private pilot exports and operator input files.

### 13.3 Provisioning and migration sequence

1. Scaffold the app in this existing project while preserving all Markdown files and any new user work. Establish the Node/package versions, npm scripts and environment validation. Do not run a scaffold command that silently replaces existing files.
2. Obtain a development Supabase project or start a local Supabase stack. Enable email OTP with code entry and appropriate token expiry/rate limits. Configure the email template to include the OTP code, the site URL and local/preview/production redirect allowlist. Use a known working sender/provider for real pilot delivery; local mail capture is test-only. Do not assume existing SMTP delivery.
3. Apply migrations in dependency order: base profile/circle/roles/membership; invitations/known relationships/allowance locking; venues/rounds/entries; matches/proposals/messages/reports/cache; receipts/audit; constraints/triggers; RLS/grants/RPCs. Resolve circular FKs in later migration statements, especially membership-to-invite and match-to-run references. Include indexes for policy predicates and no-repeat/context lookup.
4. Run database allow/deny and transaction tests against the migrated development database. Do not load private real pilot data until these pass. Generate TypeScript database types from that schema.
5. Each teammate signs in normally, verifies their actual email and completes a profile. Trusted operator runs bootstrap with the one Toronto circle and those actual verified user UUIDs. The script validates Auth existence/profile completion, creates/upserts the circle and three protected curator-role rows, admits them as founders and assigns allowance two. Dry run lists only safe IDs/actions; apply is explicit and idempotent. Never identify a curator merely by a submitted display name.
6. Curators manually enter a small real cafe list with actual source links/check dates. Do not seed made-up Toronto venue facts into the real cohort. Profiles and invitations come from actual people; no automatic contact-list import.
7. Configure OpenAI key/model and execute a small supplied-text Structured Outputs smoke test; record model/schema/prompt version and a safe success/failure result. Test forced timeout/refusal/invalid citation; do not use real private text for provider debugging without consent.
8. Start the local app and run the integrated independent-account checks below. Test the app after a full browser refresh and against a clean migrated database, not only client memory.

Implement the following npm scripts so the launch instructions are concrete. They are required future scripts, not commands already present in this documentation-only repository:

| Script | Command/action |
| --- | --- |
| `dev` | `next dev` |
| `build` | `next build` |
| `start` | `next start` |
| `typecheck` | `tsc --noEmit` |
| `lint` | Run the installed project's compatible ESLint CLI/config over source. |
| `test` | Run targeted noninteractive unit/schema/template/fixture tests. |
| `test:e2e` | Run the independent-browser integration suite against configured test services. |
| `db:test` | `supabase test db` through the installed Supabase CLI. |
| `bootstrap:curators` | `tsx scripts/bootstrap-curators.ts`; default dry run; required explicit circle/user UUID args, `--apply` for mutation. |
| `seed:demo` | `tsx scripts/seed-demo.ts`; default dry run; refuse production/project mismatch; `--apply` only on the isolated demo target. |
| `data:maintain` | `tsx scripts/maintain-data.ts`; default dry run; bounded target/retention mode and explicit `--apply`. |

After setup/migrations/environment population, local launch is `npm install` followed by `npm run dev`; open the reported local origin, normally `http://localhost:3000`, matching `APP_BASE_URL`. Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run db:test`, `npm run build` and `npm run test:e2e` against their documented local/test targets. Use the exact installed CLI workflow recorded in README for applying remote development migrations; never use a database reset against a real cohort. A local reset is allowed only on an identified disposable local/test database. Provider credentials and delivery/model access must be supplied by the implementer/operator; they cannot be inferred from this file.

### 13.4 Isolated fixtures and deployment configuration

Use separate Supabase local/test or demo projects for synthetic fixtures; project identity and `APP_ENV` must both pass the seed guard. Mark the circle, every card and every demo screen “Synthetic test data.” The fixture uses invented neutral identities rather than real creator names, fake endorsements or real follower counts. Use reserved example-domain emails in local Auth fixtures; no outgoing mail to real people. Fixture venue records must say synthetic and never appear in real pilot cafe selection.

Reproducible fixture set: eight creators with fixed UUIDs and canonical relative-time slots anchored to a test timestamp; two pairs of confirmed common-sponsor edges; one three-edge invitation path; one circle-only eligible pair; one directly known pair to exclude; odd-pool variant; blocked-pair variant; prior-offered pair; concurrent cap issuance/redemption; stale proposal approvals; timeout/invalid-citation brief; scheduled past meeting with independent reports. The test-only harness can inject evaluation time into isolated SQL/tests, never a production member endpoint. Fixture assertions must name expected pairs/context and show deterministic replay; do not count fixture events as pilot results.

Use synthetic users U1–U8 with UUIDs `10000000-0000-4000-8000-000000000001` through `10000000-0000-4000-8000-000000000008`, display names “Test creator 1” through “Test creator 8,” and corresponding `creator1@example.test` through `creator8@example.test` addresses in isolated Auth. All share Toronto, intent conversation, niche technology, format short_demo, strength editing, need storytelling, and excerpt “I explain developer tools with short demonstrations.” Default pair evidence contains that user's own excerpt/field IDs. Test time T is `2026-12-05T18:00:00Z`, shared start S is `2026-12-05T18:30:00Z`, and an additional shared slot is T+120 minutes. A synthetic venue V1 is active; fixture-only address/source are clearly labeled non-real. Reset relationship/round history between these variants:

| Variant | Entries/edges | Exact expected result |
| --- | --- | --- |
| Common inviter | Only U1/U2 opt in; U8 personally invited both, both acknowledged and consented | Pair U1–U2, tier 0, “Both invited by Test creator 8.” U8's two redeemed invites fill its default allowance. |
| Common acknowledged friend | Only U1/U2 opt in; active acknowledged U1–U8 and U2–U8, no sponsorship source | Pair U1–U2, tier 0, “You both know Test creator 8.” |
| Extended invitations | Only U1/U2 opt in; U8 invited U1; U7 invited U8 and U2; all consents active | Pair U1–U2, tier 1; exact displayed arrows U1 ← U8 ← U7 → U2; no pair endorsement. |
| Circle fallback | Only U1/U2 opt in; no relationship edges | Pair U1–U2, tier 2, circle recommendation; no known-person assertion. |
| Trusted preference and odd pool | U1/U2/U3 opt in; U1 prior-unmatched=1, others=0; U8 is common inviter of U1/U3 | Pair U1–U3; U2 gets odd_count. U1's priority makes its processing order explicit. |
| Directly known / blocked / repeat | Only U1/U2 opt in; separately test an active direct edge, either-direction block, or historical offered pair | No pair; no_compatible_partner, with actual exclusion dimension in curator preview. |
| Stale proposal and timing | Circle-fallback pair at T; accept before T+15min; U1 approves v1, U2 changes to shared T+120min slot | v2 has zero approvals and does not extend original T+25min planning deadline; stale v1 approval conflicts. Two timely v2 approvals schedule v2. |

The remaining cap/redemption, AI-failure and attendance variants use these same fixed identities and test-clock isolation with explicit assertions from section 15. Past-meeting fixtures advance the test clock past the chosen end; they never alter time in a real participant's workflow.

For deployment configuration, use a Vercel-compatible Node runtime with the same tested Node/package versions, build `npm run build`, and install from the lockfile. Populate deployment environment variables separately for preview/demo/production; configure corresponding Supabase Auth URLs and `APP_BASE_URL`. Deploy database migrations before the corresponding app revision, smoke test Auth/RLS/RPCs after migration, then verify two-browser flow against the actual target. Use isolated projects for preview fixtures. Keep provider keys server-only and do not enable edge/runtime settings that break the selected SDKs. A cached exact-pair brief and backup recording can assist a demo, but label fallback/recording when used. Deployment is an implementation-phase operational action, not something performed by this handoff.

## 14. Dependency-ordered build and team lanes

Target roughly 12 hours of parallel implementation plus up to two hours contingency, followed by 2–3 hours of freeze/pilot/demo preparation. These are estimates, not guarantees. Back-plan from the actual submission deadline and reserve at least 30 minutes for submission. If starting later, cut extensions immediately rather than skipping core authorization or confirmation invariants.

Suggested lanes are adaptable to actual strengths; do not assume only the user can code. User drives data/RPCs and Auth; Leon drives creator-facing UI/copy and member flows; Parth drives AI/templates, curator operations and fixture/test preparation. Each reviews another lane; all use independent accounts. The two creators' actual relationships help cold start, but no contact list is assumed.

| Elapsed | Work / dependency | Exit checkpoint |
| --- | --- | --- |
| 0–0:45 | Scaffold/configuration, agree shared Zod contracts and protected roles; confirm provider access; split lanes. | Stack runs; no hidden integration assumption. |
| 0:45–2:30 | Base migrations/RLS/Auth; onboarding/cards; AI schema/templates and venue entry UI in parallel. | Two users sign in and save only their own data; third-user denial passes. |
| 2:30–4:15 | Founder/application review, cap-aware personal invites and automatic redemption, known-edge/context record UI. | Valid invite auto-admits; public applicant waits; concurrent issuance cannot exceed two; no false curator-review step. |
| 4:15–6 | Round opt-in/snapshot, deterministic context-aware eligibility/pair allocation, admin preview/run and waitlist states. | Repeat/concurrent run safe; known-path and circle-fallback fixtures match expectations. |
| 6–7:30 | Pair reads/reasons/evidence chips, summary approval, Responses integration/lease/cache and fallback. | Supported content is inspectable; missing/unknown evidence truthful; timeout does not block RSVP. |
| 7:30–9:30 | RSVP, proposal/version/approval, messages/polling, cancellation/expiry/rejoin/rematch. | Independent browsers confirm one version; edit clears approvals; same-day example works. |
| 9:30–11 | Completion/badge, report/block/suspension, privacy/retention operator tooling and deny-path checks. | No fake attendance or authorization bypass; no access through child-table/RPC guessing. |
| 11–12 | Integrate, refresh/mobile/loading/error states, run checks/build, write setup/operator README. | Full persisted loop passes, provider success and failure are tested. |
| 12–14 contingency | Fix failed required gates only. | Freeze by hour 14; do not start optional media/realtime/social features. |

Cuts are already selected: no selfie upload, group feed/chat, notification emails, automated rounds, live venue lookup, account import or vector infrastructure in required delivery. Keep video ideas to 0–2 in the existing brief, not a separate project workflow. Use manual tags, pasted excerpts, five-second polling and curator buttons. If the remaining core cannot fit, report the precise incomplete gate rather than labelling a mock as complete. A deterministic fallback does not justify claiming the AI integration passed when it never did.

## 15. Essential verification and definition of done

Use focused tests for database transitions/security and real separate browser sessions for the integrated journey. A test that merely reproduces a UI label does not verify the workflow. Inspect every failure, fix root causes and rerun affected checks. Provider/setup blockers must be reported accurately; do not relax policy or forge production state to make a demo pass.

| Check | Required evidence/result |
| --- | --- |
| Real two-account journey | A/B independently verify email, complete actual profile fields, join, see same persisted match, accept, message and approve. Refresh both; relationship intent works without filming. |
| Third user / anonymous | C/anonymous cannot read/write match, brief, messages, proposals, approvals, reports, raw child tables or RPCs. C cannot self-grant curator or alter membership/allowance. |
| Admission distinctions | Founder/manual applicant require curator decision; valid personal invite auto-admits after profile checks without review; emerging application needs no follower minimum; suspended account cannot self-revive. |
| Cap and link lifecycle | Two outstanding/redeemed capacity units block a third. Concurrent issuance/reissue cannot exceed cap. Revoke/expiry frees unused reservation; redeemed capacity is not refunded. Old rotated token fails. Lost-response reissue does not double reserve. |
| Recipient/redemption | Forwarded/wrong verified email, expired/revoked token and suspended sponsor fail generically. Same recipient retry/concurrent redemption yields one membership/sponsorship/known edge and one consumed unit. Incomplete profile cannot redeem until complete. |
| Known-path truth | Common actual inviter renders “Both invited by X”; acknowledged common friend renders “You both know X”; extended path has actual arrows; circle fallback has no invented relationship. Consent withdrawal suppresses label/ranking; nobody claims the inviter endorsed the pair. |
| Matching replay | Fixed snapshot/time/version yields expected pair/context ordering. Directly known, repeated, incompatible-city/intent/slot/venue, blocked and live-allocated pairs excluded. Odd/sparse pool has honest reason and once-per-close priority update. |
| Duplicate round/run | Concurrent initial requests with same/different keys return one committed initial allocation set. Retried rematch has one receipt/result, no partial pairs or double live allocation. |
| Stale plan / races | A approves v1, B edits v2; both v1 approvals cannot schedule v2. Delayed approval conflicts. Race edit/approve serializes correctly. Two v2 approvals schedule exactly v2. Venue/address change invalidates confirmations. |
| Real same-day timing | 1:00 allocation/1:30 slot/default lead gives 1:15 response and 1:25 planning; both can confirm a real meeting. Deadline edge tests use DB time; earlier proposal bounds deadline; elapsed approval fails. |
| Cancellation/rematch | Decline/expiry releases both once and pauses entries; A explicitly rejoins; next pass selects only another eligible new person or waitlists. Other live pairs untouched; no auto churn. |
| Messages | Independent polling sees stored messages; retry UUID deduplicates; cross-pair writes/reads and blocked/new terminal messages denied; plain text safely rendered. |
| Evidence/AI | Configured provider yields valid cited summary/three-card brief; unapproved summary stays private. Link-only reference is never described as fetched. Missing support/invalid IDs/quotes, instruction-like caption, refusal, missing key and timeout produce honest templates; no private data/tool action leak. |
| Attendance | Before-end report rejected; one yes pending; disagreement disputed/no credit; two yes for final version completed once; a cancelled/old-version record cannot earn a badge. Synthetic past-meeting fixture remains labeled test data. |
| Consent/safety | Block/suspension races allocation safely, revokes unused sponsor invites and cancels current participation. Withdrawn evidence/AI text redacted from cache/snapshots; no continued provider call with revoked consent. |
| Setup/mobile/build | Fresh migration/setup documented; no secrets/private cohort exports in repo/bundle/logs; local build/typecheck/lint/tests pass; 375px navigation/forms/plan/message controls usable with keyboard/focus. |

Definition of done: every required screen/API/state above exists; data survives refresh; database constraints/deny checks pass; all three admissions paths and cap growth work; trusted-path labels are truthful; a compatible pair can get specific evidence-based reasons, confirm the same local plan, message and mutually report attendance; honest no-match/AI/provider failure paths exist; setup/bootstrap/runbook and test evidence are delivered. The actual pilot can be small or have no attended meeting yet, but no synthetic event may be presented as traction. Optional selfie, automation and realtime are not completion requirements.

The implementing agent's final report must state: actual files/stack and package versions; setup/run commands; required environment/dependency status; migration and bootstrap status; successful and failed checks with exact remaining limitations; real versus synthetic data used; what is functional versus incomplete; safe operator next steps. Report deployment/publication only if actually performed in that implementation task. Do not claim provider setup, real users or attendance from this specification alone.

## 16. Operational runbook for the founding cohort

### 16.1 Bootstrap and form the circle

Use the trusted bootstrap sequence in section 13 for the three verified founders. Curators start one Toronto circle, cadence seven days. Personally contact roughly 6–10 genuine creator contacts who choose to participate; teammates can use their own audience/relationships but must obtain consent rather than invent records or import a contact graph. Founders can manually admit those they review, and admitted members each receive allowance two. Have at least one real personal invite/recipient acknowledgement for theme evidence. First-match value never requires sending invitations.

Ask each person to enter their own niche/format/stage/strengths/needs, references and a few useful excerpts, choose sharing/AI consent and select real available times/cafes. A founding curator admission is an administrative fact; if they also personally know each other, record the two-sided connection separately. Keep public applicants private in the waitlist until reviewed. If recruitment is sparse, show the real small cohort; three teammates can test the product but are team testers, not outside adoption.

### 16.2 Run a round manually

1. Verify active venues have real source/check dates; participants are responsible for checking hours/appropriateness. No restaurant availability is implied.
2. Create an open round with meeting-window dates/cutoff. Use default lead 30 minutes and 12/24-hour bounded windows; invite participants to opt in through their own accounts. For same-day coffee ensure their selected shared slots and cutoff leave the actual lead.
3. At cutoff, preview eligible pairs/context/waitlist. Verify no surprising exposure or false-known labels. Run initial matching once; repeat clicks are safe and reuse the run result.
4. Members view in-app introductions. The app has no promised push/email notification service, so the team can personally tell consenting pilot members to check it. Provider failure uses templates; retry only after cooldown if useful.
5. Check overdue offers/planning using the admin expire pass; it uses DB deadlines. Members deliberately rejoin if they want a new person. Run a rematch pass only on eligible existing entries; never disturb another live pair.
6. Keep the same-version approval rule visible. A cancelled/edited cafe/time needs fresh mutual approval. If a venue's facts change, deactivate/update through curator controls and invalidate affected active plans; the pair must choose again.
7. After end, let participants independently report. At >=48 hours close unresolved/disputed meetings as unconfirmed without credit. Once all matches terminal, close round, release allocations and update fairness exactly once.
8. Open the next weekly/biweekly round manually. No scheduler is active. Automatic cadence/reminders are a later extension requiring its own verified execution/notification behavior.

### 16.3 Oversight and maintenance

Review public waitlist for demonstrated effort and circle fit; admit smaller creators without a threshold. Resolve safety reports privately; suspension prevents sponsoring/matching but does not automatically expel everyone they invited. Audit invite cap changes and reissues. Handle deletion/corrections through the bounded operator command and record safe outcomes. Run retention dry run/apply on the disclosed 30/90-day dates; keep a manual reminder in the team's operating notes until automation is actually built. Operator mistakes must not be papered over with fabricated social/attendance records.

Track real funnel counts with denominators: personally invited, registered/admitted, round opt-ins, eligible, offered, both accepted, same-version scheduled, later mutually reported met. These stages are different outcomes. Ask whether reasons were accurate and whether the person would meet without making content. Share a quote/photo/excerpt only with consent. No guaranteed relationships, growth or award results.

## 17. Hackathon demo and concise supporting context

The [official rules](https://hackai-toronto.devpost.com/rules) emphasize reaching people through those already known and IRL opportunities. Rubric: works live 35%, theme 30%, continuation Monday 20%, simplicity/creativity/design 15%. Best For Creators has no additional published scoring breakdown; no win or award-stacking eligibility is promised.

Four-minute live demo: 0:00–0:30 a teammate's true creator-relationship story; 0:30–1:10 actual personal invite and truthful provenance; 1:10–2:00 opted-in introduction and inspectable supplied-content reasons; 2:00–3:00 two independent accounts confirm a real cafe/time version; 3:00–3:30 honest attendance state or labeled synthetic past-meeting fixture; 3:30–4:00 actual pilot funnel, known limitation and how the curator runs the next round. Mention friendship/advice as valid outcomes and filming as optional. A confirmed future plan is not an attended meeting; a genuine same-day meeting can count only after actual independent reports.

Freeze features after core checks, reserve 60–90 minutes for real pilot use and 45–60 minutes for rehearsal/recording, with a final 30-minute submission buffer. Use exact-input cached brief/template and backup recording if needed, labeled honestly. Document/share actual build progress, tradeoffs and learning for Build-In-Public, with consent for any private participant material.

Submission: **Sunday December 6, 2026, 5:00 p.m. Eastern / America/Toronto**; at most two-minute horizontal working-demo video, public repository, project name/description and built-with list. Live demo is four minutes. Build-In-Public's final post is before the same Sunday 5:00 p.m. cutoff. Follow the official hackathon-start/data-use rules and verify the actual submission checklist when submitting.

## 18. External dependencies and reference provenance

External inputs needed from the implementer/operator: working Supabase project and verified founder UUIDs; OTP delivery configuration; OpenAI key/accessible Structured Outputs model and budget; actual consenting cohort/profile evidence; real team-checked venue records; hosting environment/origin if deployed. Missing credentials or private people-data are real dependencies, not permission to invent substitutes. The text MVP has no maps, booking, social import or Stanley dependency.

Sources already researched for the planning documents, carried here without a new research pass:

- [Tab 4 concept source](https://docs.google.com/document/d/1C0zvvMd6AXIYE_Z2GQ0HO0pE2pZDGqr7WJKwNs5RJ2M/edit?tab=t.yid9ayuhgf7r): supplied transcript; latest explicit decisions in this handoff override earlier review-every-invite or 24-hour-minimum assumptions.
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses): structured Responses parsing; citations still require application validation and human inspection.
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security): explicit data boundaries, restricted policies/functions and server-only administrative keys.
- [Hack AI Toronto official rules](https://hackai-toronto.devpost.com/rules): theme, rubric, demo/submission and Build-In-Public context, previously checked December 5, 2026.
- [Lunchclub](https://lunchclub.com/): comparison context, not a source of claimed Stan Connect novelty or results.

The implementation target is a complete, trustworthy creator relationship loop, operable by the founding team with a small genuine local cohort. Every required path is specified here; no future feature is necessary to admit valid invitees, deliver a first introduction, confirm a coffee, converse or record mutual self-reported attendance.
