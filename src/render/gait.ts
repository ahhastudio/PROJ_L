// 마당을 걷는 몸: 자리·바라보는 쪽·속도(순수 계산). 몸은 가는 쪽을 보고, 발걸음은 실제 속도에 맞춘다.

/** 걷기 클립을 배속 1로 돌릴 때 발이 땅을 미는 속도(m/s, 재어 본 값). */
const CLIP_SPEED = 0.9;
const MAX_STRIDE = 1.6;
/** 이보다 빠르면 걷는 중(m/s). */
const WALK_MIN = 0.2;
/** 서 있을 때 조준이 몸에서 이만큼 벗어나야 돌아선다(라디안). */
const TURN_AT = 0.7;
/** 대형이 조준을 따라 도는 문턱. */
const FOLLOW_AT = Math.PI / 6;
const TURN_RATE = 12;
const SEEK_SPEED = 4.2;
const ACCEL = 12;
/** 동료가 걷기 시작하는 거리와 다 왔다고 보는 거리(m). */
const SEEK_START = 0.35;
const SEEK_STOP = 0.06;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k: number, dt: number): number => 1 - Math.exp(-k * dt);

export class Walker {
  x = 0;
  y = 0;
  /** 바라보는 방위(라디안, 0 = 북, 시계 방향) */
  facing = 0;
  speed = 0;
  private seeking = false;
  private turning = false;

  get walking(): boolean { return this.speed > WALK_MIN; }

  teleport(x: number, y: number, facing: number): void {
    this.x = x;
    this.y = y;
    this.facing = facing;
    this.speed = 0;
    this.seeking = this.turning = false;
  }

  /** 밖에서 정한 자리 (x, y)로 옮긴다. ready(차지·조준 중)면 aim을 바로 보고, 아니면 걷는 쪽을 본다. */
  drive(x: number, y: number, aim: number, ready: boolean, dt: number): void {
    if (dt <= 0) return;
    const dx = x - this.x, dy = y - this.y;
    this.x = x;
    this.y = y;
    const v = Math.hypot(dx, dy) / dt;
    this.speed += (v - this.speed) * ease(ACCEL * 1.5, dt);
    if (v > WALK_MIN && !ready) { this.turning = false; this.turn(Math.atan2(dx, dy), dt); return; }
    const off = Math.abs(wrap(aim - this.facing));
    if (off > TURN_AT || ready) this.turning = true;
    else if (off < 0.03) this.turning = false;
    if (this.turning) this.turn(aim, dt);
  }

  /** 제 발로 (tx, ty)까지 걸어간다. 도착하면 aim을 본다. fit: 갈 수 있는 자리로 가두기. */
  seek(tx: number, ty: number, aim: number, dt: number, fit: (x: number, y: number) => { wx: number; wy: number }, speed = SEEK_SPEED): void {
    if (dt <= 0) return;
    const dx = tx - this.x, dy = ty - this.y, dist = Math.hypot(dx, dy);
    if (dist > SEEK_START) this.seeking = true;
    else if (dist < SEEK_STOP) this.seeking = false;
    const want = this.seeking ? Math.min(speed, dist * 6) : 0;
    this.speed += (want - this.speed) * ease(ACCEL, dt);
    if (!this.seeking) { this.turn(aim, dt); return; }
    const step = Math.min(dist, this.speed * dt);
    let p = fit(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
    // 집에 막혔으면 가까운 쪽으로 돌아간다
    if (dist > SEEK_START && dist - Math.hypot(tx - p.wx, ty - p.wy) < step * 0.5) {
      const r = Math.hypot(this.x, this.y) || 1;
      const side = this.x * ty - this.y * tx >= 0 ? 1 : -1;
      const a = (side * step) / r;
      p = fit(this.x * Math.cos(a) - this.y * Math.sin(a), this.x * Math.sin(a) + this.y * Math.cos(a));
    }
    const mx = p.wx - this.x, my = p.wy - this.y;
    this.x = p.wx;
    this.y = p.wy;
    if (this.walking && Math.hypot(mx, my) > 1e-6) this.turn(Math.atan2(mx, my), dt);
  }

  private turn(to: number, dt: number): void {
    this.facing += wrap(to - this.facing) * ease(TURN_RATE, dt);
  }
}

/** 동료 대형의 방위: 서서 조금 둘러보는 동안은 그대로 둔다. */
export function followBearing(now: number, aim: number, moving: boolean): number {
  return moving || Math.abs(wrap(aim - now)) > FOLLOW_AT ? aim : now;
}

/** 속도 v(m/s)로 갈 때 걷기 클립의 배속과 다리 벌림 배율. 둘을 곱하면 발이 땅에 붙는다. */
export function walkClip(v: number, clipSpeed = CLIP_SPEED): { rate: number; stride: number } {
  const stride = Math.min(MAX_STRIDE, Math.max(1, Math.sqrt(v / clipSpeed)));
  return { rate: Math.max(0.2, v / (clipSpeed * stride)), stride };
}

/** Running_A 한 주기에서 좌우 발바닥이 내려오는 시점. 발소리의 강세는 시작 약 20ms 뒤에 온다. */
export function crossedFootfall(before: number, after: number): boolean {
  const left = .21, right = .74;
  if (after < before) return before < right || after >= left;
  return (before < left && after >= left) || (before < right && after >= right);
}
