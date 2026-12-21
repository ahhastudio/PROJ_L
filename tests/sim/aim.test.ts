import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { chargeMult, chargeRatio, resolveBearing, swayOffset } from '../../src/sim/aim';
import { normBearing } from '../../src/sim/field';

const b = GAME_DATA.balance;

describe('aim', () => {
  it('chargeRatio', () => {
    expect(chargeRatio(0, 1.5)).toBe(0);
    expect(chargeRatio(0.75, 1.5)).toBe(0.5);
    expect(chargeRatio(9, 1.5)).toBe(1);
    expect(chargeRatio(1, 0)).toBe(1);
  });
  it('chargeMult', () => {
    expect(chargeMult(0, b)).toBe(0.2);
    expect(chargeMult(0.1, b)).toBe(0.2);
    expect(chargeMult(0.4, b)).toBe(0.4);
    expect(chargeMult(0.99, b)).toBe(0.99);
    expect(chargeMult(1, b)).toBe(2);   // full charge bonus ×2
  });
  it('sway is bounded and zero at ratio 0', () => {
    expect(swayOffset(3.3, 0, 0.35) === 0).toBe(true);
    for (let i = 0; i < 200; i++) {
      const t = i * 0.173;
      expect(Math.abs(swayOffset(t, 1, 0.35))).toBeLessThanOrEqual(0.35);
      const a = resolveBearing(0.05, t, 1, 0.35, b);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(2 * Math.PI);
    }
  });
  it('resolveBearing turns the sway into a bearing offset scaled by swayAngleScale', () => {
    const t = 1.234;
    expect(resolveBearing(1, t, 0.5, 0.35, b)).toBeCloseTo(1 + swayOffset(t, 0.5, 0.35) * b.swayAngleScale, 12);
    expect(resolveBearing(-0.2, t, 0, 0.35, b)).toBe(normBearing(-0.2));
  });
  it('stays finite for zero or negative elapsed', () => {
    for (const t of [0, -1, -123.4]) {
      expect(Number.isFinite(swayOffset(t, 1, 0.35))).toBe(true);
      expect(Number.isFinite(resolveBearing(0.2, t, chargeRatio(t, 1.5), 0.35, b))).toBe(true);
      expect(Number.isFinite(chargeMult(chargeRatio(t, 1.5), b))).toBe(true);
    }
  });
});
