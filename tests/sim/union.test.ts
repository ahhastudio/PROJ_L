import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RunSim } from '../../src/sim/run';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import { chargeUnion, newProgress, unionReady } from '../../src/sim/progress';
import { unionPower } from '../../src/sim/projectiles';
import { chargeMult } from '../../src/sim/aim';
import { loadProgress, SAVE_KEY, type KV } from '../../src/save/save';
import type { ClassId, Launch, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const u = b.union;
const FULL: Launch = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 };

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword', 'archer', 'mage', 'priest'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5 },
    archer: { power: 60, halfWidth: 0.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 0.5, radius: 4, pierce: 0 },
    priest: { reach: 150, powerSave: 0.25, undeadDps: 1, power: 100, halfWidth: 3, undeadMult: 1, keep: 0 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
    union: { unlocked: true, power: 1, chargeRate: 1 },
    ...over,
  };
}

let nextId = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, key: `t${nextId}`, type: 't', d, x: 0, wx: 0, wy: d, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    undead: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}

function play(stats: PartyStats, monsters: Monster[], union: boolean, launch: Launch = FULL): { sim: RunSim; events: SimEvent[] } {
  const sim = new RunSim(data, stats, monsters, launch, union);
  const events: SimEvent[] = [];
  const dt = 1 / b.simHz;
  for (let i = 0; i < b.maxRunSimSeconds * b.simHz + 10 && !sim.finished; i++) events.push(...sim.step(dt));
  return { sim, events };
}

const unlockedProgress = () => {
  const p = newProgress();
  for (const id of ['archer_unlock', 'mage_unlock', 'priest_unlock', 'union_unlock']) p.levels[id] = 1;
  return p;
};

describe('union finisher: stats and nodes', () => {
  it('has an unlock node and two upgrade nodes in the combo branch', () => {
    const ids = data.nodes.filter((n) => n.id.startsWith('union_')).map((n) => n.id).sort();
    expect(ids).toEqual(['union_charge', 'union_power', 'union_unlock']);
    for (const id of ids) expect(data.nodes.find((n) => n.id === id)!.branch).toBe('combo');
  });

  it('is locked by default and unlocked by union_unlock; power and chargeRate multiply', () => {
    expect(computeStats(newProgress(), data).union).toEqual({ unlocked: false, power: 1, chargeRate: 1 });
    const p = unlockedProgress();
    p.levels.union_power = 2;
    p.levels.union_charge = 1;
    const s = computeStats(p, data);
    expect(s.union.unlocked).toBe(true);
    const pw = data.nodes.find((n) => n.id === 'union_power')!.effects[0].value;
    const cr = data.nodes.find((n) => n.id === 'union_charge')!.effects[0].value;
    expect(s.union.power).toBeCloseTo(pw ** 2);
    expect(s.union.chargeRate).toBeCloseTo(cr);
  });
});

describe('union gauge', () => {
  it('fills by kills (gaugePerKill × chargeRate) and stops at 1', () => {
    const p = newProgress();
    const s = mkStats({ union: { unlocked: true, power: 1, chargeRate: 2 } });
    chargeUnion(p, 3, s, data);
    expect(p.unionGauge).toBeCloseTo(Math.min(1, 3 * u.gaugePerKill * 2));
    chargeUnion(p, 1e6, s, data);
    expect(p.unionGauge).toBe(1);
  });

  it('does not fill before the unlock', () => {
    const p = newProgress();
    chargeUnion(p, 100, mkStats({ union: { unlocked: false, power: 1, chargeRate: 1 } }), data);
    expect(p.unionGauge).toBe(0);
  });

  it('is ready only when unlocked, full and all four classes are active', () => {
    const p = newProgress();
    p.unionGauge = 1;
    expect(unionReady(p, mkStats())).toBe(true);
    expect(unionReady(p, mkStats({ active: ['sword', 'archer', 'mage'] }))).toBe(false);
    expect(unionReady(p, mkStats({ union: { unlocked: false, power: 1, chargeRate: 1 } }))).toBe(false);
    p.unionGauge = 0.99;
    expect(unionReady(p, mkStats())).toBe(false);
  });
});

describe('union run', () => {
  it('launches a single union projectile whose power follows the formula', () => {
    const s = mkStats({ union: { unlocked: true, power: 1.5, chargeRate: 1 } });
    const { sim, events } = play(s, [], true);
    const launches = events.filter((e) => e.type === 'launch');
    expect(launches).toEqual([{ type: 'launch', cls: 'union', projId: 1 }]);
    expect(sim.projectiles).toHaveLength(1);
    const expected = (30 + 60 + 50) * u.powerMult * 1.5 * chargeMult(1, b);
    expect(unionPower(s, 1, b)).toBeCloseTo(expected);
    // 성역 선언은 그대로 나온다
    expect(events.some((e) => e.type === 'sanctuary')).toBe(true);
  });

  it('explodes once where it ends, with the union blast radius', () => {
    const s = mkStats();
    const { events } = play(s, [mk(50, 1e12)], true);
    const booms = events.filter((e) => e.type === 'explode');
    expect(booms).toHaveLength(1);
    const boom = booms[0] as Extract<SimEvent, { type: 'explode' }>;
    expect(boom.radius).toBe(u.blastRadius);
    expect(boom.d).toBeCloseTo(50);
  });

  it('spends power at the union cost (less than 1) and credits kills to union', () => {
    const s = mkStats({ active: ['sword', 'archer', 'mage', 'priest'], priest: { reach: 0, powerSave: 0, undeadDps: 0, power: 100, halfWidth: 3, undeadMult: 1, keep: 0 } });
    const power = unionPower(s, 1, b);
    const hp = power / 4;
    // 비용 1이면 4마리째에서 힘이 다하지만, 비용 < 1이면 더 많이 뚫는다
    const ms = Array.from({ length: 12 }, (_, i) => mk(200 + i * 5, hp));
    const { events } = play(s, ms, true);
    const kills = events.filter((e) => e.type === 'kill') as Extract<SimEvent, { type: 'kill' }>[];
    expect(kills.length).toBeGreaterThan(4);
    expect(kills.every((k) => k.by === 'union')).toBe(true);
  });

  it('a normal run (union=false) launches the main hero only', () => {
    const { events } = play(mkStats({ main: 'archer' }), [], false);
    const cls = events.filter((e) => e.type === 'launch').map((e) => (e as { cls: ClassId }).cls);
    expect(cls).toEqual(['archer']);
  });
});

describe('union in raids', () => {
  it('raid fire with union schedules one union projectile', () => {
    const raid = new RaidSim(data, 0, 7);
    raid.fire(mkStats(), FULL, true);
    const out = raid.step(mkStats(), 1 / b.simHz);
    const launches = out.filter((e) => e.type === 'launch');
    expect(launches).toHaveLength(1);
    expect((launches[0] as { cls: string }).cls).toBe('union');
  });
});

describe('union save', () => {
  const kv = (o: unknown): KV => ({ getItem: () => JSON.stringify(o), setItem: () => {}, removeItem: () => {} });
  it('keeps the gauge clamped to 0..1, missing means 0', () => {
    const base = { version: 1, gold: 0, levels: {}, bestDistance: 0, runs: 0 };
    expect(loadProgress(kv({ ...base, unionGauge: 0.4 }), data).unionGauge).toBeCloseTo(0.4);
    expect(loadProgress(kv({ ...base, unionGauge: 7 }), data).unionGauge).toBe(1);
    expect(loadProgress(kv({ ...base, unionGauge: -2 }), data).unionGauge).toBe(0);
    expect(loadProgress(kv(base), data).unionGauge).toBe(0);
    expect(loadProgress(kv({ ...base, unionSeen: true }), data).unionSeen).toBe(true);
    expect(SAVE_KEY).toBeTruthy();
  });
});
