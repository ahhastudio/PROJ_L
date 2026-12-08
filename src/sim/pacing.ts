import type { Balance } from './types';

/**
 * 한 판의 진행 배속. 맨 앞 기술이 (최고 거리 - normalWindow)보다 뒤에 있으면 그 구간을
 * 대략 targetSeconds 안에 지나가도록 빠르게(최소 minScale배), 아니면 원래 속도. 판의 실제 경과가
 * slowAfterSeconds를 넘으면 slowBoost배를 더 곱한다.
 */
export function timeScale(
  leadD: number, bestDistance: number, flightSpeed: number, realElapsed: number, b: Balance,
): number {
  const ff = b.fastForward;
  const behind = bestDistance - ff.normalWindow;
  let scale = leadD < behind ? Math.max(ff.minScale, behind / (flightSpeed * ff.targetSeconds)) : 1;
  if (realElapsed > ff.slowAfterSeconds) scale *= ff.slowBoost;
  return scale;
}
