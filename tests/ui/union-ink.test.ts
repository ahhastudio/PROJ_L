import { describe, expect, it } from 'vitest';
import { CutIn, LaunchBeat, TRIO_FINISH } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';
import { speechOrder, shoutTime } from '../../src/ui/union-ink';

describe('컷씬 모아보기의 만화 연출', () => {
  it('정면에서 본 2·3·4인 대형에 맞춰 말풍선을 붙인다', () => {
    expect(speechOrder(['sword', 'archer'])).toEqual(['archer', 'sword']);
    expect(speechOrder(['mage', 'sword', 'archer'])).toEqual(['archer', 'mage', 'sword']);
    expect(speechOrder(['sword', 'archer', 'mage', 'priest'])).toEqual(['priest', 'mage', 'sword', 'archer']);
  });

  it('얼굴 컷인 전부터 동료가 뛰어내린 시간으로 대사를 맞춘다', () => {
    const t = GAME_DATA.balance.spectacle;
    const cut = new CutIn(t.cutIn);
    cut.start(2.75, 4, t.union.igniteSeconds);
    cut.update(.62);
    expect(cut.sinceStart).toBeCloseTo(.62);
    expect(cut.progress).toBe(0);
    cut.skip();
    expect(cut.active).toBe(false);
  });

  it('두 사람의 장풍과 네 신수의 등장 순간에 글자가 가장 커진다', () => {
    const beat = new LaunchBeat();
    // 컷인 시간표에서 2인 손바닥 빛은 1.76초(.79)와 2.25초(1) 사이에 있다.
    const beam = 1.76 + (.854 - .79) / (1 - .79) * .49;
    expect(shoutTime(2, beam / 2.25, 2.25, beat, 0)).toBeCloseTo(0);
    expect(shoutTime(4, 1.88 / 2.75, 2.75, beat, 0)).toBeCloseTo(0);
    expect(shoutTime(4, 1.1 / 2.75, 2.75, beat, 0)).toBeLessThan(-.18);
  });

  it.each(Object.values(TRIO_FINISH))('3인은 얼굴 컷인 후 무기의 타격에 맞춘다 ($strike)', ({ strike }) => {
    const beat = new LaunchBeat();
    beat.start(.6, true);
    expect(shoutTime(3, .8, 2.6, beat, strike)).toBeLessThan(-.18);
    beat.update(strike, false);
    expect(shoutTime(3, 0, 2.6, beat, strike)).toBeCloseTo(0);
  });
});
