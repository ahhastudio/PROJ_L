import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { ItemId, Monster, PartyStats, RaidMapDef } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
const S = data.balance.raid.items.sprinkler;
const OPEN: RaidMapDef = { id: 'open', theme: 'default', paths: [{ pts: [[0, 0], [0, 240]], w: 240 }], entrances: [0] };
const D = { ...data, raidMaps: [...data.raidMaps, OPEN] };
const NONE: Record<ItemId, number> = { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 };
function party(items: Partial<Record<ItemId, number>>, house: Partial<PartyStats['house']> = {}): PartyStats {
  const s = computeStats(newProgress(), data);
  return { ...s, active: ['sword'], main: 'sword', items: { ...NONE, ...items }, house: { ...s.house, ...house } };
}
const HP = 1e9;
/** 물건을 맵 좌표에 놓은 습격과, 몬스터 하나 */
function setup(stats: PartyStats, places: Record<string, [number, number]>, monster: [number, number]) {
  const sim = new RaidSim(D, 0, 3, null, undefined, undefined, { map: 'open', count: 200 });
  const spot = (x: number, d: number): [number, number] => { const w = sim.grid.world(x, d); return [w.wx, w.wy]; };
  sim.equip(['sword', ...Object.keys(places)], stats.items!);
  for (const [k, p] of Object.entries(places)) expect(sim.placeAt(k, ...spot(...p))).toBe(true);
  sim.monsters.forEach((m, i) => { m.alive = i === 0; });
  const m: Monster = sim.monsters[0];
  [m.wx, m.wy] = spot(...monster);
  m.hp = m.maxHp = HP;
  return { sim, m, spot };
}
const steps = (sim: RaidSim, stats: PartyStats, seconds: number) => { for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(stats, DT); };

describe('스프링클러', () => {
  it('둘레 안의 몬스터는 젖고, 레벨이 오르면 더 많이 아프다', () => {
    for (const [level, mult] of [[1, 1 + S.bonus], [5, 1 + S.bonus + 4 * S.bonusLevel]] as const) {
      const stats = party({ sprinkler: level });
      const { sim, m } = setup(stats, { sprinkler: [0, 40] }, [0, 46]);
      sim.step(stats, DT);
      expect(m.wet).toBeCloseTo(mult, 6);
    }
    expect(1 + S.bonus).toBeCloseTo(1.25, 6);
  });
  it('둘레 밖은 젖지 않고, 레벨이 오르면 둘레가 넓어진다', () => {
    const far: [number, number] = [0, 40 + S.radius + 3];
    const one = party({ sprinkler: 1 }), a = setup(one, { sprinkler: [0, 40] }, far);
    a.sim.step(one, DT);
    expect(a.m.wet).toBeUndefined();
    const five = party({ sprinkler: 5 }), b = setup(five, { sprinkler: [0, 40] }, far);
    b.sim.step(five, DT);
    expect(b.m.wet).toBeGreaterThan(1);
  });
  it('벗어나도 3초 동안은 젖어 있다', () => {
    const stats = party({ sprinkler: 1 });
    const { sim, m, spot } = setup(stats, { sprinkler: [0, 40] }, [0, 46]);
    sim.step(stats, DT);
    [m.wx, m.wy] = spot(0, 200);
    steps(sim, stats, S.linger - 0.1);
    expect(m.wet).toBeGreaterThan(1);
    steps(sim, stats, 0.2);
    expect(m.wet).toBeUndefined();
  });
  it('둘이 겹쳐도 한 대와 같다', () => {
    const stats = party({ sprinkler: 3 });
    const { sim, m } = setup(stats, { sprinkler: [0, 40], 'sprinkler:1': [5, 40] }, [2, 44]);
    sim.step(stats, DT);
    expect(m.wet).toBeCloseTo(1 + S.bonus + 2 * S.bonusLevel, 6);
  });
  it('젖은 몬스터는 주인공의 공격에 더 많이 깎인다', () => {
    const lost = (level: number) => {
      const stats = party({ sprinkler: level });
      const { sim, m } = setup(stats, level ? { sprinkler: [0, 40] } : {}, [0, 50]);
      const me = sim.positionOf('sword');
      sim.fire(stats, { ox: me.x, oy: me.y, bearing: Math.atan2(m.wx - me.x, m.wy - me.y), chargeRatio: 1, pitch: 0 });
      for (let i = 0; i < 2 / DT && m.hp === HP; i++) sim.step(stats, DT);
      return { lost: HP - m.hp, wet: m.wet };
    };
    const dry = lost(0), wet = lost(1);
    expect(dry.lost).toBeGreaterThan(0);
    expect(wet.wet).toBeGreaterThan(1);
    expect(wet.lost / dry.lost).toBeCloseTo(1 + S.bonus, 3);
  });
  it('젖은 몬스터는 자명종에도 더 많이 깎인다', () => {
    const lost = (level: number) => {
      const stats = party({ clock: 1, sprinkler: level });
      const { sim, m } = setup(stats, level ? { clock: [0, 40], sprinkler: [5, 40] } : { clock: [0, 40] }, [0, 47]);
      steps(sim, stats, data.balance.raid.items.clock.delay + 0.2);
      return HP - m.hp;
    };
    const dry = lost(0);
    expect(dry).toBeGreaterThan(0);
    expect(lost(1) / dry).toBeCloseTo(1 + S.bonus, 3);
  });
  it('젖은 몬스터는 가시 울타리에도 더 많이 깎인다', () => {
    const lost = (level: number) => {
      const stats = party({ sprinkler: level }, { fence: 5, spikes: 0.03 });
      const { sim, m } = setup(stats, level ? { sprinkler: [0, 20] } : {}, [0, data.balance.yardRadius + 0.2]);
      steps(sim, stats, 0.5);
      return HP - m.hp;
    };
    const dry = lost(0);
    expect(dry).toBeGreaterThan(0);
    expect(lost(1) / dry).toBeCloseTo(1 + S.bonus, 2);
  });
  it('긴 성역도 습격에서는 배치 반경까지 보이고 그 밖의 악마를 태우지 않는다', () => {
    const stats = party({});
    stats.active.push('priest');
    stats.priest.reach = 2500;
    const range = data.balance.raid.placeRange;
    const { sim, m, spot } = setup(stats, {}, [0, range + 12]);
    m.demonic = true;
    sim.fire(stats, { ox: 0, oy: 0, bearing: sim.bearing + Math.PI, chargeRatio: 1, pitch: 0 });
    expect(sim.step(stats, DT)).toContainEqual({ type: 'sanctuary', reach: range });
    expect(m.hp).toBe(HP);
    [m.wx, m.wy] = spot(0, range - 2);
    sim.step(stats, DT);
    expect(m.hp).toBeLessThan(HP);
    expect(stats.priest.reach).toBe(2500);
  });
  it('젖은 악마는 성역에도 더 많이 탄다', () => {
    const lost = (level: number) => {
      const base = party({ sprinkler: level });
      const stats: PartyStats = { ...base, active: ['sword', 'priest'], priest: { ...base.priest, reach: 100, demonDps: 50 } };
      const { sim, m } = setup(stats, level ? { sprinkler: [0, 44] } : {}, [0, 50]);
      m.demonic = true;
      m.d = 50;
      steps(sim, stats, 0.5);
      return HP - m.hp;
    };
    const dry = lost(0);
    expect(dry).toBeGreaterThan(0);
    expect(lost(1) / dry).toBeCloseTo(1 + S.bonus, 2);
  });
  it('젖은 몬스터는 기사 유물의 칼에도 더 많이 깎인다', () => {
    const lost = (level: number) => {
      const base = party({ sprinkler: level });
      const stats: PartyStats = { ...base, relic: { ...base.relic!, knights: 1 } };
      const { sim, m } = setup(stats, level ? { sprinkler: [0, 30] } : {}, [0, 32]);
      sim.step(stats, DT);
      return HP - m.hp;
    };
    const dry = lost(0);
    expect(dry).toBeGreaterThan(0);
    expect(lost(1) / dry).toBeCloseTo(1 + S.bonus, 3);
  });
});
