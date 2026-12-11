import { describe, expect, it } from 'vitest';
import { GAME_DATA as D } from '../../src/sim/data';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';
import type { ClassId, Monster } from '../../src/sim/types';

const FULL = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 };
const mk = (id: number, d: number, x: number): Monster => ({
  id, key: `t${id}`, type: 't', d, x, wx: x, wy: d, hp: 0.001, maxHp: 0.001, gold: 1, radius: 0.5, height: 2,
  demonic: false, blocksRoad: false, alive: true, burned: false,
});
const run = (main: ClassId, ms: Monster[], steer: number, members: ClassId[] = []) => {
  const p = { ...newProgress(), levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, main };
  const sim = new RunSim(D, { ...computeStats(p, D), flightSpeed: 60 }, ms, FULL, members);
  sim.steer = steer;
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  return sim;
};

describe('날아가는 기술을 좌우로 꺾는다', () => {
  it('꺾은 쪽으로 휘어 그 길의 몬스터를 맞히고 가던 길의 것은 비껴간다', () => {
    for (const main of ['sword', 'archer', 'mage', 'priest'] as ClassId[]) {
      const side = mk(0, 100, 30), front = mk(1, 100, 0);
      run(main, [side, front], 0.3);
      expect([main, side.alive, front.alive]).toEqual([main, false, true]);
      const left = mk(0, 100, -30);
      run(main, [left], -0.3);
      expect(left.alive, main).toBe(false);
    }
  });
  it('꺾지 않으면 똑바로 간다', () => {
    const m = mk(0, 100, 0);
    expect(run('sword', [m], 0).projectiles[0].x).toBe(0);
    expect(m.alive).toBe(false);
  });
  it('너무 멀리는 못 벗어난다', () => {
    const limit = D.balance.steer.limit;
    expect(run('sword', [], 5).projectiles[0].x).toBe(limit);
    expect(run('sword', [], -5).projectiles[0].x).toBe(-limit);
    expect(limit).toBeLessThan(D.balance.corridorHalf);
  });
  it('합동기도 꺾이고 터짐도 따라온다', () => {
    const side = mk(0, 100, 30);
    run('sword', [side], 0.3, ['sword', 'mage']);
    expect(side.alive).toBe(false);
  });
});
