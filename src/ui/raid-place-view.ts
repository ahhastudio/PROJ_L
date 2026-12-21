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

/** 잔 굴림이 이만큼 모이면 한 칸 */
const NOTCH = 100;

/**
 * 휠 굴림을 칸 수로: 아래로 +, 위로 -. 마우스 휠의 한 칸(큰 굴림)은 그대로 한 칸이고,
 * 터치패드·고해상도 휠의 잔 굴림은 carry에 모아 NOTCH마다 한 칸. 방향을 바꾸면 모은 것을 버린다.
 */
export function wheelTurn(carry: number, deltaY: number): { steps: number; carry: number } {
  if (!deltaY) return { steps: 0, carry };
  if (Math.abs(deltaY) >= NOTCH / 2) return { steps: Math.sign(deltaY), carry: 0 };
  const sum = (Math.sign(carry) === -Math.sign(deltaY) ? 0 : carry) + deltaY, steps = Math.trunc(sum / NOTCH) + 0;
  return { steps, carry: sum - steps * NOTCH };
}

/**
 * 맵 중심 기준 한 축의 확대 기준점. 카메라는 전체 보기와 기준점을 1-zoom만큼 보간한다.
 * 실제 이동량이 드래그 거리와 같도록 보정하고, 카메라 중심은 전장 안에서만 움직인다.
 */
export function panAxis(pivot: number, delta: number, zoom: number, half: number): number {
  const weight = 1 - zoom;
  if (weight <= 0) return pivot;
  const limit = half / Math.max(.5, weight);
  return Math.max(-limit, Math.min(limit, pivot + delta / weight));
}
