import { describe, expect, it } from 'vitest';
import { NAP_SECONDS, Nap, napCamera } from '../../src/nap';

const still = { charging: false, firePressed: false, moveX: 0, moveY: 0, slots: [] as number[], openTree: false };

describe('판이 끝나고 낮잠', () => {
  it('시간이 다 되면 깬다', () => {
    const n = new Nap();
    expect(n.on).toBe(false);
    n.start();
    for (let t = 0; t < NAP_SECONDS - 0.2; t += 0.1) expect(n.update(0.1, still)).toBe(true);
    for (let t = 0; t < 0.5; t += 0.1) n.update(0.1, still);
    expect(n.on).toBe(false);
  });
  it('쏘거나 걷거나 동료를 부르면 바로 깬다', () => {
    for (const s of [{ charging: true }, { firePressed: true }, { moveX: 1 }, { moveY: -1 }, { slots: [1] }, { openTree: true }]) {
      const n = new Nap();
      n.start();
      expect(n.update(0.05, { ...still, ...s })).toBe(false);
      expect(n.on).toBe(false);
    }
  });
  it('번갈아 다른 쪽에서 보고, 카메라는 늘 앞(얼굴 쪽)에 있다', () => {
    const n = new Nap(), sides = new Set<number>();
    for (let i = 0; i < 4; i++) {
      n.start();
      for (const t of [0, 1, NAP_SECONDS]) expect(napCamera(n.take, t).ahead).toBeGreaterThan(1);
      sides.add(Math.sign(napCamera(n.take, 0).right));
      n.stop();
    }
    expect(sides.size).toBe(2);
  });
});
