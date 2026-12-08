import type { Balance } from './types';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 차지 비율 0..1. 차지 시간이 0 이하면 즉시 완충. */
export function chargeRatio(elapsed: number, chargeTime: number): number {
  if (chargeTime <= 0) return 1;
  return clamp(elapsed / chargeTime, 0, 1);
}

/** 차지 비율에 따른 위력 배율. */
export function chargeMult(ratio: number, b: Balance): number {
  return b.minChargeMult + (1 - b.minChargeMult) * ratio;
}

/** 차지할수록 커지는 조준 흔들림. */
export function swayOffset(elapsed: number, ratio: number, sway: number): number {
  return sway * ratio * (0.6 * Math.sin(5.1 * elapsed) + 0.4 * Math.sin(8.3 * elapsed + 1.7));
}

/** 마우스 조준에 흔들림을 더하고 -1..1로 제한. */
export function resolveAim(mouseAim: number, elapsed: number, ratio: number, sway: number): number {
  return clamp(mouseAim + swayOffset(elapsed, ratio, sway), -1, 1);
}

/** 거리 d에서의 가로 위치. 멀어질수록 중앙에서 발사 지점의 레인으로 수렴한다. */
export function laneXAt(d: number, laneX: number, b: Balance): number {
  return laneX * Math.min(1, d / b.laneConverge);
}
