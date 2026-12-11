import { describe, expect, it } from 'vitest';
import { closedPath, wobbly } from '../../src/ui/ink-shape';

describe('삐뚤한 동그라미', () => {
  it('반지름에서 크게 벗어나지 않고 늘 같다', () => {
    for (const seed of [0, 3, 40]) for (const p of wobbly(26, seed)) {
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(25);
      expect(Math.hypot(p.x, p.y)).toBeLessThan(27);
    }
    expect(wobbly(10, 5)).toEqual(wobbly(10, 5));
  });
  it('닫힌 길이 된다', () => { expect(closedPath(wobbly(10, 1))).toMatch(/^M.*Z$/); });
});
