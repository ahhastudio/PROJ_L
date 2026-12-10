import type { Balance } from './types';

/**
 * 한 판의 진행 배속. 기술은 멀리 갈수록 빨라진다: 제 속도의 1배에서 시작해 rampSeconds초 갈 거리마다 1배씩 더해지고
 * maxScale배에서 멈춘다(느려지는 일은 없다). 판의 실제 경과가 slowAfterSeconds를 넘으면 slowBoost배를 더 곱한다.
 */
export function timeScale(leadD: number, flightSpeed: number, realElapsed: number, b: Balance): number {
  const ff = b.fastForward;
  const scale = Math.min(ff.maxScale, 1 + Math.max(0, leadD) / (flightSpeed * ff.rampSeconds));
  return realElapsed > ff.slowAfterSeconds ? scale * ff.slowBoost : scale;
}
