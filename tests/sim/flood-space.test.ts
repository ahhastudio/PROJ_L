import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { BODY, FLOOD_HZ, FloodHorde } from '../../src/sim/flood';
import { RaidSim } from '../../src/sim/raid';
import { FloodBodies } from '../../src/render/flood-bodies';

describe('flood bodies are drawn without overlap', () => {
  it('after the horde pours into the maze, drawn bodies keep about a body apart and stay near their raiders', () => {
    const sim = new RaidSim(GAME_DATA, 0, 4, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 30000 });
    const horde = (sim as unknown as { horde: FloodHorde }).horde;
    const n = sim.monsters.length, bodies = new FloodBodies(n), xs = new Float32Array(n), ds = new Float32Array(n);
    for (let i = 0; i < 12 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      sim.monsters.forEach((m, j) => { const l = sim.grid.local(m.wx, m.wy); xs[j] = l.x; ds[j] = l.d; });
      bodies.step(n, xs, ds, Uint8Array.from(sim.monsters, m => +(m.alive && !m.queued)));
    }
    const shown = sim.monsters.map((m, j) => j).filter(j => sim.monsters[j].alive && !sim.monsters[j].queued && bodies.vis[j] >= 1);
    // 그린 몸끼리: 몸 지름 80%보다 가까운 짝은 드물고, 절반보다 가까운 짝은 없다
    const p = shown.slice(0, 3000);
    let pairs = 0, close = 0, min = Infinity;
    for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) {
      const r = Math.hypot(bodies.x[p[a]] - bodies.x[p[b]], bodies.d[p[a]] - bodies.d[p[b]]);
      if (r < 2 * BODY) { pairs++; if (r < .8 * BODY) close++; }
      min = Math.min(min, r);
    }
    expect(close / pairs).toBeLessThan(.03);
    expect(min).toBeGreaterThan(BODY * .5);
    // 그린 자리는 실제 위치에서 멀지 않다
    // (걸음을 부드럽게 따라가므로 조금 뒤처질 수 있다)
    const gaps = shown.map(j => Math.hypot(bodies.x[j] - xs[j], bodies.d[j] - ds[j])).sort((a, b) => a - b);
    expect(gaps[gaps.length - 1]).toBeLessThan(7 * BODY);
    expect(gaps[Math.floor(gaps.length * .99)]).toBeLessThan(3.5 * BODY);
  }, 60000);
});
