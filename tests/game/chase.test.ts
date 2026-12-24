import { describe, expect, it } from 'vitest';
import { chaseView, endGlide, launchSpeedCap, monsterScale, viewScale } from '../../src/chase';

describe('chaseView: 빠를수록 물러나 위에서 내려다본다', () => {
  it('느리면 가까이, 빠르면 멀리, 한계가 있다', () => {
    const a = chaseView(60), b = chaseView(300), c = chaseView(900), d = chaseView(9000);
    expect(b.back).toBeGreaterThan(a.back);
    expect(c.back).toBeGreaterThan(b.back);
    expect(c.up).toBeGreaterThan(a.up);
    expect(d).toEqual(c);
  });

  it('어느 빠르기든 부서지는 자리는 화면 가운데 아래쪽에 있고 하늘도 조금 보인다', () => {
    for (const v of [0, 60, 120, 300, 600, 2000]) {
      const { back, up, ahead, lookY } = chaseView(v);
      const pitch = Math.atan((up - lookY) / (back + ahead));
      const below = Math.atan((up - 1.2) / back) - pitch;
      expect(below).toBeGreaterThan(0);
      expect(below).toBeLessThan(0.35);
      expect(pitch).toBeLessThan(27 * Math.PI / 180);
    }
  });

  it('이상한 값이면 가장 느린 구도', () => {
    expect(chaseView(NaN)).toEqual(chaseView(0));
  });
});

describe('launchSpeedCap: 카메라가 따라붙을 때까지 기술이 먼저 달아나지 않는다', () => {
  it('박자 동안은 묶여 있고 곧 풀린다', () => {
    expect(launchSpeedCap(0, 0.3)).toBe(60);
    expect(launchSpeedCap(0.3, 0.3)).toBe(60);
    expect(launchSpeedCap(0.6, 0.3)).toBeGreaterThan(150);
    expect(launchSpeedCap(1.2, 0.3)).toBeGreaterThan(2000);
  });
});

describe('판의 끝: 미끄러지며 멈추고, 동그라미가 닫혔다 열린다', () => {
  it('endGlide: 앞으로 나아가다 멈추고 부서진 자리를 지나치지 않는다', () => {
    expect(endGlide(50, 0)).toBe(0);
    expect(endGlide(50, 0.2)).toBeGreaterThan(5);
    expect(endGlide(50, 2) - endGlide(50, 1)).toBeLessThan(0.5);
    expect(endGlide(50, 9)).toBeLessThan(25);
  });

  it('viewScale: 카메라가 멀어지면 기술도 커 보이게, 한계까지', () => {
    expect(viewScale(60)).toBe(1);
    expect(viewScale(400)).toBeGreaterThan(1.5);
    expect(viewScale(9000)).toBeLessThanOrEqual(2.4);
  });
});

describe('monsterScale: 카메라가 물러난 만큼 몬스터를 키운다', () => {
  /** 기술 앞에 선 몬스터가 화면에서 차지하는 각(라디안) */
  const seen = (height: number, speed: number) => { const c = chaseView(speed); return height * monsterScale(c.back) / Math.hypot(c.back, c.up); };

  it('느리게 쫓을 때는 그대로, 빠를수록 커지되 한계가 있다', () => {
    expect(monsterScale(chaseView(60).back)).toBe(1);
    expect(monsterScale(5)).toBe(1);
    expect(monsterScale(chaseView(300).back)).toBeGreaterThan(1.5);
    expect(monsterScale(500)).toBe(2.4);
  });

  it('빠르게 지나가는 먼 구역의 오크가 집 앞 고블린보다 작아 보이지 않는다', () => {
    expect(seen(2.2, 3000)).toBeGreaterThan(seen(1.3, 60));
  });
});
