import { expect, it } from 'vitest';
import { mapClickAction } from '../../src/ui/map-aim';

it('only the archer locks on from the world map', () => {
  expect(mapClickAction('archer')).toBe('lock');
  for (const h of ['sword', 'mage', 'priest'] as const) expect(mapClickAction(h)).toBe('turn');
});
