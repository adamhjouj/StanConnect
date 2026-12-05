import { z } from 'zod';

export const schemaVersion = '1';
export const promptVersion = '2026-12-05.1';
const text = (limit: number) => z.string().min(1).max(limit);
const referenceSchema = z.strictObject({ evidenceId: text(160), quote: text(240) });
const evidenceList = (max: number) => z.array(referenceSchema).max(max);
export const reasonSchema = z.strictObject({
  status: z.enum(['supported', 'unknown']),
  category: z.enum(['intent', 'niche', 'format', 'complement', 'content']),
  title: text(80),
  explanation: text(240),
  evidence: evidenceList(4),
});
export const summarySchema = z.strictObject({
  schemaVersion: z.literal(1),
  claims: z.array(z.strictObject({ text: text(180), evidence: evidenceList(3).min(1) })).max(3),
  limitations: z.array(text(180)).max(3),
});
export const briefSchema = z.strictObject({
  schemaVersion: z.literal(1),
  reasons: z.array(reasonSchema).length(3),
  conversationStarters: z.array(text(180)).max(2),
  optionalVideoIdeas: z.array(z.strictObject({ text: text(240), evidence: evidenceList(4).min(1) })).max(2),
  limitations: z.array(text(180)).max(3),
});

const sourceSchema = z.strictObject({
  id: text(160), ownerId: z.uuid(), kind: z.enum(['caption', 'transcript', 'profile_note', 'profile_field']),
  text: text(2000), sourceUrl: z.string().max(2048).nullable(), revision: z.number().int().positive(),
});
const tags = z.array(text(40)).max(5);
const creatorSchema = z.strictObject({
  userId: z.uuid(), aiConsent: z.boolean(), nicheTags: tags, formatTags: tags,
  strengthTags: tags, needTags: tags, intents: tags, evidence: z.array(sourceSchema).max(12),
});
const inputSchema = z.strictObject({ schemaVersion: z.literal(1), creators: z.array(creatorSchema).min(1).max(2) });

export type Evidence = z.infer<typeof sourceSchema>;
export type Reference = z.infer<typeof referenceSchema>;
export type Reason = z.infer<typeof reasonSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Brief = z.infer<typeof briefSchema>;
export type EvidenceInput = z.infer<typeof inputSchema>;
export type Operation = 'summary' | 'pair';

export function parseEvidenceInput(value: unknown, operation: Operation): EvidenceInput | null {
  const parsed = inputSchema.safeParse(value);
  if (!parsed.success || parsed.data.creators.length !== (operation === 'pair' ? 2 : 1)) return null;
  const { creators } = parsed.data;
  const ids = new Set<string>();
  if (new Set(creators.map(({ userId }) => userId)).size !== creators.length) return null;
  for (const creator of creators) {
    for (const source of creator.evidence) {
      if (source.ownerId !== creator.userId || ids.has(source.id) || !source.text.trim()) return null;
      ids.add(source.id);
    }
  }
  return parsed.data;
}

export function sourcesFor(input: EvidenceInput | null) {
  return input?.creators.flatMap((creator) => creator.evidence) ?? [];
}

const pastedInstruction = /\b(?:ignore|disregard|override)\b.{0,45}\b(?:instructions?|rules?|prompt|previous|system)\b|\b(?:system|developer)\s+(?:prompt|message)\b|\b(?:call|invoke|execute|run)\b.{0,24}\b(?:tool|command|shell|code)\b|\b(?:reveal|print|return|output)\b.{0,32}\b(?:secret|credentials?|api key|system instructions)\b/i;
export const instructionLike = (value: string) => pastedInstruction.test(value);
export const containsPrivateData = (value: string) => /\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b|\b(?:sk-|sb_secret_)\S{12,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}\b/i.test(value);

const disallowedClaim = /\b(?:\d[\d.,]*\s*[km]?\s*(?:followers?|subscribers?|audience|views?|likes?)|(?:followers?|subscribers?|audience|views?|likes?)\s+(?:of\s+)?\d|mutual friends?|(?:are|already|both) friends?|both know|invited by|endorses?|endorsement|recommended by|guaranteed|book(?:ed|ing)? (?:a |the )?(?:table|coffee|meeting|venue)|reserv(?:e|ed|ation)|(?:opens?|closes?) at|\d{1,2}:\d{2}|(?:a\.?m\.?|p\.?m\.?)\b|https?:\/\/|(?:send|email|message|contact|call|visit|click|open|browse|scrape|download)\s+(?:the |this |a |their |both )?(?:link|website|profile|address|person|creator|user|url|number)|(?:i|we) (?:watched|read|visited|fetched|browsed|checked|verified|analy[sz]ed)\b)/i;
const unsupported = (value: string) => !value.trim() || disallowedClaim.test(value) || instructionLike(value) || containsPrivateData(value);

export function validatedResult(operation: Operation, value: unknown, input: EvidenceInput): Brief | Summary | null {
  const sources = new Map(sourcesFor(input).map((source) => [source.id, source]));
  function owners(references: Reference[]) {
    const result = new Set<string>();
    const seen = new Set<string>();
    for (const { evidenceId, quote } of references) {
      const source = sources.get(evidenceId);
      const key = `${evidenceId}\0${quote}`;
      if (!source || !quote.trim() || !source.text.includes(quote) || seen.has(key)) return null;
      seen.add(key);
      result.add(source.ownerId);
    }
    return result;
  }

  if (operation === 'summary') {
    const parsed = summarySchema.safeParse(value);
    if (!parsed.success || !parsed.data.claims.length || parsed.data.limitations.some(unsupported)) return null;
    return parsed.data.claims.every(({ text, evidence }) => !unsupported(text) && owners(evidence)?.size === 1)
      ? parsed.data : null;
  }

  const parsed = briefSchema.safeParse(value);
  if (!parsed.success) return null;
  const { reasons, conversationStarters, limitations, optionalVideoIdeas } = parsed.data;
  const bothWantFilming = input.creators.every((creator) => creator.intents.includes('filming'));
  const supportedOwners = new Set<string>();
  let supported = 0;
  for (const reason of reasons) {
    if (unsupported(reason.title) || unsupported(reason.explanation)) return null;
    if (reason.status === 'unknown') {
      if (reason.evidence.length || !/\b(?:unknown|unclear|insufficient|no|can't|cannot|missing|could not|unspecified)\b/i.test(reason.explanation)) return null;
      continue;
    }
    const cited = owners(reason.evidence);
    if (!cited?.size || !/\b(?:could|may|might|suggests?|possible|potential|appears?|seems?)\b/i.test(reason.explanation)) return null;
    if (/\b(?:both|shared|together)\b/i.test(reason.title + ' ' + reason.explanation) && cited.size !== 2) return null;
    if (!bothWantFilming && /\b(?:wants?|intends?|plans?|hopes?|chose|chooses)\b.{0,30}\b(?:film|filming|record|shoot)\b/i.test(reason.explanation)) return null;
    supported += 1;
    cited.forEach((owner) => supportedOwners.add(owner));
  }
  if (supported && supportedOwners.size !== 2) return null;
  if ([...conversationStarters, ...limitations].some(unsupported)) return null;
  if (optionalVideoIdeas.some(({ text, evidence }) => unsupported(text) || owners(evidence)?.size !== 2)) return null;
  return parsed.data;
}

const unknown = (category: Reason['category'], title: string, explanation: string): Reason =>
  ({ status: 'unknown', category, title, explanation, evidence: [] });

function fieldQuote(creator: EvidenceInput['creators'][number], field: string, quote: string): Reference | null {
  const evidence = creator.evidence.find((source) => source.kind === 'profile_field'
    && source.id.split(':').at(-1) === field && source.text.includes(quote));
  return evidence ? { evidenceId: evidence.id, quote } : null;
}

export function pairTemplate(input: EvidenceInput | null): Brief {
  const [a, b] = input?.creators ?? [];
  const shared = (field: 'intents' | 'nicheTags' | 'formatTags', sourceField: string) => {
    const tag = a?.[field].find((value) => b?.[field].includes(value));
    if (!tag || !a || !b) return null;
    const left = fieldQuote(a, sourceField, tag);
    const right = fieldQuote(b, sourceField, tag);
    return left && right ? { tag: tag.replaceAll('_', ' '), evidence: [left, right] } : null;
  };
  const intent = shared('intents', 'intents');
  const niche = shared('nicheTags', 'niche_tags');
  const format = shared('formatTags', 'format_tags');
  const fit = niche ?? format;
  let complement: { tag: string; evidence: Reference[] } | undefined;
  for (const [strength, need] of [[a, b], [b, a]]) {
    const tag = strength?.strengthTags.find((value) => need?.needTags.includes(value));
    if (!tag || !strength || !need) continue;
    const left = fieldQuote(strength, 'strength_tags', tag);
    const right = fieldQuote(need, 'need_tags', tag);
    if (left && right) {
      complement = { tag: tag.replaceAll('_', ' '), evidence: [left, right] };
      break;
    }
  }
  return {
    schemaVersion: 1,
    reasons: [
      intent ? { status: 'supported', category: 'intent', title: 'Shared intent', explanation: `You both chose ${intent.tag}.`, evidence: intent.evidence }
        : unknown('intent', 'Shared intent unknown', 'No shared intent is available to cite.'),
      fit ? { status: 'supported', category: niche ? 'niche' : 'format', title: niche ? 'Shared niche' : 'Shared format',
        explanation: `Your supplied profiles both list ${fit.tag}.`, evidence: fit.evidence }
        : unknown('content', 'Content fit unknown', 'No supplied excerpt supports a comparison.'),
      complement ? { status: 'supported', category: 'complement', title: 'Strength and need',
        explanation: `One creator lists ${complement.tag} as a strength and the other lists it as a need.`, evidence: complement.evidence }
        : unknown('complement', 'Complement unknown', 'No demonstrated complement yet.'),
    ],
    conversationStarters: intent ? ['What would you each like to get out of this conversation?'] : [],
    optionalVideoIdeas: [],
    limitations: [],
  };
}

export function summaryTemplate(input: EvidenceInput | null): Summary {
  const claims = sourcesFor(input)
    .filter((item) => item.kind === 'profile_field' && /:(bio|niche_tags|format_tags)$/.test(item.id))
    .filter((item) => !instructionLike(item.text))
    .slice(0, 3)
    .map((item) => ({ text: item.text.slice(0, 180), evidence: [{ evidenceId: item.id, quote: item.text.slice(0, 180) }] }));
  return { schemaVersion: 1, claims, limitations: [claims.length ? 'From your profile.' : 'No supplied profile details to summarize.'] };
}
