// 무리를 그릴 자리: 몸 지름 간격의 벌집 격자에 한 자리 한 마리. 그린 몸끼리는 겹치지 않는다.
// 실제 위치(시뮬레이션)에서 가장 가까운 빈자리에 앉고, 둘레에 빈자리가 없으면(무리 한가운데 깔림) 그리지 않는다.
import { BODY, HALF, WIDTH } from '../sim/flood';

const ROW = BODY * Math.sqrt(3) / 2, BACK = 30;
const COLS = Math.ceil(WIDTH / BODY) + 2, ROWS = Math.ceil((WIDTH + BACK) / ROW) + 2;
/** 실제 위치에서 몸 몇 개 거리까지 빈자리를 찾나 */
export const REACH = 2.05;
// 찾는 순서: 가까운 이웃부터(행 홀짝마다 다르다)
const RINGS = [0, 1].map(parity => {
  const out: [number, number, number][] = [];
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
    const dx = a * BODY + ((parity + b) & 1 ? BODY / 2 : 0) - (parity ? BODY / 2 : 0), dy = b * ROW;
    out.push([a, b, dx * dx + dy * dy]);
  }
  return out.sort((p, q) => p[2] - q[2]).filter(p => p[2] <= (REACH * BODY) ** 2);
});

export class FloodSeats {
  private readonly stamp = new Int32Array(COLS * ROWS);
  private readonly seat: Int32Array;
  private tick = 0;
  constructor(count: number) { this.seat = new Int32Array(count).fill(-1); }

  /** 자리 가운데(맵 좌표 x, d) */
  static center(s: number): { x: number; d: number } {
    const r = Math.floor(s / COLS), c = s % COLS;
    return { x: (c + (r & 1 ? .5 : 0)) * BODY - HALF - BODY, d: r * ROW - BACK - ROW };
  }

  /**
   * 한 박자의 자리를 정한다. xs·ds는 맵 좌표, alive[j]가 0이면 건너뛴다.
   * 돌려주는 배열: 마리마다 자리 번호, 그리지 않으면 -1. 지난 박자의 자리에서 한 칸 안이면 그대로 앉는다(깜박임 방지).
   */
  assign(n: number, xs: Float32Array, ds: Float32Array, alive: Uint8Array): Int32Array {
    const t = ++this.tick, stamp = this.stamp, seat = this.seat;
    // 지난 자리를 지키는 마리 먼저
    for (let j = 0; j < n; j++) {
      const s = seat[j];
      if (s < 0) continue;
      if (!alive[j]) { seat[j] = -1; continue; }
      const r = (s / COLS) | 0, c = s - r * COLS;
      const dx = (c + (r & 1 ? .5 : 0)) * BODY - HALF - BODY - xs[j], dd = r * ROW - BACK - ROW - ds[j];
      if (dx * dx + dd * dd < BODY * BODY && stamp[s] !== t) stamp[s] = t;
      else seat[j] = -1;
    }
    for (let j = 0; j < n; j++) {
      if (seat[j] >= 0 || !alive[j]) continue;
      const r = Math.round((ds[j] + BACK + ROW) / ROW);
      const c = Math.round((xs[j] + HALF + BODY) / BODY - (r & 1 ? .5 : 0));
      const ring = RINGS[r & 1];
      for (let k = 0; k < ring.length; k++) {
        const rr = r + ring[k][1], cc = c + ring[k][0];
        if (rr < 0 || cc < 0 || rr >= ROWS || cc >= COLS) continue;
        const s = rr * COLS + cc;
        if (stamp[s] === t) continue;
        seat[j] = s;
        stamp[s] = t;
        break;
      }
    }
    return seat;
  }
}
