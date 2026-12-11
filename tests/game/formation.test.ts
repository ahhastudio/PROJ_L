import { describe, expect, it } from 'vitest';
import { formation, formationCenter } from '../../src/formation';
import type { ClassId } from '../../src/sim/types';

const ALLIES: ClassId[] = ['archer', 'mage', 'priest'];

describe('합동기 대형', () => {
  for (const n of [1, 2, 3, 4]) {
    it(`${n}명이 가운데를 두고 좌우로 고르게 선다`, () => {
      const xs = [0, ...[...formation(ALLIES.slice(0, n - 1)).values()].map((s) => s.x)].map((x) => x - formationCenter(n)).sort((a, b) => a - b);
      xs.forEach((x, i) => expect(x).toBeCloseTo(-xs[n - 1 - i]));
      for (let i = 1; i < n; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(xs[1] - xs[0]);
      if (n > 1) expect(xs[1] - xs[0]).toBeGreaterThan(1.3);
    });
  }
});
