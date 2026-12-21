import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { SAVE_CAP, computeStats } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';

const at = (levels: Record<string, number>) => computeStats({ ...newProgress(), levels }, GAME_DATA);
const node = (id: string) => GAME_DATA.nodes.find((n) => n.id === id)!;

describe('영웅 지원 노드 능력치', () => {
  it('기본값', () => {
    const s = at({});
    expect(s.sword.raidSwing ?? 0).toBe(0);
    expect(s.mage.raidScorch ?? 0).toBe(0);
    expect(s.mage.raidWildfire ?? 0).toBe(0);
    expect(s.priest.raidSlowRadius ?? 1).toBe(1);
    expect(s.priest.raidSlowFactor ?? 1).toBe(1);
    expect(s.priest.raidJudgment ?? 0).toBe(0);
    expect(s.relic?.critDamage).toBe(1.5);
    expect(s.sword.raidShove ?? 0).toBe(0);
    expect(s.archer.raidBounce ?? 0).toBe(0);
    expect(s.archer.raidRange ?? 1).toBe(1);
  });

  it('습격 노드', () => {
    expect(at({ sword_swing: 5 }).sword.raidSwing).toBeCloseTo(2.0, 9);
    expect(at({ mage_scorch: 5 }).mage.raidScorch).toBe(5);
    expect(at({ mage_wildfire: 5 }).mage.raidWildfire).toBeCloseTo(7.5, 9);
    const pr = at({ priest_lullaby: 5, priest_judgment: 5 }).priest;
    expect(pr.raidSlowRadius).toBeCloseTo(1.1 ** 5, 9);
    expect(pr.raidSlowFactor).toBeCloseTo(0.93 ** 5, 9);
    expect(pr.raidJudgment).toBeCloseTo(0.3, 9);
    expect(GAME_DATA.nodes.some((n) => n.id === 'sword_bleed')).toBe(false);
    expect(GAME_DATA.nodes.some((n) => n.effects.some((e) => (e.stat as string) === 'sword.raidBleed'))).toBe(false);
    expect(node('sword_shove').requires).toEqual(['sword_swing']);
    expect(at({ sword_shove: 5 }).sword.raidShove).toBe(10);
    expect(at({ archer_ricochet: 5 }).archer.raidBounce).toBe(5);
    expect(at({ archer_tower: 5 }).archer.raidRange).toBeCloseTo(1.06 ** 5, 9);
  });

  it('영웅 지원', () => {
    const base = at({ archer_unlock: 1 });
    expect(at({ archer_unlock: 1, sword_whetstone: 10 }).archer.pierceKeep - base.archer.pierceKeep).toBeCloseTo(0.3, 9);
    expect(at({ archer_spotter: 10 }).mage.radius - at({}).mage.radius).toBeCloseTo(2, 9);
    expect(at({ mage_hearth: 10 }).bless!.power - at({}).bless!.power).toBeCloseTo(0.2, 9);
    expect(at({ priest_edge: 10 }).sword.keep - at({}).sword.keep).toBeCloseTo(0.15, 9);
    expect(at({ priest_edge: 10, sword_keep: 10 }).sword.keep).toBeLessThanOrEqual(SAVE_CAP);
  });

  it('파티 지원', () => {
    const base = at({}), s = at({ sword_warcry: 10 });
    for (const c of ['sword', 'archer', 'mage'] as const) expect(s[c].power / base[c].power).toBeCloseTo(1.02 ** 10, 9);
    expect(at({ archer_eagle_call: 10 }).relic?.critChance).toBeCloseTo(0.15, 9);
    expect(at({ mage_kindling: 10 }).relic?.critDamage).toBeCloseTo(2.5, 9);
    expect(at({ priest_group: 10 }).union.cooldownMult / base.union.cooldownMult).toBeCloseTo(0.96 ** 10, 9);
  });

  it('등급별 값', () => {
    for (const id of ['sword_swing', 'sword_shove', 'archer_ricochet', 'archer_tower', 'mage_scorch', 'mage_wildfire', 'priest_lullaby', 'priest_judgment']) {
      expect(node(id), id).toMatchObject({ afterRaid: true, maxLevel: 5, baseCost: 800, costGrowth: 2.3 });
    }
    for (const id of ['sword_whetstone', 'archer_spotter', 'mage_hearth', 'priest_edge']) expect(node(id), id).toMatchObject({ maxLevel: 10, baseCost: 2000, costGrowth: 2.4 });
    for (const id of ['sword_warcry', 'archer_eagle_call', 'mage_kindling', 'priest_group']) expect(node(id), id).toMatchObject({ maxLevel: 10, baseCost: 5000, costGrowth: 2.5 });
    expect(node('sword_whetstone').requiresAll).toBe(true);
    expect(node('archer_spotter').requiresAll).toBe(true);
    expect(node('mage_hearth').requiresAll).toBe(true);
    expect(node('mage_hearth').requires).toEqual(['mage_burn', 'priest_unlock']);
  });
});
