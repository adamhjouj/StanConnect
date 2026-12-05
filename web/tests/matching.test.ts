import { expect, test } from "bun:test";
import type { MatchContext } from "../lib/contracts/round";
import { replay, scoreFit, type FrozenCandidate, type MatchingGraph } from "../lib/matching/replay";

const [a, b, c, d, e, contact] = [1, 2, 3, 4, 5, 8].map(
  (index) => `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
);
const circleContext: MatchContext = {
  tier: 2,
  kind: "circle",
  label: "Recommended from your Toronto creator circle",
};
const knownContext: MatchContext = {
  tier: 0,
  kind: "common_connection",
  label: "You both know Test creator 8",
  people: [{ userId: contact, displayName: "Test creator 8" }],
};

function candidate(
  first: string, second: string, score: number, context: MatchContext = circleContext,
): FrozenCandidate {
  return {
    a: first,
    b: second,
    score,
    slot: { startAt: "2026-12-05T18:30:00Z", endAt: "2026-12-05T19:15:00Z" },
    venueId: "20000000-0000-4000-8000-000000000001",
    contextSnapshot: { schema_version: 1, context, provenance: {} },
  };
}

function graph(users: string[], candidates: FrozenCandidate[], priorUnmatched: string[] = []): MatchingGraph {
  return {
    algorithmVersion: "local-greedy-v1",
    evaluationAt: "2026-12-05T18:00:00Z",
    entries: users.map((userId) => ({
      userId, priorUnmatched: priorUnmatched.includes(userId) ? 1 : 0, snapshotHash: userId,
    })),
    candidates,
    exclusions: [],
  };
}

test("fit scoring caps overlapping tags and counts reciprocal complements", () => {
  const first = {
    nicheTags: ["technology", "design"],
    formatTags: ["short_demo", "transcript"],
    strengthTags: ["editing", "production"],
    needTags: ["storytelling"],
    stage: "building",
  };
  const second = {
    nicheTags: ["design", "technology"],
    formatTags: ["transcript", "short_demo"],
    strengthTags: ["storytelling"],
    needTags: ["production", "editing"],
    stage: "established",
  };
  expect(scoreFit(first, second)).toBe(12);
  expect(scoreFit(first, second, "established", "building")).toBe(13);
  expect(scoreFit(first, second, "emerging", "emerging")).toBe(12);
});

test("replay prefers the consented known connection and accounts for the odd creator", () => {
  const known = candidate(a, c, 6, knownContext);
  const input = graph([c, b, a], [candidate(b, c, 12), candidate(a, b, 13), known], [a]);
  const expected: ReturnType<typeof replay> = {
    pairs: [known],
    unmatched: [{ userId: b, reason: "odd_count", exclusions: [] }],
    eligibleCount: 3,
  };

  expect(replay(input)).toEqual(expected);
  expect(replay({ ...input, entries: [...input.entries].reverse(), candidates: [...input.candidates].reverse() }))
    .toEqual(expected);
});

test("replay pairs constrained creators first and preserves hard exclusion reasons", () => {
  const first = candidate(a, b, 3);
  const second = candidate(c, d, 3);
  const input = graph([e, d, c, b, a], [candidate(b, c, 13), second, first]);
  input.exclusions = [{ a, b: e, reasons: ["venue", "intent"] }, { a: b, b: e, reasons: ["intent"] }];

  expect(replay(input)).toEqual({
    pairs: [first, second],
    unmatched: [{ userId: e, reason: "no_compatible_partner", exclusions: ["intent", "venue"] }],
    eligibleCount: 5,
  });
});
