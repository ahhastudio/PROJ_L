import { describe, expect, it } from 'vitest';
import { FINISH_SECONDS, SOLO_HOLD, SOLO_SECONDS, SOLO_STRIKE, SOLO_WHIP, loomAt, soloEye, soloFace, soloGust } from '../src/solo-cinema';
import { CLASS_ORDER } from '../src/sim/types';

describe('혼자 쏘는 공격의 박자', () => {
  it('발사와 마무리는 저마다 1초 안에 끝난다', () => {
    expect(SOLO_SECONDS).toBeLessThan(1);
    expect(FINISH_SECONDS).toBeLessThan(1);
    expect(SOLO_STRIKE).toBeLessThan(SOLO_HOLD);
    expect(SOLO_HOLD).toBeLessThan(SOLO_SECONDS);
  });

  it.each(CLASS_ORDER)('%s: 카메라는 본래 구도에서 출발해 본래 구도로 돌아오고 그사이 튀지 않는다', (cls) => {
    expect(soloEye(-.01, cls)).toBeNull();
    expect(soloEye(SOLO_SECONDS, cls)).toBeNull();
    expect(soloEye(0, cls)!.into).toBe(0);
    const end = soloEye(SOLO_SECONDS - 1e-6, cls)!;
    expect(end.away).toBeCloseTo(1, 4);
    expect(end.turn).toBeCloseTo(1, 4);
    let last = soloEye(0, cls)!;
    for (let t = 1 / 240; t < SOLO_SECONDS; t += 1 / 240) {
      const e = soloEye(t, cls)!;
      for (const k of ['into', 'away', 'turn'] as const) {
        expect(e[k]).toBeGreaterThanOrEqual(last[k] - 1e-9);
        expect(e[k] - last[k]).toBeLessThan(.06);
      }
      // 내지르는 순간의 한 번 튀는 화각만 빼고 매끄럽다
      if (Math.abs(t - SOLO_STRIKE) > 1 / 120) expect(Math.abs(e.fov - last.fov)).toBeLessThan(1.2);
      last = e;
    }
  });

  it('이를 악물고 모으다가 내지르며 소리치고, 끝나면 본래 얼굴과 바람으로 돌아간다', () => {
    expect(soloFace(.1)).toBe('glare');
    expect(soloFace(SOLO_STRIKE)).toBe('roar');
    expect(soloFace(SOLO_SECONDS)).toBeNull();
    expect(soloGust(SOLO_STRIKE)).toBeGreaterThan(soloGust(SOLO_STRIKE - .1));
    expect(soloGust(SOLO_SECONDS)).toBe(0);
  });

  it('신수는 내지르기 전에 다 일어서고 기술과 함께 뛰쳐나간다', () => {
    expect(loomAt(0)).toEqual({ rise: 0, leap: 0 });
    expect(loomAt(SOLO_STRIKE - .04)).toMatchObject({ rise: 1, leap: 0 });
    expect(loomAt(SOLO_WHIP + .1).leap).toBe(1);
  });
});
