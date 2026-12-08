import { describe, expect, it } from 'vitest';
import { CHARGE_TURNS, boneAngles, chargeClipWeight, followCharge, poseAmount, trembleAmp } from '../../src/render/charge-pose';
import { CLASS_ORDER } from '../../src/sim/types';

const at = (cls: (typeof CLASS_ORDER)[number], r: number, bone: string, time = 0) => {
  const i = CHARGE_TURNS[cls].findIndex((t) => t.bone === bone);
  expect(i).toBeGreaterThanOrEqual(0);
  return boneAngles(cls, r, time, [])[i];
};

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

  it('every class has turns, and all of them are zero at rest and grow with charge (no tremble below half charge)', () => {
    for (const cls of CLASS_ORDER) {
      expect(CHARGE_TURNS[cls].length).toBeGreaterThan(0);
      const zero = boneAngles(cls, 0, 1.23, []);
      expect(zero.every((a) => a === 0)).toBe(true);
      const half = boneAngles(cls, 0.5, 1.23, []), full = boneAngles(cls, 1, 0, []);
      for (let i = 0; i < full.length; i++) {
        expect(Math.abs(half[i])).toBeLessThan(Math.abs(full[i]) + 1e-9);
        expect(Math.abs(half[i])).toBeGreaterThan(0);
      }
    }
  });

  it('class silhouettes: sword raises overhead, archer extends bow arm and draws back, mage lifts staff and leans in, priest raises relic high', () => {
    // 검사: 오른팔이 크게(90° 넘게) 들리고 허리는 젖힌다
    expect(at('sword', 1, 'upperarm_r')).toBeLessThan(-Math.PI / 2);
    expect(at('sword', 1, 'spine_03')).toBeLessThan(0);
    // 궁수: 왼어깨를 과녁으로(허리 y 음), 활 팔을 앞으로, 시위 손은 뒤로 끌고 팔꿈치를 접는다
    expect(at('archer', 1, 'spine_03')).toBeLessThan(0);
    expect(at('archer', 1, 'upperarm_l')).toBeLessThan(0);
    expect(at('archer', 1, 'upperarm_r')).toBeLessThan(-0.5);
    expect(at('archer', 1, 'lowerarm_r')).toBeGreaterThan(1);
    // 시위는 차지만큼 점점 더(반 차지 < 만충)
    expect(Math.abs(at('archer', 0.5, 'lowerarm_r', 0))).toBeLessThan(Math.abs(at('archer', 1, 'lowerarm_r', 0)));
    // 마법사: 지팡이 팔을 들고 몸을 앞으로
    expect(at('mage', 1, 'upperarm_r')).toBeLessThan(-0.5);
    expect(at('mage', 1, 'spine_03')).toBeGreaterThan(0);
    // 성직자: 성물 팔을 머리 위로(검사보다 더 높이)
    expect(at('priest', 1, 'upperarm_l')).toBeLessThan(-2);
  });

  it('tremble only at high charge, strongest at full', () => {
    expect(trembleAmp(0.3)).toBe(0);
    expect(trembleAmp(0.5)).toBe(0);
    expect(trembleAmp(0.8)).toBeGreaterThan(0);
    expect(trembleAmp(1)).toBeGreaterThan(trembleAmp(0.8));
    // 만충의 떨림은 시간에 따라 각을 흔든다
    const a = boneAngles('sword', 1, 0.1, []), b = boneAngles('sword', 1, 0.37, []);
    expect(a.some((v, i) => Math.abs(v - b[i]) > 1e-4)).toBe(true);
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
