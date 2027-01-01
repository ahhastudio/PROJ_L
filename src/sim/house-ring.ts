// 울타리를 넘은 마물이 집을 둘러싸고 서는 자리. 벽을 따라 앞줄이 서고, 앞줄이 차면 그 뒤로 울타리까지 겹겹이 들어찬다.
/** 한 마리가 차지하는 너비, 벽에서 앞줄까지와 줄 사이(m) */
const WIDTH = 1.5, REACH = .9;
export const ROW = 1.7;
/** 울타리 안을 채우는 줄 수 */
export const ROWS = 5;
export interface Seat { angle: number; r: number; row: number }

/** 집의 벽까지 거리(m): 모서리가 둥근 네모(동서로 조금 길다) */
export function wallAt(angle: number): number {
  return ((Math.abs(Math.sin(angle)) / 4.3) ** 4 + (Math.abs(Math.cos(angle)) / 3.4) ** 4) ** -.25;
}

/** 줄마다 둘레를 고르게 나눈 자리 */
export const SEATS: readonly Seat[] = Array.from({ length: ROWS }, (_, row) => row).flatMap((row) => {
  const steps = 720, at = (k: number): number => wallAt(k * Math.PI * 2 / steps) + REACH + row * ROW, sum = [0];
  for (let k = 0; k < steps; k++) {
    const a = at(k), b = at(k + 1), turn = Math.PI * 2 / steps;
    sum.push(sum[k] + Math.hypot(b - a, a * turn));
  }
  const n = Math.floor(sum[steps] / WIDTH), seats: Seat[] = [];
  for (let i = 0, k = 0; i < n; i++) {
    while (sum[k + 1] < (i + row % 2 * .5) * sum[steps] / n) k++;
    seats.push({ angle: k * Math.PI * 2 / steps, r: at(k), row });
  }
  return seats;
});
/** 줄마다 첫 자리의 번호(끝에는 전체 수) */
const FIRST = Array.from({ length: ROWS + 1 }, (_, r) => SEATS.filter((s) => s.row < r).length);
const off = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** angle 쪽에서 들어온 마물의 자리. 가까운 곳부터, 되도록 옆을 비우고 서서 양옆으로 번지며 집을 에워싼다. 없으면 -1. shut: 막힌 자리, below: 이 줄보다 앞줄에서만 고른다 */
export function pickSeat(angle: number, taken: ReadonlySet<number>, shut?: readonly boolean[], below = ROWS): number {
  let best = -1, least = Infinity;
  for (let i = 0; i < FIRST[below]; i++) {
    const s = SEATS[i], first = FIRST[s.row], n = FIRST[s.row + 1] - first;
    if (best >= 0 && s.row > SEATS[best].row) break;
    if (taken.has(i) || shut?.[i]) continue;
    const k = i - first;
    const beside = (taken.has(first + (k + 1) % n) ? 1 : 0) + (taken.has(first + (k + n - 1) % n) ? 1 : 0);
    const cost = s.row * 100 + Math.abs(off(s.angle, angle)) + beside * .45;
    if (cost < least) { least = cost; best = i; }
  }
  return best;
}

/** (angle, range)에서 자리까지 벽을 뚫지 않고 집을 돌아가는 다음 걸음: 바깥으로(+)와 방위가 커지는 쪽으로(+) 갈 거리와 남은 거리. deep: 서 있는 맨 뒷줄, edge: 울타리 안쪽 끝(m) */
export function toSeat(angle: number, range: number, seat: Seat, deep: number, edge = Infinity): { out: number; side: number; left: number } {
  const turn = off(seat.angle, angle), wall = wallAt(angle) + REACH;
  // 자리 앞에 올 때까지는 서 있는 마물들의 등 뒤로 돈다
  const lane = Math.abs(turn) * range < 1.2 ? seat.r : Math.min(edge, Math.max(wall + (deep + 1) * ROW, Math.min(range, wall + (deep + 2) * ROW)));
  const out = lane - range, side = turn * range;
  return { out, side, left: Math.hypot(seat.r - range, side) };
}

/** 울타리를 감싸고 서는 자리. 앞줄만 울타리를 때리고, 뒷줄은 앞이 비기를 기다린다. blocked인 곳(왕국 쪽, 큰 소품)은 비운다. */
export function fencePosts(fence: number, blocked: (angle: number, r: number) => boolean): Seat[] {
  const posts: Seat[] = [];
  for (let row = 0; row < 3; row++) {
    const r = fence + row * ROW, n = Math.floor(Math.PI * 2 * r / WIDTH);
    for (let i = 0; i < n; i++) {
      const angle = off((i + row * .5) * Math.PI * 2 / n, 0);
      if (!blocked(angle, r)) posts.push({ angle, r, row });
    }
  }
  return posts;
}
