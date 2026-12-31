import { describe, expect, it } from 'vitest';
import { ChaseTiming, chaseSpeed } from '../../src/chase-preview';
import { FOUR_STRIKE } from '../../src/spectacle';

describe('4인 합동기 나선 추적 시안', () => {
  it('프레임이 발사 시점을 지나쳐도 응축한 모습에서 멈췄다가 한 번만 풀린다', () => {
    const clock = new ChaseTiming();
    const start = FOUR_STRIKE.burst - .1;
    const held = start + clock.advance(.16, start, -1);
    expect(held).toBeGreaterThan(FOUR_STRIKE.gathered);
    expect(held).toBeLessThan(FOUR_STRIKE.burst);
    expect(clock.quiet).toBe(true);
    expect(clock.advance(.02, held, -1)).toBe(0);
    expect(clock.advance(.04, held, -1)).toBeCloseTo(.02);
    expect(clock.quiet).toBe(false);
    expect(clock.advance(.06, held + .02, -1)).toBe(.06);
  });

  it('컷인을 건너뛰어도 명중 시 한 번 멈추고, 폭발음은 유지한다', () => {
    const clock = new ChaseTiming();
    expect(clock.advance(.1, -1, -1)).toBe(.1);
    expect(clock.advance(.04, -1, .02)).toBe(0);
    expect(clock.quiet).toBe(false);
    expect(clock.advance(.04, -1, .02)).toBeCloseTo(.015);
    expect(clock.advance(.04, -1, .035)).toBe(.04);
  });

  it('추적 시작 후 가속하고 원경에서는 배속을 낮춘다', () => {
    expect(chaseSpeed(0)).toBe(1);
    expect(chaseSpeed(.4)).toBeGreaterThan(1);
    expect(chaseSpeed(.85)).toBeGreaterThan(chaseSpeed(.4));
    expect(chaseSpeed(3)).toBeLessThan(chaseSpeed(.85));
    expect(chaseSpeed(3)).toBeGreaterThan(1);
  });
});
