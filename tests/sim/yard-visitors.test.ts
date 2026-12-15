import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { corridorMonsters, peacefulAt } from '../../src/sim/field';
import { newProgress } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { YardVisitors } from '../../src/sim/yard-visitors';

function advance(v: YardVisitors, seconds: number, charging = false, loafing = false) {
  for (let i = 0; i < Math.round(seconds * 20); i++) v.step(.05, 0, 11.5, 0, charging, loafing);
}

describe('마당 밖 고블린', () => {
  it('사이에 나무가 있으면 다른 길을 택하고 마당과 평화 구역을 비워 둔다', () => {
    const tree = { wx: 0, wy: 20, radius: 3 };
    const v = new YardVisitors(data, [tree]);
    expect(v.guests.length).toBe(96);
    const initial = v.guests.map(g => g.range);
    advance(v, 1);
    let closest = Infinity, gap = Infinity;
    for (const [i, g] of v.guests.entries()) {
      expect(initial[i] - g.range).toBeGreaterThanOrEqual(.5);
      expect(initial[i] - g.range).toBeLessThanOrEqual(1.001);
      expect(peacefulAt(g.angle, data)).toBe(false);
    }
    for (let t = 0; t < 80; t++) {
      advance(v, 1);
      for (const g of v.guests) {
        closest = Math.min(closest, g.range);
        gap = Math.min(gap, Math.hypot(g.monster.wx - tree.wx, g.monster.wy - tree.wy));
      }
    }
    expect(closest).toBeGreaterThan(data.balance.yardRadius);
    expect(gap).toBeGreaterThan(tree.radius + .5);
    expect(v.guests.every(g => g.range <= 40)).toBe(true);
  });

  it('모인 뒤 각자 놀다가 순차적으로 잠들고 조준한 쪽만 놀라 도망간다', () => {
    const v = new YardVisitors(data);
    advance(v, 80);
    const poses = new Set(v.guests.map(g => g.pose));
    for (const pose of ['wait', 'sit', 'sleep', 'chat', 'taunt', 'walk'] as const) expect(poses.has(pose)).toBe(true);
    const sleeping = () => v.guests.filter(g => g.pose === 'sleep');
    advance(v, 1, false, true);
    const early = sleeping().length;
    advance(v, 15, false, true);
    expect(sleeping().length).toBeGreaterThan(early);
    const sleepers = sleeping();
    advance(v, .2, true);
    expect(sleepers.some(g => g.pose === 'startle' && g.hop > 0)).toBe(true);
    expect(v.guests.some(g => g.pose === 'startle' && g.monster.wy < 11.5)).toBe(false);
    advance(v, .7, true);
    expect(v.guests.some(g => g.pose === 'flee')).toBe(true);
    expect(v.guests.some(g => g.pose === 'wait')).toBe(true);
  });

  it('짧게 쏜 뒤 연사해도 놀람을 반복하지 않고 발사 추적 중에도 계속 달아난다', () => {
    const v = new YardVisitors(data);
    advance(v, 80);
    v.onAttack(0, 11.5, 0);
    const startled = v.guests.filter(g => g.pose === 'startle');
    expect(startled.length).toBeGreaterThan(0);
    const before = startled.map(g => g.range);
    advance(v, .4);
    v.onAttack(0, 11.5, 0);
    v.stepEscapes(.75);
    startled.forEach((g, i) => {
      expect(g.pose).toBe('flee');
      expect(g.range - before[i]).toBeGreaterThan(4);
    });
    v.stepEscapes(.5);
    expect(startled.every(g => g.pose === 'wait' && g.speed === 0)).toBe(true);
  });

  it('자동 공격과 수동 공격이 겹쳐도 처치와 골드는 한 번만 발생한다', () => {
    const v = new YardVisitors(data);
    advance(v, 65);
    const p = newProgress(), stats = computeStats(p, data);
    const targets = (bearing: number) => corridorMonsters(1, 0, 11.5, bearing, data, p, v.targets());
    expect(targets(Math.PI).some(m => m.visitor)).toBe(false);
    const makeRun = (chargeRatio: number) => new RunSim(data, stats, targets(0), { ox: 0, oy: 11.5, bearing: 0, chargeRatio, pitch: 0 });
    const runs = [makeRun(.7), makeRun(1)];
    const killed: string[] = [];
    let reward = 0;
    for (let frame = 0; frame < 115; frame++) {
      for (const run of runs) {
        for (const e of run.step(1 / 60)) {
          if (e.type !== 'kill') continue;
          const m = run.monsters[e.monsterId];
          if (!m.visitor) continue;
          killed.push(m.key);
          reward += e.gold;
        }
      }
    }
    const dead = v.guests.filter(g => !g.monster.alive);
    expect(dead.length).toBeGreaterThanOrEqual(5);
    expect(killed.sort()).toEqual(dead.map(g => g.monster.key).sort());
    expect(reward).toBeCloseTo(dead.reduce((n, g) => n + g.monster.gold * stats.goldMult, 0));
    expect(runs[0].leadDistance()).toBeGreaterThan(80);
    expect(targets(0).some(m => killed.includes(m.key))).toBe(false);
    advance(v, 7);
    expect(dead.every(g => g.monster.alive && g.range > 50)).toBe(true);
    expect(runs[0].monsters.filter(m => killed.includes(m.key)).every(m => !m.alive)).toBe(true);
  });
});
