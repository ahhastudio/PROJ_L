import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { timeScale } from '../../src/sim/pacing';

const b = GAME_DATA.balance;
const ff = b.fastForward;

describe('timeScale: 기술은 멀리 갈수록 빨라진다', () => {
  it('처음에는 제 속도', () => {
    expect(timeScale(0, 60, 0, b)).toBe(1);
  });

  it('나아갈수록 빨라지기만 하고, 상한에서 멈춘다(느려지지 않는다)', () => {
    let last = 0;
    for (let d = 0; d <= b.roadLength; d += 10) {
      const k = timeScale(d, 60, 1, b);
      expect(k).toBeGreaterThanOrEqual(last);
      last = k;
    }
    expect(timeScale(200, 60, 1, b)).toBeGreaterThan(timeScale(100, 60, 1, b));
    expect(last).toBe(ff.maxScale);
  });

  it('세상의 끝까지 가도 지루하지 않다(처음 속도로 10초 안쪽)', () => {
    let d = 0, t = 0;
    while (d < b.roadLength && t < 60) { d += 60 * timeScale(d, 60, t, b) / 60; t += 1 / 60; }
    expect(t).toBeLessThan(10);
  });

  it('multiplies by slowBoost once real elapsed passes slowAfterSeconds', () => {
    const t = ff.slowAfterSeconds;
    expect(timeScale(0, 40, t, b)).toBe(1);
    expect(timeScale(0, 40, t + 0.01, b)).toBe(ff.slowBoost);
  });
});
