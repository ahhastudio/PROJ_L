// 네 영웅의 합동기가 인간 성의 결계에 부딪힌 뒤의 시간표와 움직임(순수 계산). 마왕성(ending-cinema.ts)과 같은 박자, 같은 비행 각도를 쓴다.
// break: 빈 봉인을 세 영웅이 차례로 깨뜨리고, 성직자의 축복을 받은 광선이 결계와 성문을 뚫어 성이 무너진다.
// weak: 네 영웅의 힘이 모자라 결계에 간 금이 도로 아문다.
import { beamTip, CHASE, clamp01, ENDING, kick, mix, ramp, rush, WARD_FACE } from './ending-cinema';

export type SiegeKind = 'break' | 'weak';
/** 봉인 하나에 한 박자. */
export const BEATS = ENDING.seals;
export const SIEGE = {
  mark: ENDING.mark, shatter: ENDING.shatter,
  /** 성문에 꽂히는 때, 성에서 빛이 솟는 때, 무너지기 시작하는 때, 글자, 끝 */
  gate: 3.8, burst: 4.05, fall: 4.5, title: 5.7, end: 8.9,
} as const;
/** 결계가 광선을 튕겨 내는 때: 마지막 박자가 지나고 한 호흡 뒤. beats: 쓰인 박자의 수(봉인마다 하나, 넷) */
export const repelAt = (beats: number): number => BEATS[beats - 1] + .5;
/** 튕겨 낸 뒤 성 앞의 모습과 글자를 보여 주는 길이(초) */
const AFTER = 3.3;
export const siegeSeconds = (kind: SiegeKind, beats: number): number => (kind === 'break' ? SIEGE.end : repelAt(beats) + AFTER);

/** 인간 성의 성문 앞면(성 앞 바닥을 원점으로 집 쪽 거리, m) */
export const HUMAN_GATE = 12;
/** 광선의 끝: 뚫을 때는 마왕성처럼 파고들다 성문까지 내달린다. 막힐 때는 박자마다 조금씩 파고들다 끝내 튕겨 나온다. */
export function siegeTip(kind: SiegeKind, beats: number, t: number): number {
  if (kind === 'break') {
    const { shatter, gate } = SIEGE;
    if (t < shatter) return beamTip(t);
    return t < gate ? mix(WARD_FACE - 4.8, HUMAN_GATE, ((t - shatter) / (gate - shatter)) ** 1.5) : HUMAN_GATE - 60 * rush(t, gate, gate + .5);
  }
  const out = -.9, at = repelAt(beats);
  return WARD_FACE + 1.6 * kick(t, .02, .1) + BEATS.slice(0, beats).reduce((sum, b) => sum + out * rush(t, b, b + .1), 0) + 40 * rush(t, at, at + .3);
}

/** 광선의 크기 배율. 뚫고 들어가면 성문에 맞게 줄고, 성직자의 축복(네 번째 박자)에는 크게 부푼다. */
export function siegeBeam(kind: SiegeKind, beats: number, t: number): number {
  const bless = .3 * rush(t, BEATS[3] - .12, BEATS[3] + .05);
  if (kind === 'break') return 6.4 * (1 + bless) * mix(1, .62, ramp(t, SIEGE.shatter, SIEGE.gate));
  return 6.4 * (1 + bless) * (1 - .9 * ramp(t, repelAt(beats) + .03, repelAt(beats) + .16));
}
/** 광선이 아직 보이는가: 성문 안으로 사라지거나 튕겨 나가 흩어질 때까지. */
export const beamLives = (kind: SiegeKind, beats: number, t: number): boolean => t < (kind === 'break' ? SIEGE.gate + .5 : repelAt(beats) + .16);

/** 결계에 번진 금 0..1. ratio: 뚫는 데 드는 힘에 견준 힘. 모자란 힘으로도 그만큼은 금이 가지만 튕겨 낸 뒤 아문다. */
export function siegeCrack(kind: SiegeKind, beats: number, t: number, ratio: number): number {
  const steps = (each: number) => BEATS.slice(0, beats).reduce((sum, b) => sum + each * rush(t, b, b + .12), 0);
  if (kind === 'break') return .1 * ramp(t, .1, .6) + steps(.2) + .5 * ramp(t, BEATS[3] + .06, SIEGE.shatter);
  const mend = 1 - ramp(t, repelAt(beats) - .1, repelAt(beats) + .5);
  return (.1 * ramp(t, .1, .6) + steps(.06 + .13 * clamp01(ratio))) * mend;
}

/** 추적하던 구도의 눈(광선 끝에서 잰 오른쪽·위·뒤, m). 각도는 그대로 두고 박자마다 한 걸음씩 다가섰다가, 튕겨 나가면 크게 물러난다. */
export function siegeEye(kind: SiegeKind, beats: number, t: number): readonly [number, number, number] {
  const steps = BEATS.slice(0, beats).reduce((sum, b) => sum + .045 * rush(t, b, b + .14), 0), k = 6.4 * (1 - .03 * rush(t, 0, .3) - steps), [x, y, z] = CHASE.eye;
  return [x * k, y * k, z * k];
}

/** 영웅의 기술이 등 뒤에서 날아와 봉인에 닿기까지의 초. */
export const HERO_FLIGHT = .42;
/** i번째 영웅의 기술이 날아온 몫 0..1(1이면 봉인에 닿는다). 날아오기 전과 닿은 뒤에는 null. 성직자는 쏘지 않는다. */
export function heroStrike(i: number, t: number): number | null {
  const k = (t - BEATS[i] + HERO_FLIGHT) / HERO_FLIGHT;
  return i < 3 && k > 0 && k < 1 ? k ** 1.2 : null;
}

/** 화면을 덮는 속도선 0..1: 결계에 박혀 있는 동안 이어지다가, 성문을 뚫거나 튕겨 나가면 걷힌다. */
export function siegeSpeed(kind: SiegeKind, beats: number, t: number): number {
  const base = .62 + .4 * kick(t, 0, .3) + BEATS.slice(0, beats).reduce((sum, b) => sum + .3 * kick(t, b, .14), 0);
  if (kind !== 'break') return Math.min(1, base) * (1 - ramp(t, repelAt(beats), repelAt(beats) + .12));
  return Math.min(1, base + .38 * ramp(t, SIEGE.shatter - .06, SIEGE.shatter + .1)) * (1 - ramp(t, SIEGE.gate + .05, SIEGE.gate + .5));
}
