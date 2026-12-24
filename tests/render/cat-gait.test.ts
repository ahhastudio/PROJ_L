import { describe, expect, it } from 'vitest';
import { CatGait, FEET, type Motion } from '../../src/render/cat-gait';

const go = (ahead: number, spin = 0, side = 0): Motion => ({ ahead, spin, side });
/** 걷게 하며 프레임마다 땅에서 본 발의 자리(wx, wz)를 살핀다 */
function stroll(plan: (t: number) => Motion, seconds: number, fps: number, look: (g: CatGait, t: number, feet: { wx: number; wz: number; y: number }[]) => void): CatGait {
  const g = new CatGait(), dt = 1 / fps;
  let x = 0, z = 0, yaw = 0;
  for (let t = 0; t < seconds; t += dt) {
    const m = plan(t), s = Math.sin(yaw), c = Math.cos(yaw);
    x += (c * m.side + s * m.ahead) * dt; z += (c * m.ahead - s * m.side) * dt; yaw += m.spin * dt;
    g.update(dt, m);
    const s2 = Math.sin(yaw), c2 = Math.cos(yaw);
    look(g, t, g.feet.map(f => ({ wx: x + c2 * f.x + s2 * f.z, wz: z + c2 * f.z - s2 * f.x, y: f.y })));
  }
  return g;
}

describe('뚱냥이 걸음', () => {
  it('디딘 발은 땅에서 미끄러지지 않고, 어느 발도 한 프레임에 튀지 않는다', () => {
    for (const [ahead, spin, fps] of [[2.4, 0, 60], [4.5, 0, 60], [8, 0, 60], [4.5, .8, 60], [-3, 0, 60], [4.5, 0, 30], [8, 0, 25]]) {
      let last: { wx: number; wz: number; y: number }[] | null = null;
      stroll(() => go(ahead, spin), 5, fps, (g, t, feet) => {
        if (last && t > 1.2) feet.forEach((f, i) => {
          const slip = Math.hypot(f.wx - last![i].wx, f.wz - last![i].wz);
          if (!f.y && !last![i].y && g.feet[i].load > .5) expect(slip, `${ahead}/${spin} 디딘 발`).toBeLessThan(.02 + .3 / fps * Math.abs(spin));
          expect(slip * fps, `${ahead}/${spin} 뜬 발`).toBeLessThan(6 * Math.abs(ahead) + 6);
        });
        last = feet;
      });
    }
  });

  it('뒷발, 같은 쪽 앞발, 반대쪽 뒷발, 반대쪽 앞발 순서로 디디고 언제나 두 발 이상이 땅에 있다', () => {
    const order: number[] = [];
    let was = [0, 0, 0, 0];
    stroll(() => go(3), 5, 120, (g, t, feet) => {
      if (t > 1.5) {
        feet.forEach((f, i) => { if (!f.y && was[i]) order.push(i); });
        expect(feet.filter(f => !f.y).length).toBeGreaterThanOrEqual(2);
      }
      was = feet.map(f => f.y);
    });
    expect(order.length).toBeGreaterThan(12);
    order.forEach((i, n) => { if (n) expect(i).toBe((order[n - 1] + 1) % 4); });
  });

  it('멈추면 남은 발을 모아 가만히 서고, 몸은 부드럽게 이어진다', () => {
    let hips = 0, belly = 0;
    const g = stroll(t => go(t > .5 && t < 3 ? 4.5 : 0), 5, 60, now => {
      expect(Math.abs(now.hips.x - hips)).toBeLessThan(.05);
      expect(Math.abs(now.belly.x - belly)).toBeLessThan(.08);
      hips = now.hips.x; belly = now.belly.x;
    });
    expect(g.moving).toBe(false);
    g.feet.forEach((f, i) => { expect(f.y).toBe(0); expect(Math.hypot(f.x - FEET[i].x, f.z - FEET[i].z)).toBeLessThan(.12); });
  });

  it('총총걸음에서는 대각선 두 발이 함께 뜬다', () => {
    let together = 0, all = 0;
    stroll(() => go(8), 5, 60, (_g, t, [hl, fl, hr, fr]) => {
      if (t < 2.5) return;
      if (hl.y || fr.y || hr.y || fl.y) all++;
      if (hl.y && fr.y && !hr.y && !fl.y || hr.y && fl.y && !hl.y && !fr.y) together++;
    });
    expect(together / all).toBeGreaterThan(.8);
  });
});
