import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { monsterHp } from '../../src/sim/spawn';
import type { Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;

/** 들판(앞마당) 30 m부터 1 m 간격으로 늘어선 고블린 줄. 체력은 실제 들판 몬스터와 같다. */
function goblinLine(count = 20): Monster[] {
  const def = data.monsters.goblin;
  return Array.from({ length: count }, (_, i) => {
    const d = 30 + i;
    const hp = monsterHp('goblin', d, data) * b.field.hp;
    return {
      id: i + 1, key: 'g' + i, type: 'goblin', d, x: 0, wx: 0, wy: d, hp, maxHp: hp, gold: def.gold,
      radius: def.radius, height: def.height, demonic: false, blocksRoad: false, alive: true, burned: false,
    };
  });
}

function shoot(stats: PartyStats, ratio: number, cls: 'sword' | 'archer' = 'sword', ms = goblinLine()): number {
  const p = createProjectile(1, cls, { ox: 0, oy: 0, bearing: 0, chargeRatio: ratio, pitch: 0 }, stats, b, 0);
  const out: SimEvent[] = [];
  for (let i = 0; i < 100000 && p.alive; i++) stepProjectile(p, ms, stats, b, 1 / 30, 0, out);
  expect(p.alive).toBe(false);
  return out.filter((e) => e.type === 'kill').length;
}

describe('zero-upgrade sword', () => {
  const stats = computeStats(newProgress(), data);
  it('kills exactly one near goblin on a tap', () => {
    expect(shoot(stats, data.balance.input.rapid.ratio)).toBe(1);
  });
  it('kills 3 to 6 near goblins just short of a full charge', () => {
    const kills = shoot(stats, 0.99);
    expect(kills).toBeGreaterThanOrEqual(3);
    expect(kills).toBeLessThanOrEqual(6);
  });
  it('a full charge is twice as strong: 7 to 10 near goblins', () => {
    const kills = shoot(stats, 1);
    expect(kills).toBeGreaterThanOrEqual(7);
    expect(kills).toBeLessThanOrEqual(10);
  });
});

describe('keep rebalance', () => {
  it('max-level keep nodes give sword.keep 0.35 and archer.pierceKeep 0.90', () => {
    const p = newProgress();
    for (const id of ['sword_keep', 'priest_edge', 'archer_keep', 'archer_through', 'sword_whetstone']) {
      p.levels[id] = data.nodes.find((n) => n.id === id)!.maxLevel;
    }
    const s = computeStats(p, data);
    expect(s.sword.keep).toBeCloseTo(0.35, 9);
    expect(s.archer.pierceKeep).toBeCloseTo(0.9, 9);
  });
  it('keep above 1 is clamped at 0.95 so the shot still ends', () => {
    const base = computeStats(newProgress(), data);
    const sword = { ...base, sword: { ...base.sword, keep: 1.5 } };
    const archer = { ...base, archer: { ...base.archer, power: 7, pierceKeep: 1.5 } };
    expect(shoot(sword, 1, 'sword', goblinLine(400))).toBeLessThan(400);
    expect(shoot(archer, 1, 'archer', goblinLine(400))).toBeLessThan(400);
  });
});
