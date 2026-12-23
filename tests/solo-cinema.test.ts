import { describe, expect, it } from 'vitest';
import { FINISH_SECONDS, SOLO_HOLD, SOLO_SECONDS, SOLO_STRIKE, loomAt, soloGust } from '../src/solo-cinema';

describe('혼자 쏘는 공격의 박자', () => {
  it('발사와 마무리는 저마다 1초 안에 끝난다', () => {
    expect(SOLO_SECONDS).toBeLessThan(1);
    expect(FINISH_SECONDS).toBeLessThan(1);
    expect(SOLO_STRIKE).toBeLessThan(SOLO_HOLD);
    expect(SOLO_HOLD).toBeLessThan(SOLO_SECONDS);
  });

  it('등 뒤에서 보므로 오래 멈춰 서지 않고, 내지르는 순간 바람이 치솟았다가 가라앉는다', () => {
    expect(SOLO_HOLD).toBeLessThan(.35);
    expect(soloGust(SOLO_STRIKE)).toBeGreaterThan(soloGust(SOLO_STRIKE - .1));
    expect(soloGust(SOLO_SECONDS)).toBe(0);
  });

  it('신수는 내지르기 전에 다 일어서고 기술과 함께 뛰쳐나간다', () => {
    expect(loomAt(0)).toEqual({ rise: 0, leap: 0 });
    expect(loomAt(SOLO_STRIKE - .04)).toMatchObject({ rise: 1, leap: 0 });
    expect(loomAt(SOLO_STRIKE + .15).leap).toBe(1);
  });
});
