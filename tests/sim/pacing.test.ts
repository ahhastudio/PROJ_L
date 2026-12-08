import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { timeScale } from '../../src/sim/pacing';

const b = GAME_DATA.balance;
const ff = b.fastForward;

describe('timeScale', () => {
  it('is 1 with no best distance', () => {
    expect(timeScale(0, 0, 40, 0, b)).toBe(1);
  });

  it('is 1 inside the normal window behind the best', () => {
    const best = 2000;
    expect(timeScale(best - ff.normalWindow, best, 40, 1, b)).toBe(1);
    expect(timeScale(best + 300, best, 40, 1, b)).toBe(1);
  });

  it('fast-forwards behind the window so that stretch takes targetSeconds', () => {
    const best = 5000;
    const v = 50;
    const expected = Math.max(ff.minScale, (best - ff.normalWindow) / (v * ff.targetSeconds));
    expect(timeScale(0, best, v, 0, b)).toBeCloseTo(expected, 10);
    expect(timeScale(best - ff.normalWindow - 1, best, v, 0, b)).toBeCloseTo(expected, 10);
  });

  it('never drops below minScale behind the window', () => {
    expect(timeScale(0, ff.normalWindow + 10, 100, 0, b)).toBe(ff.minScale);
  });

  it('multiplies by slowBoost once real elapsed passes slowAfterSeconds', () => {
    const t = ff.slowAfterSeconds;
    expect(timeScale(500, 400, 40, t, b)).toBe(1);
    expect(timeScale(500, 400, 40, t + 0.01, b)).toBe(ff.slowBoost);
    const best = 5000;
    expect(timeScale(0, best, 50, t + 1, b)).toBeCloseTo(timeScale(0, best, 50, 0, b) * ff.slowBoost, 10);
  });
});
