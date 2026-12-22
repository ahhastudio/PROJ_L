import { describe, expect, it } from 'vitest';
import { SEED, shotGrowth, vigor, zealOf } from '../src/shot-growth';
import { finishSize } from '../src/render/solo-finish';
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

  it('궁수와 마법사도 작게 시작해 자란다', () => {
    const full = grow('archer', all);
    expect(zealOf('archer', SEED, 0)).toBe(0);
    expect(zealOf('archer', grow('archer', { archer_power: 5 }), 0)).toBeGreaterThan(0);
    expect(zealOf('archer', full, 1)).toBe(1);
    expect(zealOf('mage', SEED, 0)).toBe(0);
    expect(zealOf('mage', grow('mage', { mage_power: 5 }), 0)).toBeGreaterThan(0);
    expect(zealOf('mage', grow('mage', all), 1)).toBe(1);
    expect(zealOf('priest', SEED, 0)).toBe(1);
    // 범위 노드(Zigzag Flight)를 찍기 전에는 화살이 꺾지 않는다: 폭의 성장이 0이다
    expect(grow('archer', { archer_power: 10, archer_fletch: 6, archer_heavy: 10 }).reach).toBe(0);
    expect(grow('archer', { archer_wide: 1 }).reach).toBeGreaterThan(0);
  });

  it('검사의 연출은 노드가 없을 때 가볍게 시작해 조금씩 거세지고, 마무리도 작게 시작해 자란다', () => {
    expect(vigor(SEED)).toBe(0);
    const early = grow('sword', { sword_root: 3, sword_edge: 2, sword_wide: 2 }), mid = grow('sword', { sword_root: 6, sword_edge: 6, sword_wide: 5 }), full = grow('sword', all);
    const steps = [SEED, early, mid, full].map((g) => vigor(g));
    expect(steps[1]).toBeGreaterThan(.15);
    expect(steps[1]).toBeLessThan(.45);
    expect(steps[2]).toBeGreaterThan(steps[1] + .1);
    expect(steps[2]).toBeLessThan(.75);
    expect(steps[3]).toBe(1);
    // 신수가 깃들면 노드가 적어도 화려하다
    expect(vigor(early, .2)).toBeGreaterThan(.8);
    for (const cls of ['sword', 'archer', 'mage'] as const) expect(finishSize(cls, SEED, 0, 1)).toBeLessThan(finishSize(cls, grow(cls, all), 1, 1) * .5);
  });
});
