import { z } from 'zod';
import { memberEndpoints } from './member';
import { roundSchemas } from './round';
import { ApiError } from '../../../src/api/errors';
import { followInput, groupCheckinInput, groupInput, groupPostInput } from './feed';
import { placementInput } from './placement';
import { askCreatorsInput, askPlaceInput, creatorMapInput, creatorPlacesInput, creatorProfileInput, inspoSuggestionsInput } from './creator-map';
import { contactSearchInput } from './contact-socials';
import { contactsLinkInput, contactsUnlinkInput } from './contacts';
import { stanleyInput } from './stanley';
import { meetCalendarInput, meetMessageInput, meetPlaceInput, meetSettingsInput, meetSuggestInput, meetTimesInput, meetWantInput } from './meet';

type Route = { method: string; path: string; input?: z.ZodType | null; readOnly?: boolean };
const noFields = z.strictObject({});
const generationRequest = z.strictObject({ retry: z.boolean().optional() });
const introRequest = z.strictObject({
  subjectName: z.string().trim().min(1).max(80),
  clips: z.array(z.strictObject({
    url: z.string().trim().min(8).max(2_000),
    name: z.string().trim().min(1).max(120).optional(),
    mimeType: z.string().trim().regex(/^video\/[A-Za-z0-9.+-]+$/).max(80).optional(),
  })).min(1).max(4),
});
const summaryApproval = z.strictObject({ inputHash: z.string().regex(/^[a-f0-9]{64}$/), expectedVersion: z.number().int().positive() });
const overviewQuery = z.strictObject({ circleId: z.uuid().optional(), applicationId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional() });
const routes: Route[] = [
  ...memberEndpoints.map((endpoint) => endpoint.path === 'curator/overview' ? { ...endpoint, input: overviewQuery } : endpoint),
  ...Object.entries(roundSchemas).map(([key, input]) => {
    const [method, path] = key.split(' /');
    const preview = path.endsWith('/preview');
    return { method, path, input: preview ? noFields : input, readOnly: preview };
  }),
  { method: 'POST', path: 'me/summary', input: generationRequest },
  { method: 'POST', path: 'me/summary/approve', input: summaryApproval },
  { method: 'GET', path: 'me/placement' },
  { method: 'POST', path: 'me/placement', input: placementInput },
  { method: 'POST', path: 'me/creator-map', input: creatorMapInput },
  { method: 'POST', path: 'me/inspo-suggestions', input: inspoSuggestionsInput },
  { method: 'POST', path: 'me/creator-places', input: creatorPlacesInput, readOnly: true },
  { method: 'POST', path: 'me/creator-profile', input: creatorProfileInput, readOnly: true },
  { method: 'POST', path: 'me/stanley', input: stanleyInput },
  { method: 'POST', path: 'me/contact-socials', input: contactSearchInput, readOnly: true },
  { method: 'GET', path: 'me/avatar' },
  { method: 'GET', path: 'me/contacts' },
  { method: 'GET', path: 'me/network-activity' },
  { method: 'POST', path: 'me/contacts', input: contactsLinkInput },
  { method: 'DELETE', path: 'me/contacts', input: contactsUnlinkInput },
  { method: 'POST', path: 'me/ask/place', input: askPlaceInput, readOnly: true },
  { method: 'POST', path: 'me/ask/creators', input: askCreatorsInput, readOnly: true },
  { method: 'GET', path: 'circle/members' },
  { method: 'GET', path: 'feed' },
  { method: 'PUT', path: 'feed/follow', input: followInput },
  { method: 'GET', path: 'feed/leaderboard', input: groupInput },
  { method: 'POST', path: 'feed/post', input: groupPostInput },
  { method: 'POST', path: 'feed/checkin', input: groupCheckinInput },
  { method: 'GET', path: 'inbox' },
  { method: 'GET', path: 'meet' },
  { method: 'PUT', path: 'meet/settings', input: meetSettingsInput },
  { method: 'POST', path: 'meet/calendar', input: meetCalendarInput },
  { method: 'GET', path: 'meet/montage' },
  { method: 'POST', path: 'meet/montage' },
  { method: 'GET', path: 'meet/montage/:id' },
  { method: 'PUT', path: 'meet/:id', input: meetWantInput },
  { method: 'PUT', path: 'meet/:id/place', input: meetPlaceInput },
  { method: 'POST', path: 'meet/:id/suggest', input: meetSuggestInput },
  { method: 'PUT', path: 'meet/:id/times', input: meetTimesInput },
  { method: 'GET', path: 'meet/:id/messages' },
  { method: 'POST', path: 'meet/:id/messages', input: meetMessageInput },
  { method: 'POST', path: 'meet/:id/selfie' },
  { method: 'POST', path: 'me/reset' },
  { method: 'GET', path: 'rounds/:id' },
  { method: 'GET', path: 'matches' },
  { method: 'GET', path: 'matches/:id' },
  { method: 'GET', path: 'matches/:id/partner' },
  { method: 'POST', path: 'matches/:id/brief', input: generationRequest },
  { method: 'POST', path: 'matches/:id/intro', input: introRequest },
  { method: 'GET', path: 'matches/:id/intro/:jobId' },
  { method: 'GET', path: 'curator/matches/:id' },
  { method: 'GET', path: 'curator/rounds' },
  { method: 'GET', path: 'curator/rounds/:id' },
  { method: 'GET', path: 'curator/venues' },
];

const uuid = z.uuid();
const invalid = () => new ApiError(422, 'invalid_input', 'Check the request fields and try again.');

export function gatewayRoute(method: string, url: URL) {
  if (url.pathname.length > 260 || url.search.length > 1000 || !/^\/api\/[\w-]+(?:\/[\w-]+)*$/.test(url.pathname)) {
    throw new ApiError(404, 'not_found', 'This resource is unavailable.');
  }
  const path = url.pathname.split('/').slice(2);
  const route = routes.find((candidate) => {
    if (candidate.method !== method) return false;
    const parts = candidate.path.split('/');
    return parts.length === path.length && parts.every((part, index) =>
      part.startsWith(':') ? uuid.safeParse(path[index]).success : part === path[index]);
  });
  if (!route) throw new ApiError(404, 'not_found', 'This resource is unavailable.');
  const query: Record<string, string> = Object.create(null);
  for (const [key, value] of url.searchParams) {
    if (method !== 'GET' || Object.hasOwn(query, key)) throw invalid();
    query[key] = value;
  }
  return {
    path: path.map((part) => part.toLowerCase()),
    readOnly: method === 'GET' || route.readOnly === true,
    validate(input: unknown) {
      const parsed = (route.input ?? noFields).safeParse(method === 'GET' ? query : input);
      if (!parsed.success) throw invalid();
      return parsed.data as Record<string, unknown>;
    },
  };
}

export function idempotencyKey(value: string | null) {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw new ApiError(422, 'invalid_input', 'Send a valid Idempotency-Key UUID.');
  return parsed.data.toLowerCase();
}

const failures: Record<string, [number, string]> = {
  unauthenticated: [401, 'Sign in to continue.'],
  forbidden: [403, 'This action is unavailable to your account.'],
  not_found: [404, 'This resource is unavailable.'],
  stale_version: [409, 'The record changed. Reload it and try again.'],
  state_conflict: [409, 'This action is unavailable in the current state.'],
  idempotency_conflict: [409, 'This request key was used with different input.'],
  cap_exhausted: [409, 'Your invitation allowance is currently full.'],
  follow_limit: [409, 'You can join up to 12 additional Inspo Groups.'],
  link_reissue_required: [409, 'Reissue the invitation to get a fresh link.'],
  invitation_invalid: [410, 'This invitation is unavailable. Check that you used the email address it was sent to.'],
  invalid_input: [422, 'Check the request fields and try again.'],
  profile_incomplete: [422, 'Complete your profile to continue.'],
  rate_limited: [429, 'Please wait before trying again.'],
  setup_required: [503, 'Stan Connect has not been configured.'],
  unavailable: [503, 'Stan Connect is temporarily unavailable. Try again.'],
};

export function gatewayFailure(value: unknown): ApiError {
  if (value instanceof ApiError) return value;
  const details = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const code = [details.code, details.message].find((entry): entry is string =>
    typeof entry === 'string' && Object.hasOwn(failures, entry));
  if (code) {
    const [status, message] = failures[code];
    return new ApiError(status, code, message);
  }
  if (['22P02', '22007', '22008', '22003', '23514', '23502'].includes(String(details.code))) {
    return new ApiError(422, 'invalid_input', failures.invalid_input[1]);
  }
  // The client only ever sees "temporarily unavailable", so say here what actually failed, such as a column a pending
  // migration adds. Postgres keeps the values in `details`, which stays out of the log.
  const cause = value instanceof Error ? value.message : [details.code, details.message].filter(Boolean).join(' ');
  console.error('Stan Connect is unavailable:', cause.slice(0, 300) || String(value));
  return new ApiError(503, 'unavailable', failures.unavailable[1]);
}

export function formatInvite<T extends Record<string, unknown>>(data: T, origin: string) {
  const { token, link, ...rest } = data;
  const validToken = typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) ? token :
    typeof link === 'string' ? /(?:^|\/)invite\/([0-9a-f]{64})$/.exec(link)?.[1] : undefined;
  return { ...rest, link: validToken ? `${origin}/invite/${validToken}` : null };
}
