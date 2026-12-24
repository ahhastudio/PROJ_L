import { describe, expect, it } from 'vitest';
import { BEACH, coastRadius, offshore } from '../../src/sim/coast';
import { catBarred } from '../../src/sim/cat-dash';
import { GAME_DATA as data } from '../../src/sim/data';

const all = Array.from({ length: 3600 }, (_, i) => i / 3600 * Math.PI * 2);

describe('coast', () => {
  it('keeps the whole monster land dry, beach included', () => {
    expect(Math.min(...all.map(coastRadius)) - BEACH).toBeGreaterThan(data.balance.roadLength);
  });

  it('closes on itself with no step at due south', () => {
    expect(coastRadius(Math.PI - 1e-7)).toBeCloseTo(coastRadius(-Math.PI + 1e-7), 3);
    for (const [i, b] of all.entries()) expect(Math.abs(coastRadius(b) - coastRadius(all[(i + 1) % all.length]))).toBeLessThan(18);
  });

  it('puts the demon castle on dry land with room behind it', () => {
    for (const wx of [-240, 0, 240]) expect(offshore(wx, data.zones.demonLordAt + 260)).toBeLessThan(-BEACH);
  });

  it('lets the cat reach the water but not swim', () => {
    const at = (b: number, off: number) => { const r = coastRadius(b) + off; return catBarred(r * Math.sin(b), r * Math.cos(b), data); };
    for (const b of [.8, 1.9, 3.1, 4.6]) { expect(at(b, -8)).toBe(false); expect(at(b, 1)).toBe(true); }
  });
});
