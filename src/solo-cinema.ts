// 혼자 가득 모아 쏘는 공격의 박자(순수 계산). 발사와 마무리는 저마다 1초 안에 끝난다.
// 카메라는 등 뒤에 그대로 있고(정면으로 파고들지 않는다), 기를 모아 내지르는 순간 기술을 따라 달려 나간다.

/** 내지르는 동작을 시작하는 때, 기술이 나가는 때, 발사 연출이 끝나는 때(초). */
export const SOLO_WIND = .1, SOLO_STRIKE = SOLO_WIND + .17, SOLO_SECONDS = SOLO_STRIKE + .45;
/** 마당 구도를 붙잡아 두는 시간: 이때부터 추적 카메라와 신수의 추격이 시작된다. */
export const SOLO_HOLD = SOLO_STRIKE + .03;
/** 마무리가 다 그려지는 시간(초). */
export const FINISH_SECONDS = .92;

export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
export const ease = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** 발사의 바람: 기를 모으며 일고, 내지르는 순간 확 치솟는다. */
export function soloGust(t: number): number {
  if (!(t >= 0) || t >= SOLO_SECONDS) return 0;
  return t < SOLO_STRIKE ? .35 + .4 * ease(0, SOLO_STRIKE, t) : .75 + .55 * Math.exp(-(t - SOLO_STRIKE) / .16);
}

/** 신수가 곁에서 일어서는 정도 0..1과, 기술과 함께 뛰쳐나가는 정도 0..1. */
export function loomAt(t: number): { rise: number; leap: number } {
  const k = clamp01((t - .02) / (SOLO_STRIKE - .06)), back = 1.45;
  return { rise: t < .02 ? 0 : 1 + (back + 1) * (k - 1) ** 3 + back * (k - 1) ** 2, leap: ease(SOLO_STRIKE - .04, SOLO_STRIKE + .045, t) };
}
