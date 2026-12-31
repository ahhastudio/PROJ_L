import { describe, expect, it } from 'vitest';
import { FOUR_STRIKE } from '../../src/spectacle';
import { fourFinisher } from '../../src/union-cinema';
import { strikeFocus } from '../../src/render/strike-cut';
import { STRIKE_AT } from '../../src/render/hero-pose';
import { clip } from '../../src/motion/clip';
import { releaseSeconds } from '../../src/motion/field';
import { swordMotion } from '../../src/motion/draw';

describe('4인 컷인 카메라', () => {
  const { grip, pull, hit, crack, gathered, burst } = FOUR_STRIKE;

  it.each([30, 60, 120])('%i fps에서도 눈매, 손, 공격 순으로 한 번만 전환한다', hz => {
    let eyes = 0, close = 0, moving = 0, wide = 0, lastHand = 1;
    for (let n = 0; n / hz <= burst; n++) {
      const time = n / hz;
      const focus = strikeFocus(time, false);
      if (focus.eyes) {
        expect(close + moving + wide).toBe(0);
        expect(focus.hand).toBe(0);
        eyes++;
      } else {
        expect(focus.hand).toBeLessThanOrEqual(lastHand);
        lastHand = focus.hand;
        if (focus.hand === 1) close++;
        else if (focus.hand > 0) moving++;
        else if (time < hit) wide++;
      }
      if (time >= hit) expect(focus.hand).toBe(0);
      expect(strikeFocus(time, true)).toMatchObject({ eyes: false, hand: 0 });
    }
    expect(eyes).toBeGreaterThanOrEqual(hz * .3);
    expect(close).toBeGreaterThanOrEqual(hz * .12);
    expect(moving).toBeGreaterThanOrEqual(hz * .08);
    expect(wide).toBeGreaterThan(0);
  });

  it('손에 더 바짝 붙은 뒤 빠지고 칼날이 지나가며 금이 간다', () => {
    expect(strikeFocus(grip - .01, false).push).toBe(1);
    expect(strikeFocus(grip, false).tighten).toBe(0);
    expect(strikeFocus(pull, false).tighten).toBe(1);
    const c = clip('sword', 'full');
    const blade = (clock: number) => {
      const t = (fourFinisher('sword', clock).attack ?? 0) - STRIKE_AT;
      return swordMotion(c, releaseSeconds(c, c.start, t), null);
    };
    expect(blade(grip).held).toBe(1);
    expect(blade(pull).pose.wy[0]).toBeGreaterThan(.8);
    expect(blade(hit).pose.wy[2]).toBeCloseTo(1);
    expect(blade(crack).pose.wy[0]).toBeLessThan(0);
    expect(blade(gathered).pose.wy[0]).toBeLessThan(blade(crack).pose.wy[0]);
    expect(blade(burst).pose.wy[0]).toBeLessThan(0);
  });
});
