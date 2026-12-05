import { expect, test } from 'bun:test';
import { compactCount, defaultLook, parseLook } from './holoLook';

test('a saved card look survives, and anything else falls back to the default', () => {
  expect(parseLook('{"foil":"gold","finish":"ink"}')).toEqual({ foil: 'gold', finish: 'ink' });
  expect(parseLook('{"foil":"toString","finish":"ink"}')).toEqual({ foil: 'prism', finish: 'ink' });
  expect([950, 12_400, 999_950, 1_250_000].map(compactCount)).toEqual(['950', '12.4K', '999.9K', '1.2M']);
  for (const saved of [null, '', 'not json', 'null', '[]', '{"foil":3}']) expect(parseLook(saved)).toEqual(defaultLook);
});
