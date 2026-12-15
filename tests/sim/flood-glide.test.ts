import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { BODY, FLOOD_HZ, FloodHorde } from '../../src/sim/flood';
import { RaidSim } from '../../src/sim/raid';
import { FloodBodies } from '../../src/render/flood-bodies';

describe('drawn raiders move at their own speed', () => {
  it('moving raiders neither freeze-then-jump nor blink out, and drawn bodies barely touch', () => {
    const sim = new RaidSim(GAME_DATA, 0, 4, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 30000 });
    const horde = (sim as unknown as { horde: FloodHorde }).horde;
    const n = sim.monsters.length, glide = new FloodBodies(n);
    const xs = new Float32Array(n), ds = new Float32Array(n);
    const px = new Float32Array(n), pd = new Float32Array(n), gx = new Float32Array(n), gd = new Float32Array(n), was = new Float32Array(n);
    let moving = 0, still = 0, vanish = 0, big = 0, close = 0, pairs = 0;
    for (let i = 0; i < 14 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      sim.monsters.forEach((m, j) => { const l = sim.grid.local(m.wx, m.wy); xs[j] = l.x; ds[j] = l.d; });
      const alive = Uint8Array.from(sim.monsters, m => +(m.alive && !m.queued));
      glide.step(n, xs, ds, alive);
      if (i > 6 * FLOOD_HZ) {
        for (let j = 0; j < n; j++) {
          if (!alive[j]) continue;
          const real = Math.hypot(xs[j] - px[j], ds[j] - pd[j]);
          if (real < .05 || real > 3 || was[j] < 1) continue;
          moving++;
          if (glide.vis[j] < was[j]) { vanish++; continue; }
          const drawn = Math.hypot(glide.x[j] - gx[j], glide.d[j] - gd[j]);
          if (drawn < .01) still++;
          if (drawn > Math.max(2 * real, .6)) big++;
        }
        if (i % 20 === 0) {
          // 그린 몸끼리 몸 지름 70%보다 가까운 짝은 드물다
          const cell = new Map<number, number[]>();
          for (let j = 0; j < n; j++) if (alive[j] && glide.vis[j] > 0) {
            const k = Math.floor(glide.x[j] / BODY) * 4096 + Math.floor(glide.d[j] / BODY);
            (cell.get(k) ?? cell.set(k, []).get(k)!).push(j);
          }
          for (const [k, list] of cell) for (const a of list) for (const o of [0, 1, 4095, 4096, 4097]) for (const b of cell.get(k + o) ?? []) {
            if (o === 0 && b <= a) continue;
            pairs++;
            if (Math.hypot(glide.x[a] - glide.x[b], glide.d[a] - glide.d[b]) < BODY * .7) close++;
          }
        }
      }
      for (let j = 0; j < n; j++) { px[j] = xs[j]; pd[j] = ds[j]; gx[j] = glide.x[j]; gd[j] = glide.d[j]; was[j] = glide.vis[j]; }
    }
    expect(moving).toBeGreaterThan(100000);
    expect(vanish / moving).toBeLessThan(.01);
    expect(still / moving).toBeLessThan(.1);
    expect(big / moving).toBeLessThan(.01);
    expect(close / pairs).toBeLessThan(.02);
  }, 120000);
});
