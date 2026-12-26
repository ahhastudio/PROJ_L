import { describe, expect, it } from 'vitest';
import { CutIn, LaunchBeat, TRIO_FINISH } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';
import { ImpactClock, speechOrder, shoutTime } from '../../src/ui/union-ink';
import { SOLO_STRIKE } from '../../src/solo-cinema';

describe('코믹 액션 발사 타이밍', () => {
  const view = () => ({ cutIn: new CutIn(GAME_DATA.balance.spectacle.cutIn), panelProgress: 0 });

  it('풀차징은 무기를 놓는 박자부터 추적 카메라까지 한 시계를 쓴다', () => {
    const clock = new ImpactClock(), beat = new LaunchBeat();
    beat.start(.3, false);
    expect(clock.sample(1, view(), beat, SOLO_STRIKE, SOLO_STRIKE)).toBeCloseTo(0);
    beat.update(.2, false);
    beat.update(.2, false);
    expect(clock.sample(1, view(), beat, SOLO_STRIKE, .6)).toBeCloseTo(.6 - SOLO_STRIKE);
  });

  it.each([[2, 2.25, 1.76 + (.854 - .79) / .21 * .49], [4, 2.75, 1.88]])(
    '%i인 컷인 종료 뒤에도 신수의 잔상이 이어진다', (size, length, hit) => {
      const clock = new ImpactClock(), beat = new LaunchBeat(), scene = view();
      scene.cutIn.start(length, size, 2.2);
      scene.panelProgress = (hit + .012) / length;
      expect(clock.sample(size, scene, beat, 0, 2.2 + hit + .012)).toBeCloseTo(.012);
      scene.cutIn.cancel();
      scene.panelProgress = 0;
      expect(clock.sample(size, scene, beat, 0, 2.2 + hit + 1.1)).toBeCloseTo(1.1);
    });

  it.each(Object.values(TRIO_FINISH))('3인 마무리는 실제 무기 타격을 기준으로 한다 ($launch)', ({strike}) => {
    const clock = new ImpactClock(), beat = new LaunchBeat(), scene = view();
    scene.cutIn.start(2.6, 3, 2.2);
    beat.start(.6, true);
    scene.cutIn.update(4.7);
    expect(clock.sample(3, scene, beat, strike, 4.7)).toBeCloseTo(-.1 - strike);
    beat.update(strike + .016, false);
    expect(clock.sample(3, scene, beat, strike, 4.8 + strike + .016)).toBeCloseTo(.016);
    beat.update(.7, false);
    expect(clock.sample(3, scene, beat, strike, 4.8 + strike + 1.2)).toBeCloseTo(1.2);
  });
});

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
