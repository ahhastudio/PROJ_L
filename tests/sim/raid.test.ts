import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RaidSim } from '../../src/sim/raid';
import { monsterGold, monsterHp } from '../../src/sim/spawn';
import type { ClassId, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const r = b.raid;
const DT = 1 / b.simHz;
const FULL = (bearing: number) => ({ ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 });
const aimed = (sim: RaidSim) => FULL(sim.bearing);

function mkStats(active: ClassId[], over: Partial<PartyStats> = {}): PartyStats {
  return {
    active, main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { reach: 150, powerSave: 0.25, demonDps: 1, power: 100, halfWidth: 3, demonMult: 1, range: 1e5 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
    union: { power: 1, cooldownMult: 1 },
    ...over,
  };
}
const strong = (active: ClassId[] = ['sword']): PartyStats =>
  mkStats(active, { sword: { power: 1e9, halfWidth: 6, keep: 0 } });
// 한 방에 부채꼴 전체를 덮는 폭
const wide = (): PartyStats => mkStats(['sword'], { sword: { power: 1e9, halfWidth: 1000, keep: 0 } });

function runUntilDone(sim: RaidSim, stats: PartyStats, maxSteps = 20000): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < maxSteps && sim.outcome === 'ongoing'; i++) all.push(...sim.step(stats, DT));
  return all;
}

describe('RaidSim', () => {
  it('spawns countBase + countPerRaid * index monsters from the zone after the gatekeeper', () => {
    for (const i of [0, 3]) {
      const sim = new RaidSim(data, i, 1);
      expect(sim.monsters).toHaveLength(r.countBase + r.countPerRaid * i);
      const zone = data.zones.zones.find((z) => z.from === data.zones.gatekeepers[i])!;
      for (const m of sim.monsters) {
        expect(zone.types).toContain(m.type);
        const rr = Math.hypot(m.wx, m.wy);
        expect(rr).toBeGreaterThanOrEqual(r.startMin - 1e-6);
        expect(rr).toBeLessThanOrEqual(r.startMax + 1e-6);
      }
    }
  });

  it('uses one hp factor per raid: hp = monsterHp(type, gate) x hpFactors[index]', () => {
    expect(r.hpFactors).toHaveLength(data.zones.gatekeepers.length);
    data.zones.gatekeepers.forEach((gate, i) => {
      const sim = new RaidSim(data, i, 3);
      for (const m of sim.monsters) {
        expect(m.maxHp).toBeCloseTo(monsterHp(m.type, gate, data) * r.hpFactors[i], 6);
        expect(m.hp).toBe(m.maxHp);
        expect(m.gold).toBeCloseTo(monsterGold(m.type, gate, data), 6);
      }
    });
  });

  it('fails with a breach when nothing is fired', () => {
    const sim = new RaidSim(data, 0, 1);
    const minR = Math.min(...sim.monsters.map((m) => Math.hypot(m.wx, m.wy)));
    const events = runUntilDone(sim, mkStats(['sword']));
    expect(sim.outcome).toBe('fail');
    const types = events.map((e) => e.type);
    expect(types).toContain('raidBreach');
    expect(types.indexOf('raidBreach')).toBeLessThan(types.indexOf('finished'));
    expect(types[types.length - 1]).toBe('finished');
    expect(events.filter((e) => e.type === 'finished')).toHaveLength(1);
    // breach time near (nearest start - yardRadius) / walkSpeed
    const expected = (minR - b.yardRadius) / r.walkSpeed;
    expect(sim.monsters.some((m) => Math.hypot(m.wx, m.wy) <= b.yardRadius)).toBe(true);
    expect(Math.abs(sim.time - expected)).toBeLessThan(2 * DT + 1e-6);
  });

  it('succeeds with an overwhelming shot, multiplies gold by rewardMult and then ignores steps', () => {
    const sim = new RaidSim(data, 0, 1);
    const stats = wide();
    sim.fire(stats, aimed(sim));
    const events = runUntilDone(sim, stats);
    expect(sim.outcome).toBe('success');
    expect(events[events.length - 1]).toEqual({ type: 'finished' });
    const killGold = events.reduce((s, e) => (e.type === 'kill' ? s + e.gold : s), 0);
    const res = sim.result();
    expect(res.kills).toBe(sim.monsters.length);
    expect(res.gold).toBeCloseTo(killGold * r.rewardMult, 6);
    const snapshot = JSON.stringify(sim.monsters);
    expect(sim.step(stats, DT)).toEqual([]);
    expect(JSON.stringify(sim.monsters)).toBe(snapshot);
  });

  it('fail result gold is the plain sum', () => {
    const sim = new RaidSim(data, 0, 1);
    const stats = mkStats(['sword'], { sword: { power: 1e9, halfWidth: 0.01, keep: 0 } });
    sim.fire(stats, aimed(sim));
    const events = runUntilDone(sim, stats);
    expect(sim.outcome).toBe('fail');
    const killGold = events.reduce((s, e) => (e.type === 'kill' ? s + e.gold : s), 0);
    expect(sim.result().gold).toBeCloseTo(killGold, 6);
  });

  it('schedules one projectile per flying class per fire, launchGap apart', () => {
    const stats = mkStats(['sword', 'mage', 'priest']);
    const sim = new RaidSim(data, 3, 1);
    sim.fire(stats, aimed(sim));
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(0.5 / DT); i++) { events.push(...sim.step(stats, DT)); }
    sim.fire(stats, aimed(sim));
    for (let i = 0; i < Math.round(2 * b.launchGap / DT) + 5; i++) events.push(...sim.step(stats, DT));
    expect(sim.projectiles).toHaveLength(2 * 2);
    expect(events.filter((e) => e.type === 'launch')).toHaveLength(4);
    expect(events.filter((e) => e.type === 'sanctuary')).toHaveLength(1);
  });

  it.each([['sword', ['sword', 'archer', 'mage']], ['priest', ['sword', 'archer', 'mage', 'priest']]] as [ClassId, ClassId[]][])(
    'the whole party fires; the priest joins only as the main hero (main %s)', (main, want) => {
      const stats = mkStats(['sword', 'archer', 'mage', 'priest'], { main });
      const sim = new RaidSim(data, 3, 1);
      sim.fire(stats, aimed(sim));
      const events: SimEvent[] = [];
      for (let i = 0; i < Math.round(3 * b.launchGap / DT) + 5; i++) events.push(...sim.step(stats, DT));
      expect(events.flatMap((e) => (e.type === 'launch' ? [e.cls] : []))).toEqual(want);
    });

  it('removes projectiles that fly past startMax + 50', () => {
    const stats = mkStats(['sword'], { sword: { power: 1e9, halfWidth: 0.01, keep: 0 } });
    const sim = new RaidSim(data, 0, 1);
    sim.fire(stats, aimed(sim));
    const events: SimEvent[] = [];
    for (let i = 0; i < 2000 && sim.outcome === 'ongoing'; i++) events.push(...sim.step(stats, DT));
    expect(events.some((e) => e.type === 'projEnd')).toBe(true);
    expect(sim.projectiles.every((p) => !p.alive)).toBe(true);
    expect(sim.projectiles[0].d).toBeLessThanOrEqual(r.startMax + 50 + stats.flightSpeed * DT);
  });

  it('is deterministic per seed', () => {
    const a = new RaidSim(data, 2, 77);
    const c = new RaidSim(data, 2, 77);
    const d = new RaidSim(data, 2, 78);
    expect(a.monsters).toEqual(c.monsters);
    expect(a.monsters).not.toEqual(d.monsters);
  });

  it('places every monster within bearing +- spread, walking in straight toward the house', () => {
    const sim = new RaidSim(data, 1, 5);
    expect(sim.bearing).toBeGreaterThanOrEqual(0);
    expect(sim.bearing).toBeLessThan(2 * Math.PI);
    const offs = sim.monsters.map((m) => {
      expect(m.key).toBe(`raid:${m.id}`);
      const diff = Math.atan2(Math.sin(Math.atan2(m.wx, m.wy) - sim.bearing), Math.cos(Math.atan2(m.wx, m.wy) - sim.bearing));
      expect(Math.abs(diff)).toBeLessThanOrEqual(r.spread + 1e-9);
      return diff;
    });
    expect(Math.max(...offs) - Math.min(...offs)).toBeGreaterThan(0);
    const m0 = sim.monsters[0];
    const r0 = Math.hypot(m0.wx, m0.wy), a0 = Math.atan2(m0.wx, m0.wy);
    sim.step(mkStats(['sword']), DT);
    expect(Math.hypot(m0.wx, m0.wy)).toBeCloseTo(r0 - r.walkSpeed * DT, 6);
    expect(Math.atan2(m0.wx, m0.wy)).toBeCloseTo(a0, 9);
  });

  it('succeeds firing repeatedly toward the raid and fails firing the opposite way', () => {
    const stats = strong();
    const good = new RaidSim(data, 0, 9);
    for (let i = 0; good.outcome === 'ongoing' && i < 20000; i++) {
      if (i % 30 === 0) good.fire(stats, aimed(good));
      good.step(stats, DT);
    }
    expect(good.outcome).toBe('success');

    const bad = new RaidSim(data, 0, 9);
    for (let i = 0; bad.outcome === 'ongoing' && i < 20000; i++) {
      if (i % 30 === 0) bad.fire(stats, FULL(bad.bearing + Math.PI));
      bad.step(stats, DT);
    }
    expect(bad.outcome).toBe('fail');
    expect(bad.result().kills).toBe(0);
  });

  it('same seed gives the same bearing and layout', () => {
    expect(new RaidSim(data, 2, 77).bearing).toBe(new RaidSim(data, 2, 77).bearing);
    expect(new RaidSim(data, 2, 77).bearing).not.toBe(new RaidSim(data, 2, 78).bearing);
  });

  it('leaves alive monsters with d = range from the house and x = 0 after every step', () => {
    const stats = strong();
    const sim = new RaidSim(data, 0, 4);
    const check = (): void => {
      for (const m of sim.monsters) {
        if (!m.alive) continue;
        expect(Math.abs(m.d - Math.hypot(m.wx, m.wy))).toBeLessThan(1e-9);
        expect(m.x).toBe(0);
      }
    };
    check();
    sim.step(stats, DT);
    check();
    sim.fire(stats, FULL(sim.bearing + 1));
    let sawLive = false;
    for (let i = 0; i < 120 && sim.outcome === 'ongoing'; i++) {
      sim.step(stats, DT);
      if (sim.projectiles.some((p) => p.alive)) sawLive = true;
      check();
    }
    expect(sawLive).toBe(true);
    const breach = new RaidSim(data, 0, 4);
    runUntilDone(breach, stats);
    expect(breach.outcome).toBe('fail');
    for (const m of breach.monsters) {
      expect(Math.abs(m.d - Math.hypot(m.wx, m.wy))).toBeLessThan(1e-9);
      expect(m.x).toBe(0);
    }
  });
});
