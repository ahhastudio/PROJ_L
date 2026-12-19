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

/** 1초 동안 집 쪽으로 걸은 거리 */
function walked(stats: PartyStats, places: Record<string, [number, number]>, from: [number, number], seconds = 1) {
  const { sim, m } = setup(stats, places, from);
  const before = Math.hypot(m.wx, m.wy);
  steps(sim, stats, seconds);
  return { gone: before - Math.hypot(m.wx, m.wy), sim, m };
}

describe('스프링클러', () => {
  it('둘레 안의 몬스터는 느리게 걷고, 레벨이 오르면 더 느리다', () => {
    const free = walked(party({}), {}, [0, 46]).gone;
    const one = walked(party({ sprinkler: 1 }), { sprinkler: [0, 40] }, [0, 46]).gone;
    const five = walked(party({ sprinkler: 5 }), { sprinkler: [0, 40] }, [0, 46]).gone;
    expect(free).toBeGreaterThan(0);
    expect(one / free).toBeCloseTo(S.slow, 1);
    expect(five).toBeLessThan(one);
  });
  it('둘레 밖은 느려지지 않고, 장치 사거리 강화가 둘레를 넓힌다', () => {
    const far: [number, number] = [0, 40 + S.radius + 2];
    const one = party({ sprinkler: 1 }), a = setup(one, { sprinkler: [0, 40] }, far);
    a.sim.step(one, DT);
    expect(a.sim.chilled(a.m)).toBe(false);
    const wide = { ...one, device: { ...one.device!, range: 1.3 } }, b = setup(wide, { sprinkler: [0, 40] }, far);
    b.sim.step(wide, DT);
    expect(b.sim.chilled(b.m)).toBe(true);
  });
  it('벗어나도 linger초 동안은 느리다', () => {
    const stats = party({ sprinkler: 1 });
    const { sim, m, spot } = setup(stats, { sprinkler: [0, 40] }, [0, 46]);
    sim.step(stats, DT);
    [m.wx, m.wy] = spot(0, 200);
    steps(sim, stats, S.linger - 0.1);
    expect(sim.chilled(m)).toBe(true);
    steps(sim, stats, 0.2);
    expect(sim.chilled(m)).toBe(false);
  });
  it('둘이 겹쳐도 한 대와 같은 만큼 느리다', () => {
    const one = walked(party({ sprinkler: 1 }), { sprinkler: [0, 40] }, [0, 46]).gone;
    const two = walked(party({ sprinkler: 3 }), { sprinkler: [0, 40], 'sprinkler:1': [3, 40] }, [0, 46]).gone;
    const three = walked(party({ sprinkler: 3 }), { sprinkler: [0, 40] }, [0, 46]).gone;
    expect(two).toBeCloseTo(three, 6);
    expect(two).toBeLessThan(one + 1e-9);
  });
  it('적시지 않으므로 자명종 피해는 그대로다', () => {
    const lost = (level: number) => {
      const stats = party({ clock: 1, sprinkler: level });
      const { sim, m } = setup(stats, level ? { clock: [0, 40], sprinkler: [5, 40] } : { clock: [0, 40] }, [0, 47]);
      steps(sim, stats, data.balance.raid.items.clock.delay + 0.2);
      return HP - m.hp;
    };
    expect(lost(0)).toBeGreaterThan(0);
    expect(lost(1)).toBeCloseTo(lost(0), 6);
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
});
