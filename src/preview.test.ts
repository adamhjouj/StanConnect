import { expect, test } from 'bun:test';
import { circleDirectorySchema, connectionsSchema, meSchema, memberDetailSchema } from '../web/lib/contracts/member';
import { previewReads, previewRequest } from './preview';

test('preview fixtures match the API contracts', async () => {
  meSchema.parse(previewReads['/me']);
  const directory = circleDirectorySchema.parse(previewReads['/circle']);
  connectionsSchema.parse(previewReads['/connections']);
  const member = await previewRequest(`/circle/members/${directory.members[1].userId}`, 'GET');
  memberDetailSchema.parse('data' in member && member.data);
  expect(await previewRequest('/feed/leaderboard?handle=x', 'GET')).toHaveProperty('data');
  expect(await previewRequest('/meet/settings', 'PUT')).toHaveProperty('data');
  expect(await previewRequest('/nope', 'GET')).toHaveProperty('error');
});
