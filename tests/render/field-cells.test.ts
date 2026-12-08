import { describe, expect, it } from 'vitest';
import { cellLoadRange } from '../../src/render/field-cells';

describe('cellLoadRange', () => {
  const cs = 100;
  const reach = 405;

  it('covers reach around every position inside the focus cell', () => {
    for (const [fx, fy] of [[0, 0], [99.9, 99.9], [0, 99.9], [99.9, 0], [-0.1, -250.3], [1234.5, -987.6]]) {
      const cx = Math.floor(fx / cs), cy = Math.floor(fy / cs);
      const r = cellLoadRange(cx, cy, cs, reach);
      expect(r.x0).toBeLessThanOrEqual(Math.floor((fx - reach) / cs));
      expect(r.x1).toBeGreaterThanOrEqual(Math.floor((fx + reach) / cs));
      expect(r.y0).toBeLessThanOrEqual(Math.floor((fy - reach) / cs));
      expect(r.y1).toBeGreaterThanOrEqual(Math.floor((fy + reach) / cs));
    }
  });

  it('depends only on the cell, not on where the focus is inside it', () => {
    expect(cellLoadRange(3, -2, cs, reach)).toEqual({ x0: -2, x1: 8, y0: -7, y1: 3 });
  });
});
