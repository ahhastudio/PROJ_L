import { normBearing } from './field';
import type { Balance } from './types';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 차지 비율 0..1. 차지 시간이 0 이하면 즉시 완충. */
export function chargeRatio(elapsed: number, chargeTime: number): number {
  if (chargeTime <= 0) return 1;
  return clamp(elapsed / chargeTime, 0, 1);
}

/** 차지 비율에 따른 위력 배율: 비율 그대로, 단 minChargeMult보다 작지 않다. 완충(1)이면 fullChargeBonus를 곱한다(습격은 RaidSim이 1로 끈다). */
export function chargeMult(ratio: number, b: Balance): number {
  return ratio >= 1 ? b.fullChargeBonus ?? 1 : Math.max(b.minChargeMult, ratio);
}

/** 차지할수록 커지는 조준 흔들림. */
export function swayOffset(elapsed: number, ratio: number, sway: number): number {
  return sway * ratio * (0.6 * Math.sin(5.1 * elapsed) + 0.4 * Math.sin(8.3 * elapsed + 1.7));
}

/** 마우스 방위에 차지 흔들림(방향의 흔들림)을 더한 발사 방위, [0, 2π). */
export function resolveBearing(mouseBearing: number, elapsed: number, ratio: number, sway: number, b: Balance): number {
  return normBearing(mouseBearing + swayOffset(elapsed, ratio, sway) * b.swayAngleScale);
}
