// 네 신수 없이 날아온 공격이 마왕성의 결계에 막히는 장면의 시간표와 움직임(순수 계산).
// 박힌다(0초) → 한 번 더 밀어붙인다 → 결계가 튕겨 낸다 → 물러나며 성 전체를 본다. 공격은 결계 안으로 들어가지 못하므로
// 마왕은 나오지 않는다. 자주 보는 장면이라 짧고, 처음 막힌 때에만 설명을 읽을 만큼 더 머문다.
import { clamp01, kick, mix, ramp, rush, WARD_FACE } from './ending-cinema';
import type { ShotClass } from './sim/types';

export const REBUFF = {
  /** 한 번 더 밀어붙이는 때, 튕겨 내는 때 */
  push: .34, out: .66,
  /** 글자가 뜨는 때, 끝나는 때 */
  words: .95, end: 2.55,
  /** 처음 막힌 때의 끝 */
  long: 4,
} as const;
export const rebuffSeconds = (first: boolean): number => (first ? REBUFF.long : REBUFF.end);

/** 성 앞 구도로 옮겨 가기 시작하는 거리(m). 초속 7000m로 날아와도 열 프레임 남짓은 이어진다. */
export const APPROACH = 1700;
/** 결계에 부딪히는 크기: 검기는 반폭, 화살과 불덩이는 배율(m) */
export const CLASH_SIZE: Record<ShotClass, number> = { sword: 60, archer: 4.6, mage: 14, priest: 40, union: 6.4 };

/** 부딪힌 기술의 앞끝(성 앞 바닥에서 집 쪽 거리, m): 두 번 파고들었다가 튕겨 나온다. */
export const rebuffTip = (t: number): number =>
  WARD_FACE + 2 * kick(t, .02, .08) - 2.4 * ramp(t, 0, .2) - 2.6 * rush(t, REBUFF.push, REBUFF.push + .1) + 60 * rush(t, REBUFF.out, REBUFF.out + .3);

/** 결계에 번진 금 0..1. 깨어난 신수가 많을수록 깊다. */
export function rebuffCrack(t: number, awake: number): number {
  const deep = .1 + .05 * awake;
  return deep * .5 * ramp(t, .03, .3) + deep * rush(t, REBUFF.push, REBUFF.push + .14);
}
/** 튕겨 낸 뒤 금이 아문 정도 0..1. */
export const rebuffMend = (t: number): number => ramp(t, REBUFF.out + .1, REBUFF.out + .8);
/** 결계를 때리고 있는 힘 0..1쯤. */
export const rebuffForce = (t: number): number => {
  const { push, out } = REBUFF;
  return t < out ? ramp(t, 0, .08) * (.7 + .08 * Math.sin(t * 31) + .35 * kick(t, 0, .16) + .4 * kick(t, push, .12)) : .9 * Math.exp(-(t - out) / .07);
};
/** 결계에 눌린 정도 0..1: 박히며 눌리고, 밀어붙일 때 더 눌린다. */
export const rebuffPush = (t: number): number => .6 * rush(t, 0, .12) + .4 * rush(t, REBUFF.push, REBUFF.push + .12) - .18 * kick(t, .06, .12);
/** 화면을 덮는 속도선 0..1. */
export const rebuffSpeed = (t: number): number =>
  Math.min(1, .6 + .4 * kick(t, 0, .2) + .4 * kick(t, REBUFF.push, .14)) * (1 - ramp(t, REBUFF.out, REBUFF.out + .14));
/** 화면이 흔들리는 세기(m). */
export const rebuffQuake = (t: number): number =>
  5.5 * kick(t, 0, .12) + 3.4 * kick(t, REBUFF.push, .1) + 6 * kick(t, REBUFF.out, .17) + .7 * (1 - ramp(t, REBUFF.out, REBUFF.out + .3));

type Vec = readonly [number, number, number];
/** 부딪히는 동안의 눈과 바라보는 자리(꽂힌 자리에서 오른쪽·위·집 쪽, m). 검기는 납작하므로 조금 위에서, 나머지는 낮게 깔려 올려다본다. */
const NEAR: Record<'blade' | 'low', { eye: Vec; look: Vec }> = {
  blade: { eye: [34, 34, 158], look: [0, 16, -60] },
  low: { eye: [46, -7, 146], look: [-4, 26, -60] },
};
export const REBUFF_FOV = 64;
/** t초의 구도. 밀어붙일 때마다 한 걸음 다가섰다가, 튕겨 나가면 성 전체가 담기도록 확 물러난다. */
export function rebuffView(cls: ShotClass, t: number, height: number): { eye: Vec; look: Vec; fov: number } {
  const { out, push } = REBUFF, { eye, look } = NEAR[cls === 'sword' ? 'blade' : 'low'];
  const near = 1 - .07 * rush(t, 0, .25) - .1 * rush(t, push, push + .14), back = rush(t, out, out + .85);
  const drift = Math.max(0, t - out);
  const far: Vec = [30 - 5 * drift, 16 + 1.5 * drift, WARD_FACE + 196 + 9 * drift];
  const at = (i: 0 | 1 | 2, origin: number): number => mix(origin + eye[i] * near, far[i], back);
  return {
    eye: [at(0, 0), at(1, height), at(2, WARD_FACE)],
    look: [mix(look[0], 0, back), mix(height + look[1], 92, back), mix(WARD_FACE + look[2], 0, back)],
    fov: mix(REBUFF_FOV, 62, back) + 7 * kick(t, 0, .16, .04) + 4 * kick(t, push, .1) + 11 * kick(t, out, .2, .05),
  };
}
