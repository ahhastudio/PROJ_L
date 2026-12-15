import { describe, expect, it } from 'vitest';
import { TickTween } from '../../src/render/tick-tween';

describe('TickTween', () => {
  it('follows the stepper fraction between ticks and starts the first tick in place', () => {
    const t = new TickTween(20);
    expect(t.frame(1 / 60, true, 0)).toBe(1);
    expect(t.frame(1 / 60, false, .3)).toBe(1);
    // 새 박자가 오면서 몫이 되감긴다
    expect(t.frame(1 / 60, true, .05)).toBeCloseTo(.05, 6);
    expect(t.frame(1 / 60, false, .4)).toBeCloseTo(.4, 6);
    expect(t.frame(1 / 60, false, .9)).toBeCloseTo(.9, 6);
    expect(t.frame(1 / 60, true, .2)).toBeCloseTo(.2, 6);
  });
  it('holds the last tick once the fraction rewinds without a new tick (the raid stopped)', () => {
    const t = new TickTween(20);
    t.frame(1 / 60, true, 0);
    t.frame(1 / 60, true, .1);
    t.frame(1 / 60, false, .8);
    expect(t.frame(1 / 60, false, .1)).toBe(1);
    expect(t.frame(1 / 60, false, .5)).toBe(1);
    expect(t.frame(1 / 60, true, .1)).toBeCloseTo(.1, 6);
  });
  it('without a fraction it counts up from 0 at each tick', () => {
    const t = new TickTween(20);
    t.frame(1 / 60, true);
    expect(t.frame(.025, true)).toBeCloseTo(.5, 6);
    expect(t.frame(.1, false)).toBe(1);
  });
});
