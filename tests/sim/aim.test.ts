import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { chargeMult, chargeRatio, laneXAt, resolveAim, swayOffset } from '../../src/sim/aim';

const b = GAME_DATA.balance;

describe('aim', () => {
  it('chargeRatio', () => {
    expect(chargeRatio(0, 1.5)).toBe(0);
    expect(chargeRatio(0.75, 1.5)).toBe(0.5);
    expect(chargeRatio(9, 1.5)).toBe(1);
    expect(chargeRatio(1, 0)).toBe(1);
  });
  it('chargeMult', () => {
    expect(chargeMult(0, b)).toBe(0.25);
    expect(chargeMult(1, b)).toBe(1);
  });
  it('sway is bounded and zero at ratio 0', () => {
    expect(swayOffset(3.3, 0, 0.35) === 0).toBe(true);
    for (let i = 0; i < 200; i++) {
      const t = i * 0.173;
      expect(Math.abs(swayOffset(t, 1, 0.35))).toBeLessThanOrEqual(0.35);
      const a = resolveAim(0.9, t, 1, 0.35);
      expect(a).toBeGreaterThanOrEqual(-1);
      expect(a).toBeLessThanOrEqual(1);
    }
  });
  it('laneXAt converges', () => {
    expect(laneXAt(20, 6, b)).toBe(3);
    expect(laneXAt(400, 6, b)).toBe(6);
  });
  it('stays finite for zero or negative elapsed', () => {
    for (const t of [0, -1, -123.4]) {
      expect(Number.isFinite(swayOffset(t, 1, 0.35))).toBe(true);
      expect(Number.isFinite(resolveAim(0.2, t, chargeRatio(t, 1.5), 0.35))).toBe(true);
      expect(Number.isFinite(chargeMult(chargeRatio(t, 1.5), b))).toBe(true);
    }
  });
});
