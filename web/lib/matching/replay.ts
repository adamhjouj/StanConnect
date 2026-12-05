import type { MatchContext, PreviewPair, PreviewUnmatched } from "../contracts/round";

export interface FrozenEntry {
  userId: string;
  priorUnmatched: number;
  snapshotHash: string;
}

export interface FrozenCandidate extends Omit<PreviewPair, "context"> {
  contextSnapshot: {
    schema_version: 1;
    context: MatchContext;
    provenance: { edgeIds?: string[]; sponsorshipIds?: string[] };
  };
}

export interface MatchingGraph {
  algorithmVersion: "local-greedy-v1";
  evaluationAt: string;
  entries: FrozenEntry[];
  candidates: FrozenCandidate[];
  exclusions: { a: string; b: string; reasons: string[] }[];
}

const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

export function replay(graph: MatchingGraph) {
  const incident = new Map(graph.entries.map(({ userId }) => [userId, [] as FrozenCandidate[]]));
  for (const edge of graph.candidates) {
    incident.get(edge.a)?.push(edge);
    incident.get(edge.b)?.push(edge);
  }

  const candidates = (id: string) => incident.get(id) ?? [];
  const orderedEntries = [...graph.entries].sort((left, right) =>
    right.priorUnmatched - left.priorUnmatched ||
    candidates(left.userId).length - candidates(right.userId).length ||
    compare(left.userId, right.userId));
  const assigned = new Set<string>();
  const pairs: FrozenCandidate[] = [];

  for (const { userId } of orderedEntries) {
    if (assigned.has(userId)) continue;
    const best = candidates(userId)
      .filter(({ a, b }) => !assigned.has(a) && !assigned.has(b))
      .sort((left, right) =>
        left.contextSnapshot.context.tier - right.contextSnapshot.context.tier ||
        right.score - left.score ||
        compare(left.a, right.a) || compare(left.b, right.b))[0];
    if (!best) continue;
    pairs.push(best);
    assigned.add(best.a);
    assigned.add(best.b);
  }

  const remaining = graph.entries
    .filter(({ userId }) => !assigned.has(userId))
    .sort((left, right) => compare(left.userId, right.userId));
  const eligibleCount = graph.entries.length;
  const unmatched = remaining.map(({ userId }): PreviewUnmatched => {
    const exclusions = [...new Set(graph.exclusions
      .filter(({ a, b }) => a === userId || b === userId)
      .flatMap(({ reasons }) => reasons))].sort(compare);
    if (!candidates(userId).length) return { userId, exclusions, reason: "no_compatible_partner" };
    const reason = eligibleCount % 2 === 1 && remaining.length === 1 ? "odd_count" : "pool_exhausted";
    return { userId, exclusions, reason };
  });
  return { pairs, unmatched, eligibleCount };
}

interface FitCard {
  nicheTags: readonly string[];
  formatTags: readonly string[];
  strengthTags: readonly string[];
  needTags: readonly string[];
  stage: string;
}

const overlaps = (left: readonly string[], right: readonly string[]) => left.some((tag) => right.includes(tag));

export function scoreFit(first: FitCard, second: FitCard, firstPreference?: string, secondPreference?: string) {
  return (overlaps(first.nicheTags, second.nicheTags) ? 4 : 0) +
    (overlaps(first.formatTags, second.formatTags) ? 2 : 0) +
    (overlaps(first.strengthTags, second.needTags) ? 3 : 0) +
    (overlaps(second.strengthTags, first.needTags) ? 3 : 0) +
    (firstPreference === second.stage || secondPreference === first.stage ? 1 : 0);
}
