import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { BODY, FLOOD_HZ, FloodHorde } from '../../src/sim/flood';
import { RaidSim } from '../../src/sim/raid';
import { FloodSeats, REACH } from '../../src/render/flood-seats';

describe('flood bodies are drawn without overlap', () => {
  it('after the horde pours into the maze, drawn bodies keep a body apart and fill the ground the crowd covers', () => {
    const sim = new RaidSim(GAME_DATA, 0, 4, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 30000 });
    const horde = (sim as unknown as { horde: FloodHorde }).horde;
    const seats = new FloodSeats(sim.monsters.length);
    const n = sim.monsters.length, xs = new Float32Array(n), ds = new Float32Array(n);
    let seat: Int32Array = new Int32Array(0);
    for (let i = 0; i < 12 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      sim.monsters.forEach((m, j) => { const l = sim.grid.local(m.wx, m.wy); xs[j] = l.x; ds[j] = l.d; });
      seat = seats.assign(n, xs, ds, Uint8Array.from(sim.monsters, m => +m.alive));
    }
    const drawn = [...seat].filter(s => s >= 0);
    expect(new Set(drawn).size).toBe(drawn.length);
    // 무리가 있는 곳은 빈틈없이 그려진다: 빽빽한 2 m 칸(10마리 이상)마다 그린 몸이 셋 이상
    const per = new Map<number, [number, number]>();
    seat.forEach((_, j) => {
      if (!sim.monsters[j].alive) return;
      const k = Math.floor(xs[j] / 2) * 1000 + Math.floor(ds[j] / 2), v = per.get(k) ?? [0, 0];
      v[0]++;
      per.set(k, v);
    });
    for (const s of drawn) { const c = FloodSeats.center(s), k = Math.floor(c.x / 2) * 1000 + Math.floor(c.d / 2); const v = per.get(k); if (v) v[1]++; }
    const dense = [...per.values()].filter(v => v[0] >= 10);
    expect(dense.length).toBeGreaterThan(100);
    expect(dense.filter(v => v[1] >= 3).length / dense.length).toBeGreaterThan(.95);
    // 자리 가운데끼리의 최소 거리 = 몸 지름
    const p = drawn.slice(0, 2000).map(FloodSeats.center);
    let min = Infinity;
    for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) min = Math.min(min, Math.hypot(p[a].x - p[b].x, p[a].d - p[b].d));
    expect(min).toBeGreaterThan(BODY * .99);
    // 앉은 자리는 실제 위치에서 두 몸 안
    seat.forEach((s, j) => { if (s >= 0) { const c = FloodSeats.center(s); expect(Math.hypot(c.x - xs[j], c.d - ds[j])).toBeLessThan((REACH + .6) * BODY); } });
  }, 60000);
});
