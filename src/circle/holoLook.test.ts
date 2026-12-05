import { expect, test } from 'bun:test';
import { defaultLook, parseLook } from './holoLook';

test('a saved card look survives, and anything else falls back to the default', () => {
  expect(parseLook('{"foil":"gold","finish":"ink"}')).toEqual({ foil: 'gold', finish: 'ink' });
  expect(parseLook('{"foil":"toString","finish":"ink"}')).toEqual({ foil: 'prism', finish: 'ink' });
  for (const saved of [null, '', 'not json', 'null', '[]', '{"foil":3}']) expect(parseLook(saved)).toEqual(defaultLook);
});
