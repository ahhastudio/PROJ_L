import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { burnUndead, createProjectile, explodeAt, stepProjectile } from '../../src/sim/projectiles';
import type { ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const b = GAME_DATA.balance;

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['mage'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 40, halfWidth: 2, radius: 4, pierce: 0 },
    priest: { reach: 150, powerSave: 0.25, undeadDps: 1, power: 100, halfWidth: 3, undeadMult: 1, keep: 0 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
    union: { unlocked: false, power: 1, chargeRate: 1 },
    ...over,
  };
}
let nextId = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, key: `t${nextId}`, type: 't', d, x: 0, wx: 0, wy: 0, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    undead: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}
function flyFireball(ms: Monster[], stats: PartyStats, maxSteps = 20) {
  const p = createProjectile(1, 'mage', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, stats, b, 0);
  const out: SimEvent[] = [];
  let steps = 0;
  while (p.alive && steps++ < maxSteps) stepProjectile(p, ms, stats, b, 1, 0, out);
  return { p, out };
}
const explosions = (out: SimEvent[]) => out.filter((e) => e.type === 'explode');

describe('fireball', () => {
  it('explodes on the first monster and kills everything in radius', () => {
    const ms = [mk(50, 30), mk(51, 30, { x: 1 }), mk(52, 30), mk(60, 30)];
    const { p, out } = flyFireball(ms, mkStats());
    expect(ms.slice(0, 3).every((m) => !m.alive)).toBe(true);
    expect(ms[3].alive).toBe(true);
    expect(ms[3].hp).toBe(30);
    expect(p.alive).toBe(false);
    expect(explosions(out)).toHaveLength(1);
    expect(explosions(out)[0]).toMatchObject({ d: 50, radius: 4 });
    expect(out.filter((e) => e.type === 'kill')).toHaveLength(3);
    expect(out.find((e) => e.type === 'kill')).toMatchObject({ by: 'mage', gold: 3 });
  });
  it('pierce 2 explodes three times, each past the previous blast', () => {
    const ms = [mk(50, 1000), mk(60, 1000), mk(70, 1000), mk(80, 1000)];
    const { p, out } = flyFireball(ms, mkStats({ mage: { power: 40, halfWidth: 2, radius: 4, pierce: 2 } }));
    const ex = explosions(out) as { d: number }[];
    expect(ex).toHaveLength(3);
    expect(ex[1].d).toBeGreaterThan(ex[0].d + 4);
    expect(ex[2].d).toBeGreaterThan(ex[1].d + 4);
    expect(p.alive).toBe(false);
    expect(ms[3].hp).toBe(1000);
  });
  it('passes through a survivor when pierce remains, and the power is not spent', () => {
    const ms = [mk(50, 100), mk(60, 30)];
    const stats = mkStats({ mage: { power: 40, halfWidth: 2, radius: 4, pierce: 1 } });
    const { out } = flyFireball(ms, stats);
    expect(ms[0].hp).toBe(60);
    expect(ms[0].burned).toBe(true);
    expect(ms[1].alive).toBe(false);
    expect(explosions(out)).toHaveLength(2);
  });
  it('deals power x (1 + powerSave) when exploding inside the sanctuary', () => {
    const m = mk(100, 100);
    flyFireball([m], mkStats({ active: ['mage', 'priest'] }));
    expect(m.hp).toBe(50);
    const far = mk(200, 100);
    flyFireball([far], mkStats({ active: ['mage', 'priest'] }));
    expect(far.hp).toBe(60);
  });
  it('contacts a blocksRoad monster regardless of x', () => {
    const m = mk(50, 30, { x: 5, blocksRoad: true });
    const { out } = flyFireball([m], mkStats());
    expect(m.alive).toBe(false);
    expect(explosions(out)).toHaveLength(1);
  });
  it('misses a monster outside halfWidth + radius', () => {
    const m = mk(50, 30, { x: 4 });
    const { out } = flyFireball([m], mkStats());
    expect(explosions(out)).toHaveLength(0);
    expect(m.hp).toBe(30);
  });
});

describe('explodeAt', () => {
  it('uses 2D distance for normal and d distance for blocksRoad', () => {
    const near = mk(10, 100, { x: 2 });          // dist 2 <= 3 + 0.5
    const side = mk(10, 100, { x: 4 });          // dist 4 > 3.5
    const wall = mk(11, 100, { x: 5, blocksRoad: true });
    const dead = mk(10, 100, { alive: false });
    const out: SimEvent[] = [];
    explodeAt(10, 0, 3, 20, 'mage', 7, [near, side, wall, dead], mkStats(), out);
    expect(near.hp).toBe(80);
    expect(side.hp).toBe(100);
    expect(wall.hp).toBe(80);
    expect(dead.hp).toBe(100);
    expect(near.burned && wall.burned).toBe(true);
    expect(side.burned).toBe(false);
    expect(out).toEqual([{ type: 'explode', projId: 7, d: 10, x: 0, radius: 3 }]);
  });
  it('amplifies by shatter only monsters burned before the blast', () => {
    const old = mk(10, 100, { burned: true });
    const fresh = mk(10, 100);
    const stats = mkStats({ combo: { holyBlade: 0, fireArrow: 0, shatter: 0.5 } });
    explodeAt(10, 0, 3, 20, 'mage', 1, [old, fresh], stats, []);
    expect(old.hp).toBe(70);
    expect(fresh.hp).toBe(80);
    expect(fresh.burned).toBe(true);
  });
  it('caps damage at remaining hp and reports kills by the given class', () => {
    const m = mk(10, 5);
    const out: SimEvent[] = [];
    explodeAt(10, 0, 3, 20, 'archer', 1, [m], mkStats({ goldMult: 2 }), out);
    expect(m.hp).toBe(0);
    expect(m.alive).toBe(false);
    expect(out).toContainEqual({ type: 'kill', monsterId: m.id, gold: 6, by: 'archer' });
  });
});
