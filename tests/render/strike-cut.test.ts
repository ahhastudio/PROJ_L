import { describe, expect, it } from 'vitest';
import { FOUR_STRIKE } from '../../src/spectacle';
import { fourFinisher } from '../../src/union-cinema';
import { Vector4 } from 'three';
import { strikeFocus, strikeRecoil, weaponTime } from '../../src/render/strike-cut';
import { STRIKE_AT } from '../../src/render/hero-pose';
import { clip } from '../../src/motion/clip';
import { releaseSeconds } from '../../src/motion/field';
import { swordMotion } from '../../src/motion/draw';

describe('4인 컷인 카메라', () => {
  const { grip, pull, hit, crack, gathered, burst } = FOUR_STRIKE;

  it('눈과 손의 최대 배율을 유지하고 타격 직후 금이 간다', () => {
    expect(grip - FOUR_STRIKE.gaze).toBeCloseTo(.125);
    expect(pull - FOUR_STRIKE.tight).toBeCloseTo(.12);
    expect(strikeFocus(grip - .12, false)).toMatchObject({ push: 1, eyes: true });
    expect(strikeFocus(pull - .09, false)).toMatchObject({ pan: 1, hand: 1 });
    expect(crack).toBeGreaterThan(hit);
    expect(crack - hit).toBeLessThan(1 / 60);
    expect(burst - hit).toBeCloseTo(.4);
  });

  it('눈매를 당긴 뒤에만 눈에 힘을 주고, 무기 컷으로 넘기면 바로 푼다', () => {
    expect(strikeFocus(FOUR_STRIKE.gaze - .01, false).focus).toBe(false);
    expect(strikeFocus(grip - .08, false)).toMatchObject({ focus: true, push: 1, eyes: true });
    expect(strikeFocus(grip, false)).toMatchObject({ focus: false, eyes: false, hand: 1 });
    expect(strikeFocus(grip - .08, true).focus).toBe(false);
  });

  it('눈에서 손까지 0.19초 동안 가속하고 손에서 멈춘다', () => {
    const pan = (dt: number) => strikeFocus(grip + dt, false).pan;
    expect(pan(-.09)).toBe(0);
    expect(pan(.005)).toBeCloseTo(.5);
    expect(pan(.10)).toBe(1);
    expect(pan(-.06)).toBeLessThan(.1);
    expect(pan(.07)).toBeGreaterThan(.9);
    expect(strikeFocus(0, true).pan).toBe(1);
    for (const hz of [30, 60, 120]) {
      let prev = 0;
      for (let n = 0; n < hz * pull; n++) {
        const current = strikeFocus(n / hz, false).pan;
        expect(current).toBeGreaterThanOrEqual(prev);
        expect(current - prev).toBeLessThan(8 / hz);
        prev = current;
      }
    }
  });

  it.each(['sword', 'archer'] as const)('%s 준비 동작을 되감지 않고 3인 마무리로 잇는다', cls => {
    const c = clip(cls, 'full');
    let prev = 0;
    for (let n = 0; n <= 75; n++) {
      const clock = grip + n / 120;
      const attack = fourFinisher(cls, clock).attack;
      const base = releaseSeconds(c, c.start, (attack ?? 0) - STRIKE_AT);
      const sampled = weaponTime(c, clock, base);
      if (!n) expect(sampled).not.toBe(base);
      expect(sampled).toBeGreaterThanOrEqual(prev);
      if (clock >= hit - .06) expect(sampled).toBe(base);
      prev = sampled;
    }
  });

  it('금이 갈 때와 파편이 튈 때 각각 반동을 주고, 이후와 연출 완화 모드에서는 멈춘다', () => {
    const recoil = (age: number, open = -1, calm = false) => strikeRecoil(new Vector4(), age, open, calm);
    expect(recoil(hit).length()).toBe(0);
    expect(recoil(crack).y).toBeLessThan(0);
    for (const age of [crack, burst]) {
      let last = Infinity;
      for (let n = 0; n <= 24; n++) {
        const v = recoil(age + n / 120, age === burst ? n / 120 : -1);
        expect(v.x).toBe(0);
        expect(v.z).toBe(0);
        expect(v.y).toBeLessThanOrEqual(0);
        expect(v.length()).toBeLessThanOrEqual(last);
        last = v.length();
      }
    }
    expect(recoil(burst).length()).toBe(0);
    expect(recoil(burst - .01).length()).toBe(0);
    expect(recoil(burst + .15, 0).length()).toBeGreaterThan(recoil(crack).length());
    expect(recoil(burst + .27, .12).length()).toBeLessThan(.02);
    expect(recoil(burst + .4, .25).length()).toBe(0);
    expect(recoil(burst, 0, true).length()).toBe(0);
    expect(recoil(crack, -1, true).length()).toBe(0);
  });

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

  it('손에서 구도를 유지한 뒤 빠지고 칼날이 지나가며 금이 간다', () => {
    expect(strikeFocus(grip - .01, false).push).toBe(1);
    for (let t = FOUR_STRIKE.tight; t < pull; t += 1 / 120)
      expect(strikeFocus(t, false)).toMatchObject({ pan: 1, hand: 1 });
    const c = clip('sword', 'full');
    const blade = (clock: number) => {
      const t = (fourFinisher('sword', clock).attack ?? 0) - STRIKE_AT;
      return swordMotion(c, weaponTime(c, clock, releaseSeconds(c, c.start, t)), null);
    };
    expect(blade(grip).held).toBe(1);
    expect(blade(pull).pose.wy[0]).toBeGreaterThan(.8);
    expect(blade(hit).pose.wy[2]).toBeCloseTo(1);
    expect(blade(crack).pose.wy[0]).toBeLessThan(0);
    expect(blade(gathered).pose.wy[0]).toBeLessThan(blade(crack).pose.wy[0]);
    expect(blade(burst).pose.wy[0]).toBeLessThan(0);
  });
});
