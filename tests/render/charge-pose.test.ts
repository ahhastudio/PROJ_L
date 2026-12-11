import { describe, expect, it } from 'vitest';
import { chargeClipWeight, followCharge, poseAmount, trembleAmp } from '../../src/render/charge-pose';

describe('GLB charge pose (weights and bone targets by charge ratio)', () => {
  it('clip weight and pose amount: 0 at rest, 1 at full, rising monotonically', () => {
    expect(chargeClipWeight(0)).toBe(0);
    expect(chargeClipWeight(1)).toBe(1);
    expect(poseAmount(0)).toBe(0);
    expect(poseAmount(1)).toBe(1);
    let pw = -1, pp = -1;
    for (let k = 0; k <= 20; k++) {
      const r = k / 20;
      expect(chargeClipWeight(r)).toBeGreaterThanOrEqual(pw);
      expect(poseAmount(r)).toBeGreaterThanOrEqual(pp);
      pw = chargeClipWeight(r); pp = poseAmount(r);
    }
    expect(chargeClipWeight(Number.NaN)).toBe(0);
    expect(chargeClipWeight(3)).toBe(1);
  });

  it('tremble only at high charge, strongest at full', () => {
    expect(trembleAmp(0.3)).toBe(0);
    expect(trembleAmp(0.5)).toBe(0);
    expect(trembleAmp(0.8)).toBeGreaterThan(0);
    expect(trembleAmp(1)).toBeGreaterThan(trembleAmp(0.8));
  });

  it('pose follows the charge: rises quickly, releases more slowly so the attack starts from the pose without a pop', () => {
    let up = 0, t = 0;
    while (up < 0.95) { up = followCharge(up, 1, 1 / 60); t += 1 / 60; }
    expect(t).toBeLessThan(0.3);
    let down = 1, frames = 0;
    // 쏜 순간(0으로) 첫 프레임에 거의 그대로 — 공격 클립이 차지 자세에서 섞여 들어온다
    down = followCharge(down, 0, 1 / 60); frames++;
    expect(down).toBeGreaterThan(0.85);
    while (down > 0) { down = followCharge(down, 0, 1 / 60); frames++; }
    expect(frames / 60).toBeGreaterThan(0.3);
    expect(frames / 60).toBeLessThan(1.5);
    expect(followCharge(0.4, 0.4, Number.NaN)).toBe(0.4);
  });
});
