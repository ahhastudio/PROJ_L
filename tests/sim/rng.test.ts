import { describe, it, expect } from 'vitest';
import { Rng } from '../../src/sim/rng';

describe('Rng', () => {
  it('같은 씨앗은 같은 수열을 만든다', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('다른 씨앗은 다른 수열을 만든다', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (a.next() === b.next()) same++;
    expect(same).toBeLessThan(100);
  });

  it('next()는 항상 [0,1) 범위다', () => {
    const r = new Rng(7);
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int(2,5)는 2~5 사이 정수만 내고 양 끝을 모두 낸다', () => {
    const r = new Rng(9);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const v = r.int(2, 5);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(5);
      seen.add(v);
    }
    expect(seen.size).toBe(4);
  });

  it('range(min,max)는 [min,max) 범위다', () => {
    const r = new Rng(3);
    for (let i = 0; i < 1000; i++) {
      const v = r.range(-3, 4);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThan(4);
    }
  });
});
