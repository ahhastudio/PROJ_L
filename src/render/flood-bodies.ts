// 무리를 그리는 몸: 그림은 자기 몬스터의 걸음을 부드럽게 따라 걷는다(순간 이동·멈칫 없음).
// 계산에서 한 칸에 몸이 들어가는 만큼만 서므로 모든 마리를 그리고, 그린 몸끼리만 살짝 밀어내 겹치지 않게 한다.
import { BODY, HALF, LONG_DEPTH, WIDTH } from '../sim/flood';

const BACK = 30;
const COLS = Math.ceil(WIDTH / BODY) + 4, ROWS = Math.ceil((LONG_DEPTH + BACK) / BODY) + 4;
/** 한 박자에 실제 위치 쪽으로 당기는 몫(밀려난 몸이 제 몬스터 곁으로 돌아오게) */
const PULL = .12;
/** 겹친 만큼 한 번에 풀어내는 몫(한꺼번에 튀지 않게) */
const RELAX = .64;
/** 한 박자에 흐려지거나 나타나는 양(5박자 = 0.25초) */
const FADE = .2;
/** 한 박자에 걸음 빠르기를 실제 걸음 쪽으로 맞추는 몫(작을수록 부드럽다) */
const SMOOTH = .25;
/** 밀려난 만큼을 다음 걸음에 얹는 몫(밀리고 되돌아오는 떨림을 막는다) */
const CARRY = .8;
/** 한 박자에 이만큼 나아가면 달리기 동작을 온전히 보여 준다(m) */
const STRIDE = .35;
/** 한 칸에서 살펴보는 몸의 수 상한 */
const MANY = 12;
/** 한 박자에 밀어내는 횟수 */
const PASSES = 2;
/** 앞쪽 이웃 칸: 오른쪽, 아랫줄 왼쪽·가운데·오른쪽 */
const AHEAD = [1, COLS - 1, COLS, COLS + 1];

function cellOf(x: number, d: number): number {
  const c = Math.min(COLS - 1, Math.max(0, Math.floor((x + HALF) / BODY) + 2));
  const r = Math.min(ROWS - 1, Math.max(0, Math.floor((d + BACK) / BODY) + 2));
  return r * COLS + c;
}

export class FloodBodies {
  /** 그린 위치(맵 좌표) */
  readonly x: Float32Array;
  readonly d: Float32Array;
  /** 0(안 보임)~1(다 보임) */
  readonly vis: Float32Array;
  /** 걷는 빠르기 0(서 있음)~1(제 걸음). 기다리는 마리는 제자리 달리기 대신 멈춰 선다. */
  readonly pace: Float32Array;
  private readonly shown: Uint8Array;
  private readonly px: Float32Array;
  private readonly pd: Float32Array;
  private readonly ox: Float32Array;
  private readonly vx: Float32Array;
  private readonly vd: Float32Array;
  private readonly od: Float32Array;
  private readonly head = new Int32Array(COLS * ROWS);
  private readonly next: Int32Array;
  private readonly occupied: Int32Array;
  private first = true;

  /** solid(x, d): 그 자리가 벽이면 true. 밀려서 벽 속으로 들어가지 않게 한다. */
  constructor(count: number, private readonly solid: (x: number, d: number) => boolean = () => false) {
    this.x = new Float32Array(count); this.d = new Float32Array(count); this.vis = new Float32Array(count); this.pace = new Float32Array(count);
    this.shown = new Uint8Array(count);
    this.px = new Float32Array(count); this.pd = new Float32Array(count);
    this.ox = new Float32Array(count); this.od = new Float32Array(count);
    this.vx = new Float32Array(count); this.vd = new Float32Array(count);
    this.next = new Int32Array(count);
    this.occupied = new Int32Array(Math.min(count, this.head.length));
  }

  step(n: number, xs: Float32Array, ds: Float32Array, alive: Uint8Array): void {
    const { x, d, vis, shown, px, pd, ox, od, vx, vd, head, next } = this;
    // 1) 그린 몸의 걸음은 제 몬스터의 걸음(+ 제 몬스터 쪽으로 조금 당김)을 부드럽게 따라간다
    for (let j = 0; j < n; j++) {
      if (!alive[j]) { shown[j] = 0; continue; }
      if (shown[j] && !this.first) {
        const ex = xs[j] - x[j], ed = ds[j] - d[j];
        // 병목에서 밀려난 경우에만 더 빨리 따라잡고, 평소에는 기존 보간을 유지한다.
        const pull = PULL + .14 * Math.min(1, Math.max(0, (ex*ex + ed*ed) / (BODY*BODY) - 5) / 5);
        const tx = xs[j] - px[j] + ex * pull, td = ds[j] - pd[j] + ed * pull;
        vx[j] += (tx - vx[j]) * SMOOTH; vd[j] += (td - vd[j]) * SMOOTH;
        // 걷는 동작은 제 몬스터의 실제 걸음으로 정한다(밀려 미끄러지는 것은 걸음이 아니다)
        this.pace[j] += (Math.min(1, Math.hypot(xs[j] - px[j], ds[j] - pd[j]) / STRIDE) - this.pace[j]) * SMOOTH;
        x[j] += vx[j]; d[j] += vd[j];
      } else if (!shown[j]) {
        // 맵에 막 들어온 마리는 제 자리에서 서서히 나타난다
        shown[j] = 1; x[j] = xs[j]; d[j] = ds[j]; vx[j] = vd[j] = 0; this.pace[j] = 0;
      }
      px[j] = xs[j]; pd[j] = ds[j];
    }
    // 배치 중에는 시뮬레이션이 멈춰 있다. 처음부터 서 있던 무리는 온전히 보인다.
    if (this.first) {
      vis.set(shown);
      this.first = false;
    }
    // 2) 그린 몸을 칸에 나눠 담는다
    head.fill(-1);
    for (let j = 0; j < n; j++) {
      if (!shown[j]) continue;
      const c = cellOf(x[j], d[j]);
      next[j] = head[c]; head[c] = j;
      ox[j] = x[j]; od[j] = d[j];
    }
    // 3) 겹친 짝을 밀어낸다: 칸마다 같은 칸과 앞쪽 이웃 네 칸만 보아 한 짝을 한 번씩.
    //    한 칸에 몰려도 느려지지 않게 칸마다 앞의 MANY마리만 본다.
    const B2 = BODY * BODY, H = head.length;
    // 좁아진 간격을 두 번에 나눠 풀어 뒤로 튀지 않게 한다. 두 번째는 빈 칸을 건너뛴다.
    let used = 0;
    for (let pass = 0; pass < PASSES; pass++) {
      const limit = pass === 0 ? H : used;
      for (let i = 0; i < limit; i++) {
        const c = pass === 0 ? i : this.occupied[i];
        if (head[c] < 0) continue;
        if (pass === 0) this.occupied[used++] = c;
        let ka = 0;
        for (let a = head[c]; a >= 0 && ka < MANY; a = next[a], ka++) {
          const ax = x[a], ad = d[a];
          let mx = 0, md = 0;
          for (let k = -1; k < 4; k++) {
            const q = k < 0 ? c : c + AHEAD[k];
            if (q >= H) continue;
            let kb = 0;
            for (let b = k < 0 ? next[a] : head[q]; b >= 0 && kb < MANY; b = next[b], kb++) {
              let gx = x[b] - ax, gd = d[b] - ad;
              const r2 = gx * gx + gd * gd;
              if (r2 >= B2) continue;
              let r = Math.sqrt(r2);
              if (r < 1e-4) { const t = (a * 12.9898 + b * 78.233) % 6.283; gx = Math.cos(t); gd = Math.sin(t); r = 0; }
              else { gx /= r; gd /= r; }
              // 겹친 두 몸을 반씩 떼어 놓는다
              const push = (BODY - r) * .5 * RELAX;
              mx -= gx * push; md -= gd * push;
              x[b] += gx * push; d[b] += gd * push;
            }
          }
          x[a] = ax + mx; d[a] = ad + md;
        }
      }
    }
    // 밀려서 벽 속으로 들어간 몸은 밀리기 전 자리로
    for (let j = 0; j < n; j++) {
      if (!shown[j]) continue;
      if (this.solid(x[j], d[j]) && !this.solid(ox[j], od[j])) { x[j] = ox[j]; d[j] = od[j]; }
      vx[j] += (x[j] - ox[j]) * CARRY; vd[j] += (d[j] - od[j]) * CARRY;
    }
    for (let j = 0; j < n; j++) vis[j] = shown[j] ? Math.min(1, vis[j] + FADE) : Math.max(0, vis[j] - FADE);
  }
}
