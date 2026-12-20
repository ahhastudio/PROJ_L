import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { BODY, FLOOD_HZ, FloodHorde } from '../../src/sim/flood';
import { RaidSim } from '../../src/sim/raid';
import { FloodBodies } from '../../src/render/flood-bodies';

describe('drawn raiders move at their own speed', () => {
  it('배치 때의 무리는 첫 화면부터 보이고 새로 입장한 마리만 서서히 나타난다', () => {
    const b = new FloodBodies(2);
    const xs = Float32Array.of(0, 5), ds = Float32Array.of(130, 140);
    b.step(2, xs, ds, Uint8Array.of(1, 0));
    expect(Array.from(b.vis)).toEqual([1, 0]);
    b.step(2, xs, ds, Uint8Array.of(1, 1));
    expect(b.vis[0]).toBe(1);
    expect(b.vis[1]).toBeGreaterThan(0);
    expect(b.vis[1]).toBeLessThan(1);
  });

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

  it('drawn raiders walk smoothly: no sudden stops, no back-and-forth shaking, no speed jolts', () => {
  const sim = new RaidSim(GAME_DATA, 0, 4, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 25000 });
  const horde = (sim as unknown as { horde: FloodHorde }).horde;
  const n = sim.monsters.length, b = new FloodBodies(n, (x, d) => { const i = sim.grid.index(x, d); return i >= 0 && sim.grid.hp[i] > 0; });
  const xs = new Float32Array(n), ds = new Float32Array(n), alive = new Uint8Array(n);
  const P = [new Float32Array(n), new Float32Array(n)], Q = [new Float32Array(n), new Float32Array(n)];
  const rv = [new Float32Array(n), new Float32Array(n)], dv = [new Float32Array(n), new Float32Array(n)];
  const st = { simMoves: 0, simStopGo: 0, simReverse: 0, drawMoves: 0, drawStopGo: 0, drawReverse: 0, drawSpeedJump: 0 };
  let prevSimX = new Float32Array(n), prevSimD = new Float32Array(n), prevDX = new Float32Array(n), prevDD = new Float32Array(n);
  let sdx = new Float32Array(n), sdd = new Float32Array(n), ddx = new Float32Array(n), ddd = new Float32Array(n);
  for (let i = 0; i < 30 * FLOOD_HZ; i++) {
    horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
    for (let j = 0; j < n; j++) { const m = sim.monsters[j], l = sim.grid.local(m.wx, m.wy); xs[j] = l.x; ds[j] = l.d; alive[j] = m.alive && !m.queued ? 1 : 0; }
    b.step(n, xs, ds, alive);
    for (let j = 0; j < n; j++) {
      const ax = xs[j] - prevSimX[j], ad = ds[j] - prevSimD[j], bx = b.x[j] - prevDX[j], bd = b.d[j] - prevDD[j];
      if (i > 8 * FLOOD_HZ && alive[j] && ds[j] > 20) {
        const s0 = Math.hypot(sdx[j], sdd[j]), s1 = Math.hypot(ax, ad);
        if (s0 > .15) { st.simMoves++; if (s1 < .03) st.simStopGo++; if (ax * sdx[j] + ad * sdd[j] < 0) st.simReverse++; }
        const t0 = Math.hypot(ddx[j], ddd[j]), t1 = Math.hypot(bx, bd);
        if (t0 > .15) { st.drawMoves++; if (t1 < .03) st.drawStopGo++; if (bx * ddx[j] + bd * ddd[j] < 0) st.drawReverse++; if (t1 > 2 * t0 || t1 < .5 * t0) st.drawSpeedJump++; }
      }
      sdx[j] = ax; sdd[j] = ad; ddx[j] = bx; ddd[j] = bd;
      prevSimX[j] = xs[j]; prevSimD[j] = ds[j]; prevDX[j] = b.x[j]; prevDD[j] = b.d[j];
    }
  }
    // 움직이던 몸이 다음 박자에 멈추거나, 뒤로 떨거나, 빠르기가 두 배로 바뀌는 일은 드물다
    expect(st.drawMoves).toBeGreaterThan(100000);
    expect(st.drawStopGo / st.drawMoves).toBeLessThan(.01);
    expect(st.drawReverse / st.drawMoves).toBeLessThan(.01);
    expect(st.drawSpeedJump / st.drawMoves).toBeLessThan(.04);
  }, 300000);

  it('raiders that wait in place stand still instead of running on the spot', () => {
    const sim = new RaidSim(GAME_DATA, 0, 4, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 25000 });
    const horde = (sim as unknown as { horde: FloodHorde }).horde;
    const n = sim.monsters.length, b = new FloodBodies(n), xs = new Float32Array(n), ds = new Float32Array(n);
    const still = new Uint16Array(n), lx = new Float32Array(n), ld = new Float32Array(n);
    let waiting = 0, calm = 0, walking = 0, striding = 0;
    for (let i = 0; i < 20 * FLOOD_HZ; i++) {
      horde.step(1 / FLOOD_HZ, i / FLOOD_HZ, () => 8);
      sim.monsters.forEach((m, j) => { const l = sim.grid.local(m.wx, m.wy); xs[j] = l.x; ds[j] = l.d; });
      b.step(n, xs, ds, Uint8Array.from(sim.monsters, m => +(m.alive && !m.queued)));
      for (let j = 0; j < n; j++) {
        const moved = Math.hypot(xs[j] - lx[j], ds[j] - ld[j]);
        still[j] = moved < .01 ? still[j] + 1 : 0;
        lx[j] = xs[j]; ld[j] = ds[j];
        if (i < 8 * FLOOD_HZ || !sim.monsters[j].alive || sim.monsters[j].queued) continue;
        if (still[j] >= 20) { waiting++; if (b.pace[j] < .25) calm++; }
        if (moved > .3) { walking++; if (b.pace[j] > .6) striding++; }
      }
    }
    expect(waiting).toBeGreaterThan(1000);
    expect(calm / waiting).toBeGreaterThan(.9);
    expect(striding / walking).toBeGreaterThan(.9);
  }, 300000);
});
