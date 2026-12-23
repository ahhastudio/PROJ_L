import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { landmarkMonster } from '../../src/sim/field';
import { Population, PORTAL_INTERVAL, WORLD_TOTAL } from '../../src/sim/population';
import { applyRunResult, newProgress } from '../../src/sim/progress';
import { ownedRelics } from '../../src/sim/relics';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, Monster } from '../../src/sim/types';

const gates = data.landmarks.filter(l => l.kind === 'portal');
const chest = data.landmarks.find(l => l.kind === 'chest')!;
const shot = (chargeRatio: number, auto = false, members: ClassId[] = [], main: ClassId = 'sword') => {
  const p = newProgress(), stats = computeStats(p, data);
  stats.main = main;
  stats.flightSpeed = 1200;
  const targets: Monster[] = [chest, ...gates, ...data.landmarks.filter(l => l.kind === 'miniboss' || l.hidden)]
    .map(l => landmarkMonster(l, data));
  const ordinary = { ...targets[0], key: 'goblin', type: 'goblin' };
  targets.unshift(ordinary);
  targets.push(...data.wonders.map(w => ({ ...ordinary, key: 'wonder:' + w.id, type: w.type })),
    { ...ordinary, key: 'castle', type: 'humanCastle' });
  // 용은 한 번에 쓰러지지 않아 공격을 막으므로 맨 뒤에 세운다
  targets.forEach((m, i) => Object.assign(m, { id: i, hp: 1, maxHp: 1, d: m.type === 'humanCastle' ? 400 : m.type === 'dragon' ? 430 : 12 + i * .1, x: 0 }));
  const sim = new RunSim(data, stats, targets, { ox: 0, oy: 0, bearing: 0, pitch: 0, chargeRatio, auto, boost: 1e6 }, members);
  sim.stream(220, () => []);
  for (let i = 0; i < 30; i++) sim.step(1 / 60);
  applyRunResult(p, sim.result(), data);
  return { p, targets };
};

describe('유물과 포탈', () => {
  it.each([[.7,true], [1,true], [.999,false]] as const)('충전 %f, 자동 %s는 일반 몬스터만 맞힌다', (ratio, auto) => {
    for (const main of ['sword','mage'] as const) {
      const { p, targets } = shot(ratio, auto, [], main);
      expect(targets[0].alive).toBe(false);
      expect(targets.slice(1).every(m => m.hp === m.maxHp)).toBe(true);
      expect(ownedRelics(p, data)).toEqual([]);
      expect(p.landmarksDone).toEqual([]);
    }
  });

  it('수동 풀차지와 덜 모은 합동기 모두 유물과 포탈을 처리한다', () => {
    for (const { p } of [shot(1), shot(.3, false, ['sword','archer'])]) {
      expect(p.landmarksDone).toContain(chest.id);
      for (const gate of gates) expect(p.landmarksDone).toContain(gate.id);
      expect(ownedRelics(p, data).length).toBeGreaterThan(1);
      // 인간 성은 네 영웅이 함께 쏘아야 뚫린다
      expect([p.castleFallen, p.foePending]).toEqual([false, 'knights']);
    }
  });

  it('파괴한 포탈만 멈추고 먼저 나온 증원은 저장 후에도 남는다', () => {
    const done: string[] = [];
    const w = new Population(data, undefined, done);
    w.step(PORTAL_INTERVAL, false);
    const first = w.census([], []);
    expect(first.remaining).toBe(WORLD_TOTAL + 120);
    expect(first.portals).toHaveLength(3);
    const id = WORLD_TOTAL;
    const pos = w.position(id);
    const ids: number[] = [];
    w.cellMembers(Math.floor(pos.wx / 100), Math.floor(pos.wy / 100), n => ids.push(n));
    expect(ids).toContain(id);
    expect(w.kill(id + 1)).toBe(true);
    w.save([]);
    done.push('portal_north');
    w.step(PORTAL_INTERVAL * 2, false);
    const restored = new Population(data, w.save([]), done);
    expect(restored.remaining).toBe(WORLD_TOTAL + 120 + 160 - 1);
    expect(restored.alive(id + 1)).toBe(false);
    expect(restored.alive(id + 120)).toBe(false);
    expect(restored.position(id)).toEqual(w.position(id));
    expect(Math.hypot(restored.position(id).wx, restored.position(id).wy)).toBeLessThan(Math.hypot(pos.wx, pos.wy));
    const c = restored.census([], []);
    expect(c.bins.reduce((a,b) => a+b, 0)).toBe(c.remaining);
    expect(c.portals).toHaveLength(2);
    expect(c.sides[1]).toBe(first.sides[1] - 1);
    done.push('portal_west', 'portal_east');
    restored.step(600, false);
    expect(restored.remaining).toBe(c.remaining);
    expect(restored.census([], []).portals).toEqual([]);
  });
});
