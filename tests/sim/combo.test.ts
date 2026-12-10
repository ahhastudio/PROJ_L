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
const withPriest = (s: PartyStats): PartyStats => ({ ...s, active: [...s.active, 'priest'] as ClassId[] });

describe('combos', () => {
  it('shatter: a sword wave finishes a burned monster at amplified damage', () => {
    const stats = mkStats({
      active: ['sword', 'mage'], sword: { power: 100, halfWidth: 2.5 },
      combo: { holyBlade: 0, fireArrow: 0, shatter: 0.5 },
      union: { unlocked: false, power: 1, chargeRate: 1 },
    });
    const m = mk(50, 100);
    explodeAt(50, 0, 4, 40, 'mage', 1, [m], stats, []);
    expect(m.hp).toBe(60);
    const p = createProjectile(2, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, stats, b, 0);
    const out: SimEvent[] = [];
    stepProjectile(p, [m], stats, b, 1, 0, out);
    expect(m.alive).toBe(false);
    expect(out.find((e) => e.type === 'hit')).toMatchObject({ damage: 60 });
    // 남은 hp 60을 1.5배 피해로 처치: 힘 소모는 60 / 1.5 = 40
    expect(p.power).toBe(60);
  });
  it('fireArrow: an arrow kill explodes radius 2 for fireArrow x remaining power', () => {
    const stats = mkStats({
      active: ['archer'], archer: { power: 60, halfWidth: 0.5, pierceKeep: 0.5 },
      combo: { holyBlade: 0, fireArrow: 0.5, shatter: 0 },
      union: { unlocked: false, power: 1, chargeRate: 1 },
    });
    const dying = mk(20, 20);
    const neighbor = mk(20, 100, { x: 1.5 });
    const p = createProjectile(1, 'archer', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, stats, b, 0);
    const out: SimEvent[] = [];
    stepProjectile(p, [dying, neighbor], stats, b, 1, 0, out);
    const ex = out.filter((e) => e.type === 'explode');
    expect(ex).toHaveLength(1);
    expect(ex[0]).toMatchObject({ d: 20, x: 0, radius: 2 });
    expect(p.power).toBe(50);              // 60 - 20 x 0.5
    expect(neighbor.hp).toBe(75);          // 0.5 x 50 = 25
    expect(neighbor.burned).toBe(true);
  });
  it('fireArrow does not trigger without the combo or for sword kills', () => {
    const archer = mkStats({ archer: { power: 60, halfWidth: 0.5, pierceKeep: 0.5 } });
    const p = createProjectile(1, 'archer', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, archer, b, 0);
    const out: SimEvent[] = [];
    stepProjectile(p, [mk(20, 20)], archer, b, 1, 0, out);
    expect(out.some((e) => e.type === 'explode')).toBe(false);
    const sword = mkStats({ combo: { holyBlade: 0, fireArrow: 0.5, shatter: 0 } });
    const sp = createProjectile(2, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, sword, b, 0);
    const out2: SimEvent[] = [];
    stepProjectile(sp, [mk(20, 10)], sword, b, 1, 0, out2);
    expect(out2.some((e) => e.type === 'explode')).toBe(false);
  });
  it('holyBlade halves sword cost inside the sanctuary with powerSave 0.25', () => {
    const stats = withPriest(mkStats({
      active: ['sword'], sword: { power: 100, halfWidth: 2.5 },
      combo: { holyBlade: 0.25, fireArrow: 0, shatter: 0 },
      union: { unlocked: false, power: 1, chargeRate: 1 },
    }));
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, stats, b, 0);
    stepProjectile(p, [mk(100, 20)], stats, b, 1, 0, []);
    expect(p.power).toBeCloseTo(90);
  });
});

describe('burnUndead', () => {
  const priest = (): PartyStats => withPriest(mkStats({ priest: { reach: 150, powerSave: 0.25, undeadDps: 4, power: 100, halfWidth: 3, undeadMult: 1, keep: 0 } }));
  it('burns undead inside reach only', () => {
    const skel = mk(100, 10, { undead: true });
    const farSkel = mk(200, 10, { undead: true });
    const goblin = mk(100, 10);
    burnUndead([skel, farSkel, goblin], priest(), 0.5, []);
    expect(skel.hp).toBe(8);
    expect(farSkel.hp).toBe(10);
    expect(goblin.hp).toBe(10);
  });
  it('emits a priest kill when the undead dies', () => {
    const skel = mk(100, 1, { undead: true });
    const out: SimEvent[] = [];
    burnUndead([skel], priest(), 0.5, out);
    expect(skel.alive).toBe(false);
    expect(skel.hp).toBe(0);
    expect(out).toEqual([{ type: 'kill', monsterId: skel.id, gold: 3, by: 'priest' }]);
  });
  it('does nothing without the priest', () => {
    const skel = mk(100, 10, { undead: true });
    burnUndead([skel], mkStats({ priest: { reach: 150, powerSave: 0.25, undeadDps: 4, power: 100, halfWidth: 3, undeadMult: 1, keep: 0 } }), 0.5, []);
    expect(skel.hp).toBe(10);
  });
});
