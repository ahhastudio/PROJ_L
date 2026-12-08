import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { generateMonsters } from '../../src/sim/spawn';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';
import type { ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const FULL = { aimX: 0, chargeRatio: 1 };

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword'], chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, pierce: 2 },
    priest: { reach: 150, powerSave: 0.25, undeadDps: 1 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
    ...over,
  };
}
const withActive = (active: ClassId[], over: Partial<PartyStats> = {}): PartyStats => mkStats({ active, ...over });

let nextId = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, type: 't', d, x: 0, hp, maxHp: hp, gold: 3, radius: 0.5,
    undead: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}

interface Played { sim: RunSim; events: SimEvent[]; launchTimes: { cls: ClassId; time: number }[]; steps: number }
function play(stats: PartyStats, monsters: Monster[]): Played {
  const sim = new RunSim(data, stats, monsters, FULL);
  const events: SimEvent[] = [];
  const launchTimes: { cls: ClassId; time: number }[] = [];
  let steps = 0;
  const dt = 1 / b.simHz;
  const limit = Math.ceil(b.maxRunSimSeconds * b.simHz) + 10;
  while (!sim.finished && steps < limit) {
    const out = sim.step(dt);
    steps++;
    for (const e of out) {
      events.push(e);
      if (e.type === 'launch') launchTimes.push({ cls: e.cls, time: sim.time });
    }
  }
  return { sim, events, launchTimes, steps };
}
const count = (events: SimEvent[], type: SimEvent['type']): number => events.filter((e) => e.type === type).length;

describe('RunSim', () => {
  it('finishes a new-game run on a generated road', () => {
    const stats = computeStats(newProgress(), data);
    const { sim, steps } = play(stats, generateMonsters(1, data));
    expect(sim.finished).toBe(true);
    expect(steps).toBeLessThan(b.maxRunSimSeconds * b.simHz + 10);
    const r = sim.result();
    expect(r.distance).toBeGreaterThan(15);
    expect(r.distance).toBeLessThan(b.roadLength);
    expect(r.kills).toBeGreaterThanOrEqual(1);
    expect(r.gold).toBeGreaterThan(0);
  });

  it('is deterministic for the same input', () => {
    const stats = computeStats(newProgress(), data);
    const a = play(stats, generateMonsters(1, data));
    const c = play(stats, generateMonsters(1, data));
    expect(c.sim.result()).toEqual(a.sim.result());
    expect(c.events.length).toBe(a.events.length);
  });

  it('launches three classes launchGap apart in class order', () => {
    const { launchTimes } = play(withActive(['sword', 'archer', 'mage']), [mk(5000, 1)]);
    expect(launchTimes.map((l) => l.cls)).toEqual(['sword', 'archer', 'mage']);
    launchTimes.forEach((l, i) => expect(Math.abs(l.time - i * b.launchGap)).toBeLessThanOrEqual(1 / b.simHz + 1e-9));
  });

  it('closes the gap of a missing class', () => {
    const { launchTimes } = play(withActive(['sword', 'mage']), [mk(5000, 1)]);
    expect(launchTimes.map((l) => l.cls)).toEqual(['sword', 'mage']);
    expect(Math.abs(launchTimes[1].time - b.launchGap)).toBeLessThanOrEqual(1 / b.simHz + 1e-9);
  });

  it('emits one sanctuary event only when the priest is active', () => {
    const withP = play(withActive(['sword', 'priest']), [mk(5000, 1)]);
    expect(count(withP.events, 'sanctuary')).toBe(1);
    expect(count(withP.events, 'launch')).toBe(1);
    expect(count(play(withActive(['sword']), [mk(5000, 1)]).events, 'sanctuary')).toBe(0);
  });

  it('ends at the road length on an empty road, finished emitted once and last', () => {
    const { sim, events } = play(mkStats(), []);
    expect(sim.result().distance).toBe(b.roadLength);
    expect(count(events, 'finished')).toBe(1);
    expect(events[events.length - 1].type).toBe('finished');
    expect(sim.step(1 / b.simHz)).toEqual([]);
  });

  it('finishes when sanctuary burns every undead and flight stops early', () => {
    const stats = withActive(['sword', 'priest'], { sword: { power: 0.001, halfWidth: 2.5 } });
    const ms = [mk(50, 1, { undead: true, x: 5 }), mk(80, 1, { undead: true, x: -5 })];
    const { sim } = play(stats, ms);
    expect(sim.finished).toBe(true);
    expect(ms.every((m) => !m.alive)).toBe(true);
    expect(sim.result().kills).toBe(2);
  });

  it('kills the demon lord with enormous power and keeps gold finite', () => {
    const stats = withActive(['sword'], { sword: { power: 1e12, halfWidth: 2.5 } });
    const { sim } = play(stats, generateMonsters(1, data));
    const r = sim.result();
    expect(r.demonLordKilled).toBe(true);
    expect(Number.isFinite(r.gold)).toBe(true);
  });

  it('stops near the barrier when power falls just short of it', () => {
    const ms = generateMonsters(1, data);
    const barrier = ms.find((m) => m.type === 'barrier')!;
    const before = ms
      .filter((m) => m.d < barrier.d && (m.blocksRoad || Math.abs(m.x) <= 2.5 + m.radius))
      .reduce((s, m) => s + m.hp, 0);
    const stats = withActive(['sword'], { sword: { power: before + barrier.hp * 0.9, halfWidth: 2.5 } });
    const { sim } = play(stats, ms);
    const r = sim.result();
    expect(r.demonLordKilled).toBe(false);
    expect(r.distance).toBeGreaterThan(barrier.d - 50);
    expect(r.distance).toBeLessThanOrEqual(barrier.d + 1);
  });
});
