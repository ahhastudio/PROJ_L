import { describe, expect, it } from 'vitest';
import { createProjectile, shotLife, spentAt, stepProjectile } from '../../src/sim/projectiles';
import type { ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';
import { NO_BONUS_B } from '../helpers/no-full-bonus';

// 손으로 계산한 위력 메커니즘 테스트: chargeRatio 1 = 딱 power만큼(완충 보너스 끔).
const b = NO_BONUS_B;

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}
let nextId = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, key: `t${nextId}`, type: 't', d, x: 0, wx: 0, wy: 0, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}
function fire(cls: 'sword' | 'archer', ms: Monster[], stats: PartyStats, ratio = 1, slack = 0, startD = 0) {
  const p = createProjectile(1, cls, { ox: 0, oy: 0, bearing: 0, chargeRatio: ratio, pitch: 0 }, stats, b, startD);
  const out: SimEvent[] = [];
  stepProjectile(p, ms, stats, b, 1, slack, out);
  return { p, out };
}
const withPriest = (s: PartyStats): PartyStats => ({ ...s, active: ['sword', 'priest'] as ClassId[] });

describe('마당에서 보이는 공격의 끝', () => {
  it('힘이 다하면 멈춘 자리를, 아직 나는 중이면 null을 준다', () => {
    const wall = mk(20, 1e9), { p } = fire('sword', [wall], mkStats());
    expect(p.alive).toBe(false);
    expect(spentAt([p])).toBe(20);
    const { p: flying } = fire('sword', [], mkStats({ flightSpeed: 50 }));
    expect(spentAt([flying])).toBeNull();
    expect(spentAt([p, flying])).toBeNull();
    expect(spentAt([])).toBeNull();
  });
});

describe('sword wave and arrow', () => {
  it('kills three hp-10 monsters with power 30', () => {
    const ms = [mk(20, 10), mk(30, 10), mk(40, 10)];
    const { p, out } = fire('sword', ms, mkStats());
    expect(ms.every((m) => !m.alive)).toBe(true);
    expect(p.power).toBe(0);
    expect(p.alive).toBe(false);
    expect(out.filter((e) => e.type === 'kill')).toHaveLength(3);
    expect(out.filter((e) => e.type === 'projEnd')).toHaveLength(1);
    expect(out.find((e) => e.type === 'kill')).toMatchObject({ by: 'sword', gold: 3 });
  });
  it('stops at a surviving monster', () => {
    const ms = [mk(20, 10), mk(30, 10), mk(40, 15)];
    const { p } = fire('sword', ms, mkStats());
    expect(ms[0].alive || ms[1].alive).toBe(false);
    expect(ms[2].alive).toBe(true);
    expect(ms[2].hp).toBe(5);
    expect(p.alive).toBe(false);
  });
  it('respects halfWidth plus radius', () => {
    const miss = mk(20, 10, { x: 4 });
    const hit = mk(20, 10, { x: 3 });
    expect(fire('sword', [miss], mkStats()).out.some((e) => e.type === 'hit')).toBe(false);
    expect(fire('sword', [hit], mkStats()).out.some((e) => e.type === 'hit')).toBe(true);
  });
  it('blocksRoad monsters are hit regardless of x', () => {
    const m = mk(20, 10, { x: 5, blocksRoad: true });
    expect(fire('sword', [m], mkStats()).out.some((e) => e.type === 'hit')).toBe(true);
  });
  it('arrow keeps power per pierceKeep', () => {
    const ms = [mk(20, 40), mk(30, 40)];
    const { p } = fire('archer', ms, mkStats());
    expect(ms.every((m) => !m.alive)).toBe(true);
    expect(p.power).toBe(20);
  });
  it('a hired priest no longer changes how much power a hit spends', () => {
    const s = mkStats({ sword: { power: 100, halfWidth: 2.5, keep: 0 } });
    expect(fire('sword', [mk(100, 20)], s).p.power).toBe(80);
    expect(fire('sword', [mk(100, 20)], withPriest(s)).p.power).toBe(80);
  });
  it('ends at road length with no monsters', () => {
    const s = mkStats();
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
    const out: SimEvent[] = [];
    let steps = 0;
    while (p.alive && steps++ < 100) stepProjectile(p, [], s, b, 1, 0, out);
    expect(p.d).toBeGreaterThanOrEqual(b.roadLength + b.yardRadius);
    expect(out.filter((e) => e.type === 'projEnd')).toHaveLength(1);
  });
  it('zero charge gives finite minimum power', () => {
    const s = mkStats();
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 0, pitch: 0 }, s, b, 0);
    expect(p.power).toBe(30 * 0.2);
    expect(Number.isFinite(p.power)).toBe(true);
  });
  it('slack lets approaching monsters behind d0 be hit', () => {
    const s = mkStats();
    const m = () => mk(99.5, 10);
    expect(fire('sword', [m()], s, 1, 1, 100).out.some((e) => e.type === 'hit')).toBe(true);
    expect(fire('sword', [m()], s, 1, 0, 100).out.some((e) => e.type === 'hit')).toBe(false);
  });
  it('processes unsorted monsters in ascending d', () => {
    const far = mk(40, 10);
    const near = mk(20, 10);
    const s = mkStats({ sword: { power: 10, halfWidth: 2.5, keep: 0 } });
    const { out } = fire('sword', [far, near], s);
    expect(near.alive).toBe(false);
    expect(far.alive).toBe(true);
    expect(out.find((e) => e.type === 'kill')).toMatchObject({ monsterId: near.id });
  });
  it('does not hit a monster exactly at d0 - slack', () => {
    const m = mk(99, 10);
    expect(fire('sword', [m], mkStats(), 1, 1, 100).out.some((e) => e.type === 'hit')).toBe(false);
  });
  it('copies the launch origin and bearing and flies along x = 0', () => {
    const p = createProjectile(4, 'archer', { ox: 3, oy: -4, bearing: 1.25, chargeRatio: 1, pitch: 0 }, mkStats(), b, 0);
    expect([p.ox, p.oy, p.bearing, p.d, p.x]).toEqual([3, -4, 1.25, 0, 0]);
  });
  it('a projectile with no power ends immediately', () => {
    const s = mkStats();
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
    p.power = 0;
    const out: SimEvent[] = [];
    stepProjectile(p, [mk(20, 10)], s, b, 1, 0, out);
    expect(p.alive).toBe(false);
    expect(out).toEqual([{ type: 'projEnd', projId: 1, d: 0, x: 0 }]);
  });
});

describe('넓어진 공격은 그만큼 힘을 아낀다(ease)', () => {
  const wide = mkStats({ sword: { power: 30, halfWidth: 5, keep: 0, ease: 0.5 } });
  it('보통 몬스터에게 쓰는 힘만 줄고, 길을 막는 것에는 그대로 쓴다', () => {
    expect(fire('sword', [mk(20, 10)], wide).p.power).toBeCloseTo(25);
    expect(fire('sword', [mk(20, 10, { blocksRoad: true })], wide).p.power).toBeCloseTo(20);
  });
});

describe('shotLife: 기술이 얼마나 더 갈 수 있나', () => {
  it('처음 1, 힘을 쓴 만큼 줄고, 끝나면 0', () => {
    const s = mkStats();
    const at = (hps: number[]) => fire('sword', hps.map((hp, i) => mk(20 + i, hp)), s).p;
    expect(shotLife(at([]), s)).toBeCloseTo(1);
    expect(shotLife(at([10]), s)).toBeCloseTo(2 / 3);
    expect(shotLife(at([100]), s)).toBe(0);
  });
  it('땅·하늘로 쏜 기술은 남은 거리도 본다', () => {
    const s = mkStats();
    const g = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: -0.1 }, s, b, 0);
    g.d = g.endD / 2;
    expect(shotLife(g, s)).toBeCloseTo(0.5);
  });
});
