import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { computeStats } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';

const at = (levels: Record<string, number>) => computeStats({ ...newProgress(), levels }, GAME_DATA);
const node = (id: string) => GAME_DATA.nodes.find((n) => n.id === id)!;

describe('영웅 지원 노드 능력치', () => {
  it('기본값', () => {
    const s = at({});
    expect(s.sword.raidBleed ?? 0).toBe(0);
    expect(s.sword.raidShove ?? 0).toBe(0);
    expect(s.archer.raidBounce ?? 0).toBe(0);
    expect(s.archer.raidRange ?? 1).toBe(1);
  });

  it('습격 노드', () => {
    expect(at({ sword_bleed: 5 }).sword.raidBleed).toBeCloseTo(0.5, 9);
    expect(at({ sword_shove: 5 }).sword.raidShove).toBe(10);
    expect(at({ archer_ricochet: 5 }).archer.raidBounce).toBe(5);
    expect(at({ archer_tower: 5 }).archer.raidRange).toBeCloseTo(1.06 ** 5, 9);
  });

  it('영웅 지원', () => {
    const base = at({ archer_unlock: 1 });
    expect(at({ archer_unlock: 1, sword_whetstone: 10 }).archer.pierceKeep - base.archer.pierceKeep).toBeCloseTo(0.3, 9);
    expect(at({ archer_spotter: 10 }).mage.radius - at({}).mage.radius).toBeCloseTo(2, 9);
  });

  it('파티 지원', () => {
    const base = at({}), s = at({ sword_warcry: 10 });
    for (const c of ['sword', 'archer', 'mage'] as const) expect(s[c].power / base[c].power).toBeCloseTo(1.02 ** 10, 9);
    expect(at({ archer_eagle_call: 10 }).relic?.critChance).toBeCloseTo(0.15, 9);
  });

  it('등급별 값', () => {
    for (const id of ['sword_bleed', 'sword_shove', 'archer_ricochet', 'archer_tower']) {
      expect(node(id), id).toMatchObject({ afterRaid: true, maxLevel: 5, baseCost: 800, costGrowth: 2.3 });
    }
    for (const id of ['sword_whetstone', 'archer_spotter']) expect(node(id), id).toMatchObject({ maxLevel: 10, baseCost: 2000, costGrowth: 2.4 });
    for (const id of ['sword_warcry', 'archer_eagle_call']) expect(node(id), id).toMatchObject({ maxLevel: 10, baseCost: 5000, costGrowth: 2.5 });
    expect(node('sword_whetstone').requiresAll).toBe(true);
    expect(node('archer_spotter').requiresAll).toBe(true);
  });
});
