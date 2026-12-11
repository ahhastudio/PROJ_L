import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters, monstersNear, sectorAt } from '../../src/sim/field';
import { applyRunResult, newProgress } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';

const data = GAME_DATA;

describe('왕국(남쪽)', () => {
  it('들판에 몬스터가 한 마리도 없다(경계를 넘어온 무리도)', () => {
    let other = 0;
    for (const seed of [1, 2, 3]) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI, r = 300 + i * 350;
      for (const m of monstersNear(seed, Math.sin(a) * r, Math.cos(a) * r, 300, data)) {
        if (sectorAt(Math.atan2(m.wx, m.wy), data).id === 'south') throw new Error(`${m.key} ${m.wx} ${m.wy}`);
        other++;
      }
    }
    expect(other).toBeGreaterThan(100);
  });
  it('중간보스도 상자도 없고, 발사선에는 결계와 인간 성뿐이다', () => {
    expect(data.landmarks.filter((l) => sectorAt((l.bearingDeg * Math.PI) / 180, data).id === 'south')).toEqual([]);
    const types = new Set(corridorMonsters(1, 0, -5, Math.PI, data, newProgress()).filter((m) => sectorAt(Math.atan2(m.wx, m.wy), data).id === 'south').map((m) => m.type));
    expect([...types].sort()).toEqual(['barrier', 'gatekeeper', 'humanCastle']);
  });
  it('왕국 쪽으로 멀리 쏜 것은 최고 기록이 되지 않는다', () => {
    const p = newProgress(), stats = { ...computeStats(p, data), flightSpeed: 5000 };
    for (const [bearing, far] of [[Math.PI, false], [0, true]] as const) {
      const sim = new RunSim(data, stats, [], { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 });
      for (let i = 0; i < 400 && !sim.finished; i++) sim.step(1 / 60);
      expect(sim.result().distance).toBeGreaterThan(9000);
      const q = newProgress();
      expect(applyRunResult(q, sim.result(), data).newBest).toBe(far);
      expect(q.bestDistance > 0).toBe(far);
    }
  });
});
