import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { CELL, FLOOD_CAP, FLOOD_HZ, FloodHorde } from '../../src/sim/flood';
import { RaidSim } from '../../src/sim/raid';
import { FloodBodies } from '../../src/render/flood-bodies';

function setup(count: number) {
  const sim = new RaidSim(GAME_DATA, 0, 4, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count });
  return { sim, horde: (sim as unknown as { horde: FloodHorde }).horde };
}

describe('the horde queues instead of piling up', () => {
  it('no ground cell ever holds more raiders than bodies fit', () => {
    const { sim, horde } = setup(30000);
    const g = sim.grid;
    for (let i = 0; i < 10 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      const per = new Map<number, number>();
      for (const m of sim.monsters) {
        if (!m.alive || m.queued) continue;
        const l = g.local(m.wx, m.wy), k = g.index(l.x, l.d);
        if (k >= 0) per.set(k, (per.get(k) ?? 0) + 1);
      }
      expect(Math.max(...per.values())).toBeLessThanOrEqual(FLOOD_CAP);
    }
  }, 120000);

  it('raiders that do not fit wait off the map and walk in as room opens', () => {
    const { sim, horde } = setup(100000);
    const g = sim.grid;
    const queued = () => sim.monsters.filter(m => m.alive && m.queued).length;
    const start = queued();
    expect(start).toBeGreaterThan(30000);
    for (const m of sim.monsters) if (m.queued) { const l = g.local(m.wx, m.wy); expect(g.index(l.x, l.d)).toBe(-1); }
    const near: unknown[] = [];
    // 대기 중인 마리는 맵 위의 공격에 걸리지 않는다
    for (const m of sim.monsters.filter(m => m.queued).slice(0, 50)) expect(horde.nearby(m.wx, m.wy, 3 * CELL, near as never).filter(o => (o as { queued?: boolean }).queued).length).toBe(0);
    for (let i = 0; i < 30 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      // 후방 전체에서 입장한다. 여유 공간이 있는데도 한쪽에서 대기하지 않는다.
      if (i + 1 === FLOOD_HZ) expect(sim.monsters.length - queued()).toBeGreaterThan(40000);
    }
    expect(queued()).toBeLessThan(start - 1000);
  }, 180000);

  it('a second horde over the same raiders keeps letting the queue in', () => {
    const { sim } = setup(60000);
    const again = new FloodHorde(sim.monsters, sim.grid);
    const queued = () => sim.monsters.filter(m => m.alive && m.queued).length;
    const start = queued();
    expect(start).toBeGreaterThan(10000);
    for (let i = 0; i < 10 * FLOOD_HZ; i++) again.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
    expect(queued()).toBeLessThan(start - 300);
  }, 180000);

  it('every raider on the ground is drawn (none hidden for lack of room)', () => {
    const { sim, horde } = setup(30000);
    const n = sim.monsters.length, bodies = new FloodBodies(n), xs = new Float32Array(n), ds = new Float32Array(n);
    let onGround = 0, drawn = 0;
    for (let i = 0; i < 12 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      sim.monsters.forEach((m, j) => { const l = sim.grid.local(m.wx, m.wy); xs[j] = l.x; ds[j] = l.d; });
      bodies.step(n, xs, ds, Uint8Array.from(sim.monsters, m => +(m.alive && !m.queued)));
      if (i > 6 * FLOOD_HZ) for (let j = 0; j < n; j++) if (sim.monsters[j].alive && !sim.monsters[j].queued) { onGround++; if (bodies.vis[j] > 0) drawn++; }
    }
    expect(drawn / onGround).toBeGreaterThan(.97);
  }, 120000);
});
