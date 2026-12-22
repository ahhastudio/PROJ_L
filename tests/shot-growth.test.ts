import { describe, expect, it } from 'vitest';
import { SEED, shotGrowth } from '../src/shot-growth';
import { GAME_DATA } from '../src/sim/data';
import { newProgress } from '../src/sim/progress';
import { computeStats } from '../src/sim/stats';
import type { ClassId } from '../src/sim/types';

const all = Object.fromEntries(GAME_DATA.nodes.map((n) => [n.id, n.maxLevel]));
const grow = (cls: ClassId, levels: Record<string, number>) => shotGrowth(cls, computeStats({ ...newProgress(), levels }, GAME_DATA), GAME_DATA.classes, levels);

describe('노드에 따른 공격 이펙트의 성장', () => {
  it.each(['sword', 'archer', 'mage'] as const)('%s: 노드가 없으면 처음 모습, 다 찍으면 다 자란 모습이다', (cls) => {
    expect(grow(cls, {})).toEqual(SEED);
    const g = grow(cls, all);
    expect(g.reach).toBeGreaterThan(.9);
    expect(g.force).toBeGreaterThan(.9);
    expect(g).toMatchObject({ stage: 2, spirit: 1 });
  });

  it.each(['sword', 'archer', 'mage'] as const)('%s: 자기 가지를 한 노드씩 사 가면 모습은 줄지 않고, 앞쪽 노드부터 눈에 띄게 자란다', (cls) => {
    const levels: Record<string, number> = {};
    let last = grow(cls, levels), steps = 0;
    for (const n of GAME_DATA.nodes.filter((n) => n.branch === cls)) for (let lv = 1; lv <= n.maxLevel; lv++) {
      levels[n.id] = lv;
      const g = grow(cls, levels);
      expect(g.reach).toBeGreaterThanOrEqual(last.reach);
      expect(g.force).toBeGreaterThanOrEqual(last.force);
      if (g.reach > last.reach + 1e-6 || g.force > last.force + 1e-6) steps++;
      last = g;
    }
    expect(steps).toBeGreaterThan(20);
    const first = GAME_DATA.nodes.find((n) => n.branch === cls && grow(cls, { [n.id]: n.maxLevel }).force > 0)!;
    expect(grow(cls, { [first.id]: first.maxLevel }).force).toBeGreaterThan(.1);
  });
});
