import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RaidSim } from '../../src/sim/raid';
import { monsterGold, monsterHp } from '../../src/sim/spawn';
import type { ClassId, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const r = b.raid;
const DT = 1 / b.simHz;
const FULL = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1 };

function mkStats(active: ClassId[], over: Partial<PartyStats> = {}): PartyStats {
  return {
    active, chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, pierce: 2 },
    priest: { reach: 150, powerSave: 0.25, undeadDps: 1 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
    ...over,
  };
}
const strong = (active: ClassId[] = ['sword']): PartyStats =>
  mkStats(active, { sword: { power: 1e9, halfWidth: 6 } });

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
        expect(m.d).toBeGreaterThanOrEqual(r.startMin);
        expect(m.d).toBeLessThanOrEqual(r.startMax);
        expect(Math.abs(m.x)).toBeLessThanOrEqual(b.roadHalf);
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
    const minD = Math.min(...sim.monsters.map((m) => m.d));
    const events = runUntilDone(sim, mkStats(['sword']));
    expect(sim.outcome).toBe('fail');
    const types = events.map((e) => e.type);
    expect(types).toContain('raidBreach');
    expect(types.indexOf('raidBreach')).toBeLessThan(types.indexOf('finished'));
    expect(types[types.length - 1]).toBe('finished');
    expect(events.filter((e) => e.type === 'finished')).toHaveLength(1);
    // breach time near (nearest start - failLine) / walkSpeed
    const expected = (minD - r.failLine) / r.walkSpeed;
    expect(sim.monsters.some((m) => m.d <= r.failLine)).toBe(true);
    expect(Math.abs(sim.time - expected)).toBeLessThan(2 * DT + 1e-6);
  });

  it('succeeds with an overwhelming shot, multiplies gold by rewardMult and then ignores steps', () => {
    const sim = new RaidSim(data, 0, 1);
    const stats = strong();
    sim.fire(stats, FULL);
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
    const stats = mkStats(['sword'], { sword: { power: 1e9, halfWidth: 0.01 } });
    sim.fire(stats, { ox: 0, oy: 0, bearing: 0, chargeRatio: 1 });
    const events = runUntilDone(sim, stats);
    expect(sim.outcome).toBe('fail');
    const killGold = events.reduce((s, e) => (e.type === 'kill' ? s + e.gold : s), 0);
    expect(sim.result().gold).toBeCloseTo(killGold, 6);
  });

  it('schedules one projectile per flying class per fire, launchGap apart', () => {
    const stats = mkStats(['sword', 'mage', 'priest']);
    const sim = new RaidSim(data, 3, 1);
    sim.fire(stats, FULL);
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(0.5 / DT); i++) { events.push(...sim.step(stats, DT)); }
    sim.fire(stats, FULL);
    for (let i = 0; i < Math.round(2 * b.launchGap / DT) + 5; i++) events.push(...sim.step(stats, DT));
    expect(sim.projectiles).toHaveLength(2 * 2);
    expect(events.filter((e) => e.type === 'launch')).toHaveLength(4);
    expect(events.filter((e) => e.type === 'sanctuary')).toHaveLength(1);
  });

  it('removes projectiles that fly past startMax + 50', () => {
    const stats = mkStats(['sword'], { sword: { power: 1e9, halfWidth: 0.01 } });
    const sim = new RaidSim(data, 0, 1);
    sim.fire(stats, { ox: 0, oy: 0, bearing: 0, chargeRatio: 1 });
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
});
