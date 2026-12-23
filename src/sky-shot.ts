// 하늘로 쏜 공격이 얼마나 멀리 올라가나(순수 계산).
import { timeScale } from './sim/pacing';
import type { Balance } from './sim/types';

/** 카메라가 따라가는 공격이 하늘을 나는 시간(초) */
export const SKY_SECONDS = 1.9;
/** 마당에서 짧게 쏜 공격이 터지는 거리(수평 m) */
export const SKY_YARD = 170;

/** 실제 비행 배속(pacing.ts)으로 seconds초 동안 나아가는 수평 거리(m). 처음이나 다 키운 뒤나 나는 시간이 비슷하다. */
export function skyReach(flightSpeed: number, seconds: number, b: Balance): number {
  const dt = 1 / 60;
  let d = 0;
  for (let t = 0; t < seconds; t += dt) d += flightSpeed * timeScale(d, flightSpeed, t, b) * dt;
  return d;
}
