import { describe, expect, it } from 'vitest';
import { beamTip, WARD_FACE } from '../src/ending-cinema';
import { siegePose } from '../src/render/ending/castle-ward';
import { BEATS, beamLives, guardianJoin, guardianStand, heroStrike, HUMAN_GATE, repelAt, SIEGE, siegeBeam, siegeCrack, siegeEye, siegeSeconds, siegeTip } from '../src/siege-cinema';

const ALL = [0, 1, 2, 3];
const every = (from: number, to: number, f: (t: number) => void) => { for (let t = from; t <= to; t += 1 / 60) f(t); };

describe('인간 성의 결계 장면', () => {
  it('세 결말 모두 마왕성과 같은 자리, 같은 각도로 결계에 부딪힌다', () => {
    for (const kind of ['break', 'guardians', 'weak'] as const) {
      expect(siegeTip(kind, 4, 0)).toBeCloseTo(beamTip(0));
      expect(siegeBeam(kind, 4, 0)).toBeCloseTo(6.4);
      const [x, y, z] = siegeEye(kind, 4, 0), [x1, y1, z1] = siegeEye(kind, 4, 2.7);
      expect([y / x, z / x]).toEqual([expect.closeTo(y1 / x1), expect.closeTo(z1 / x1)]);
    }
  });

  it('신수 없이 뚫으면 봉인 넷이 차례로 깨지고, 결계가 산산조각 난 뒤에야 성문에 닿아 성이 무너진다', () => {
    expect([...BEATS, SIEGE.shatter, SIEGE.gate, SIEGE.burst, SIEGE.fall, SIEGE.title, SIEGE.end]).toEqual([...BEATS, SIEGE.shatter, SIEGE.gate, SIEGE.burst, SIEGE.fall, SIEGE.title, SIEGE.end].sort((a, b) => a - b));
    BEATS.forEach((at, i) => {
      const open = siegePose('break', ALL, at + .01, 1).seals.filter(s => s.out >= 0).length;
      expect(open).toBe(i + 1);
    });
    expect(siegePose('break', ALL, SIEGE.shatter - .01, 1).burst).toBeLessThan(0);
    expect(siegePose('break', ALL, SIEGE.shatter + .01, 1).burst).toBeGreaterThan(0);
    expect(siegeTip('break', 4, SIEGE.gate)).toBeCloseTo(HUMAN_GATE);
    every(SIEGE.shatter, SIEGE.gate, t => expect(beamLives('break', 4, t)).toBe(true));
  });

  it('영웅의 기술은 제 봉인이 깨지는 박자에 닿고, 성직자는 쏘지 않는다', () => {
    for (const i of [0, 1, 2]) {
      expect(heroStrike(i, BEATS[i] - .001)).toBeGreaterThan(.98);
      expect(heroStrike(i, BEATS[i] + .001)).toBeNull();
    }
    every(0, SIEGE.end, t => expect(heroStrike(3, t)).toBeNull());
  });

  it('따라온 신수는 한 마리씩 제 봉인에 깃들어 결계를 두껍게 하고 금을 지운다', () => {
    let power = -1;
    BEATS.forEach((at, i) => {
      const pose = siegePose('guardians', ALL, at + .2, 1);
      expect(pose.seals.map(s => s.lit > 0)).toEqual(ALL.map(k => k <= i));
      expect(pose.power).toBeGreaterThan(power); power = pose.power;
      expect(guardianJoin(i, at + .1).size).toBe(0);
      expect(guardianJoin(i, at - .2).size).toBe(1);
    });
    expect(siegeCrack('guardians', 4, repelAt(4), 1)).toBeCloseTo(0);
    // 결계는 끝까지 깨지지 않고, 신수들이 다시 나와 성 앞을 막아선다
    every(0, siegeSeconds('guardians', 4), t => expect(siegePose('guardians', ALL, t, 1).burst).toBeLessThan(0));
    for (const i of ALL) expect(guardianStand(i, 4, siegeSeconds('guardians', 4) - 1.5)).toBe(1);
  });

  it('신수가 일부만 따라와도 그 수만큼의 박자로 깃들고, 나머지 봉인은 비어 있다', () => {
    const pose = siegePose('guardians', [1, 3], repelAt(2) + .5, 1);
    expect(pose.seals.map(s => s.lit > 0)).toEqual([false, true, false, true]);
    expect(siegeSeconds('guardians', 2)).toBeLessThan(siegeSeconds('guardians', 4));
  });

  it('힘이 모자라면 모자란 만큼만 금이 갔다가 튕겨 낸 뒤 아문다', () => {
    const at = repelAt(4) - .15;
    expect(siegeCrack('weak', 4, at, .9)).toBeGreaterThan(siegeCrack('weak', 4, at, .1));
    expect(siegeCrack('weak', 4, at, .9)).toBeLessThan(siegeCrack('break', 4, SIEGE.shatter, 1));
    expect(siegeCrack('weak', 4, repelAt(4) + .6, .9)).toBeCloseTo(0);
    expect(siegePose('weak', ALL, at, .9).seals.every(s => s.out < 0)).toBe(true);
    // 튕긴 광선은 결계 밖으로 밀려나 사라진다
    expect(siegeTip('weak', 4, repelAt(4) + .3)).toBeGreaterThan(WARD_FACE + 20);
    expect(beamLives('weak', 4, repelAt(4) + .3)).toBe(false);
  });
});
