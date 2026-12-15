// 배치 화면의 조준 손잡이 계산(그리지 않는 순수 함수). 방위는 +y가 0, 시계 방향.

/** 손잡이가 제 주인에게서 떨어진 거리(m) */
export const HANDLE_REACH = 9;
/** 휠 한 칸에 도는 각(15도) */
export const SPIN_STEP = Math.PI / 12;

/** 손잡이 자리(세계 좌표) */
export function handleSpot(at: { x: number; y: number }, facing: number, reach = HANDLE_REACH): { x: number; y: number } {
  return { x: at.x + Math.sin(facing) * reach, y: at.y + Math.cos(facing) * reach };
}

/** from에서 to를 보는 방위. 너무 가까우면(0.5 m 안) null. */
export function bearingTo(from: { x: number; y: number }, to: { x: number; y: number }): number | null {
  const dx = to.x - from.x, dy = to.y - from.y;
  return Math.hypot(dx, dy) < 0.5 ? null : Math.atan2(dx, dy);
}

/** facing에서 steps칸 돌린 방위(-π..π) */
export function spinBy(facing: number, steps: number): number {
  const a = facing + steps * SPIN_STEP;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** 휠 굴림을 칸 수로: 아래로 +1, 위로 -1 */
export function wheelSteps(deltaY: number): number {
  return Math.sign(deltaY);
}
