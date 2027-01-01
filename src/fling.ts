// 맞은 몬스터의 움직임(순수 계산, three 없음, 단위 테스트 대상).
// 처치된 몸: 맞는 순간 멈칫했다가 직업마다 다르게 날아간다. 카메라가 기술을 쫓는 동안에는 기술에 실려 함께 가다가 뒤처진다
// (제자리에서 튕기면 초속 100m가 넘는 카메라가 0.1초 만에 지나쳐 아무것도 보이지 않는다).
// 살아 있는 무리: 기술이 스친 바람과 폭발에 들썩인다. 저마다의 시계 없이 바람의 자리와 시각만으로 계산한다.
import type { ShotClass } from './sim/types';

/** 맞은 모양: 베임(얼음), 감전, 그을림, 합동기에 휩쓸림, 고양이에게 차임. 순서는 셰이더의 번호다. 성직자는 공격하지 않는다. */
export const FLING_KINDS = ['slice', 'shock', 'char', 'swept', 'paw'] as const;
export type FlingKind = typeof FLING_KINDS[number];
export const flingKind = (by: ShotClass | 'defense' | 'cat'): FlingKind =>
  by === 'cat' ? 'paw' : by === 'sword' ? 'slice' : by === 'archer' ? 'shock' : by === 'union' ? 'swept' : 'char';

/** 이보다 빠르게 움직이는 초점은 기술을 쫓는 카메라다(m/s). 마당을 걷는 용사에게는 몸이 실려 가지 않는다. */
export const RIDE_SPEED = 25;
/** 검사의 힘이 이만큼 자라면 몸이 두 조각으로 갈라진다. */
export const SPLIT_FROM = .2;
const GRAVITY = 24;
/** 실려 가던 몸이 카메라보다 뒤처지는 빠르기(m/s): 처음 값과 1초마다 느는 값 */
const LAG = [10, 62] as const;

interface Style {
  /** 맞고 굳는 시간(초), 솟는 속도, 옆으로 벌어지는 속도, 앞으로 밀리는 속도(m/s): [노드가 없을 때, 다 자랐을 때] */
  freeze: number; up: readonly [number, number]; out: readonly [number, number]; push: readonly [number, number];
  /** 도는 빠르기(바퀴/초), 기술에 실려 가던 힘이 빠지는 빠르기(1/초), 중력 배율, 사는 시간(초) */
  spin: number; drag: number; fall: number; life: number;
}
export const FLING: Record<FlingKind, Style> = {
  slice: { freeze: .06, up: [7, 9.5], out: [.7, 1.5], push: [5.5, 9], spin: 1.15, drag: 1.5, fall: 1, life: .95 },
  shock: { freeze: .11, up: [5.6, 7.5], out: [.6, 1.3], push: [6, 11], spin: 1.5, drag: 1.05, fall: .9, life: .95 },
  char: { freeze: .04, up: [8.5, 14], out: [3, 7], push: [1.5, 3], spin: 1.7, drag: 1.7, fall: 1, life: 1.1 },
  paw: { freeze: .16, up: [9, 13], out: [5, 11], push: [4, 9], spin: .9, drag: .9, fall: .55, life: 1.15 },
  swept: { freeze: .03, up: [9, 14], out: [6, 12], push: [6, 12], spin: 2.1, drag: 1.1, fall: .85, life: 1 },
};

/** 유물이 물들인 몸: 천둥 노랑, 심연 보라, 서리 얼음. 차례가 fling-bodies.ts의 색 차례다. */
export type RelicDye = 'volt' | 'abyss' | 'frost';
export const RELIC_DYES: readonly RelicDye[] = ['volt', 'abyss', 'frost'];

export interface Fling {
  dye?: RelicDye;
  kind: FlingKind; type: string;
  /** 몸 가운데의 세계 자리와 높이(m), 속도(m/s) */
  x: number; y: number; h: number; vx: number; vy: number; vh: number;
  /** 몸이 보던 쪽(집 쪽 방위), 도는 축(화면 좌표)과 지금 각·각속도 */
  yaw: number; ax: number; ay: number; az: number; angle: number; spin: number;
  t: number; life: number; freeze: number; drag: number; fall: number;
  /** 몸의 키(m), 화면에서 읽히게 부풀리는 배율의 끝값, 세기 0..1, 저마다의 난수 0..1 */
  height: number; swell: number; zeal: number; seed: number;
  /** 갈라진 조각: 0은 온몸, ±1은 자른 면의 양쪽. 자른 면의 기울기(라디안) */
  /** 카메라가 물러난 만큼 키운 배율, 멀리서 맞은 몸이 맞자마자 기술 앞까지 끌려오는 거리(m) */
  big: number; reach: number;
  half: number; cut: number;
  bounces: number; squash: number; heavy: boolean; riding: boolean;
  /** 카메라 곁을 스쳐 지나가는 몸: 렌즈에서 옆으로(+오른쪽)·위로 비켜 가는 거리(m)와 거기 닿는 시각(초) */
  pass?: { side: number; rise: number; seconds: number };
}
/** 카메라로 날아오는 몸을 고르는 간격(초): 노드가 자라면 잦아진다. */
export const passGap = (zeal: number): number => .5 - .3 * clamp01(zeal);
/** 카메라까지 온 몫 0..1. 멈칫한 뒤 점점 빨라진다. */
export function passShare(f: Fling): number {
  const k = clamp01((f.t - f.freeze) / Math.max(.01, (f.pass?.seconds ?? 1) - f.freeze));
  return k * (.5 + .5 * k);
}
/** 한 바퀴를 돌고 얼굴을 보이며 스쳐 간다. */
export function passTurn(f: Fling): number {
  const k = clamp01((f.t - f.freeze) / Math.max(.01, (f.pass?.seconds ?? 1) - f.freeze) / .78);
  return Math.PI * 2 * k * (2 - k);
}

export interface FlingInit {
  kind: FlingKind; type: string; x: number; y: number; h?: number; height: number;
  /** 기술이 나아가던 방위, 기술의 축에서 벗어난 쪽(-1..1) 또는 폭심에서 밀어내는 방위 */
  bearing: number; lateral: number; away?: number;
  yaw: number; zeal: number; seed: number; heavy?: boolean; riding?: boolean;
  /** 카메라에서 멀수록 더 높이 크게 난다(1..4): 먼 몸도 지평선 위로 튀어 올라 보인다 */
  lift?: number;
  big?: number; reach?: number;
  /** 카메라 곁으로 날아올 쪽(-1 왼쪽, 1 오른쪽) */
  pass?: -1 | 1;
}

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
/** seed에서 뽑는 두 번째, 세 번째 난수 */
const roll = (seed: number, n: number): number => { const v = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };

/** 처치된 몬스터 하나가 날아가는 몸(검사가 자랐으면 두 조각). */
export function launchFling(o: FlingInit): Fling[] {
  const s = FLING[o.kind], z = clamp01(o.zeal), lift = o.heavy ? 1 : o.lift ?? 1, heavy = !!o.heavy, r1 = roll(o.seed, 1), r2 = roll(o.seed, 2), r3 = roll(o.seed, 3);
  // 큰 몸은 낮고 느리게 뜨지만 몸집만큼은 떠야 넘어가는 것이 보인다
  const mass = heavy ? .62 : 1 / Math.sqrt(Math.max(.8, Math.min(2.6, o.height / 1.5)));
  const side = Math.abs(o.lateral) > .08 ? Math.sign(o.lateral) : r1 < .5 ? -1 : 1;
  const fx = Math.sin(o.bearing), fy = Math.cos(o.bearing), sx = fy, sy = -fx;
  const out = lerp(...s.out, z) * (.55 + .9 * r2) * mass * (o.kind === 'slice' || o.kind === 'shock' ? 1 : lift), push = lerp(...s.push, z) * (.7 + .6 * r3) * mass;
  let vx = fx * push + sx * side * out, vy = fy * push + sy * side * out;
  if (o.away !== undefined) { const v = Math.hypot(out, push); vx = Math.sin(o.away) * v; vy = Math.cos(o.away) * v; }
  const vh = lerp(...s.up, z) * (.8 + .4 * r1) * (heavy ? .95 : .55 + .45 * mass) * lift + (heavy ? 2 : 0);
  // 날아가는 쪽으로 뒤로 재주를 넘는다. 화살에 맞으면 화살의 축을 따라 돈다. 화면 좌표: x = 동, z = -북
  const speed = Math.max(.01, Math.hypot(vx, vy)), spinSign = o.kind === 'shock' ? side : 1;
  let ax = vy / speed, az = vx / speed;
  if (o.kind === 'shock') { ax = fx; az = -fy; }
  const big = o.big ?? 1, wobble = .35 * (r3 - .5), len = Math.hypot(ax, wobble, az), body: Fling = {
    kind: o.kind, type: o.type, x: o.x, y: o.y, h: (o.h ?? 0) + o.height * big * .5, vx, vy, vh,
    yaw: o.yaw, ax: -ax / len, ay: wobble / len, az: -az / len, angle: 0,
    spin: s.spin * Math.PI * 2 * (.75 + .5 * r2) * (heavy ? .42 : mass) * spinSign,
    t: 0, life: s.life * (heavy ? 1.55 : o.riding ? .85 : 1), freeze: s.freeze * (heavy ? 2.4 : 1), drag: s.drag, fall: s.fall * lift,
    height: o.height, swell: heavy || o.kind === 'swept' || o.kind === 'paw' ? 1 : o.pass ? 1.2 + .3 * z : o.riding ? (1.2 + .3 * z) * (.6 + .4 * lift) : (1.04 + .12 * z) * Math.max(1, .45 + .32 * lift), zeal: z, seed: o.seed,
    big, reach: o.reach ?? 0,
    half: 0, cut: (r1 < .5 ? -1 : 1) * (.3 + .55 * r2), bounces: 0, squash: 0, heavy, riding: !!o.riding,
  };
  if (o.pass) {
    // 노드가 없을 때는 멀찍이 비켜 가고, 자랄수록 화면을 스칠 만큼 가까이 지난다
    body.pass = { side: o.pass * (lerp(6.5, 3.5, z) * (.9 + .35 * r2) + Math.max(0, o.height - 1.6) * .8), rise: lerp(-.6, -.2, z) + 1.6 * (r3 - .4), seconds: (lerp(.6, .48, z) + .1 * r1) * (heavy ? 1.7 : 1) };
    body.life = body.pass.seconds + .04;
  }
  if (o.kind !== 'slice' || z < SPLIT_FROM) return [body];
  // 두 조각은 자른 면에 수직으로 미끄러지며 벌어진다
  const gap = 1.6 + 2.6 * z;
  return [1, -1].map(half => ({
    ...body, half, vh: body.vh + half * gap * .8, vx: body.vx + sx * half * Math.sign(body.cut) * gap * -.3, vy: body.vy + sy * half * Math.sign(body.cut) * gap * -.3,
    spin: body.spin * (half > 0 ? .75 : -.4),
    // 갈라진 두 쪽은 카메라의 양옆으로 갈라져 지나간다
    pass: body.pass && { ...body.pass, side: Math.abs(body.pass.side) * half, rise: body.pass.rise + .5 * half },
  }));
}

/** dx, dy: 이번 프레임에 카메라의 초점이 간 거리. 땅에 부딪힌 순간이면 그 세기(m/s)를, 아니면 0을 돌려준다. */
export function stepFling(f: Fling, dt: number, dx = 0, dy = 0): number {
  f.t += dt;
  const loose = f.t - f.freeze;
  if (f.riding && !f.pass) {
    // 아무리 빠른 기술이라도 몸은 정해진 빠르기로만 뒤처진다: 카메라 곁을 지나갈 때까지 눈에 머문다
    const step = Math.hypot(dx, dy), t = Math.max(0, loose), lag = (LAG[0] + LAG[1] * t) * dt;
    const ride = step > 0 ? Math.max(Math.exp(-t * f.drag), 1 - lag / step) : 0;
    // 먼 몸은 땅에서 뒤로 끌리지 않을 만큼만 당겨 온다
    const pull = f.reach > 0 && step > 0 ? Math.min(f.reach * (1 - Math.exp(-dt * 11)), step * ride) : 0, k = ride - (step > 0 ? pull / step : 0);
    f.reach -= pull;
    f.x += dx * k; f.y += dy * k;
  }
  f.squash *= Math.exp(-dt * 13);
  if (f.pass) return 0;
  if (loose <= 0) return 0;
  const step = Math.min(dt, loose), slow = Math.exp(-step * .8);
  f.vx *= slow; f.vy *= slow;
  f.x += f.vx * step; f.y += f.vy * step;
  f.h += f.vh * step - .5 * GRAVITY * f.fall * step * step;
  f.vh -= GRAVITY * f.fall * step;
  f.angle += f.spin * step;
  const floor = f.height * f.big * .3;
  if (f.h > floor || f.vh >= 0) return 0;
  const hit = -f.vh;
  f.h = floor;
  f.bounces++;
  f.vh = hit * (f.heavy ? .26 : .46); f.vx *= .62; f.vy *= .62; f.spin *= .55; f.squash = Math.min(1, hit / 11);
  return hit;
}

/** 몸의 크기 배율: 맞는 순간 납작하게 눌렸다가(0.7) 날아가며 읽히는 크기로 부풀고, 끝에서 사라진다. */
export function flingSize(f: Fling): number {
  const grow = clamp01((f.t - f.freeze) / .14), end = f.pass ? 1 : clamp01((f.life - f.t) / .12);
  return f.big * lerp(1, f.swell, grow * (2 - grow)) * end * (2 - end);
}

// ── 살아 있는 무리의 들썩임 ───────────────────────────────────────

/** 지나간 기술의 바람. d: 지금(끝났으면 끝난) 거리, at: 그 순간부터 지난 초, speed: 화면에서 나아가는 빠르기(m/s) */
export interface Wind {
  /** 지금까지 흐른 초와, 앞머리가 언제([1]) 어디까지([0]) 왔는지 */
  age?: number; trail?: [number, number][]; ox: number; oy: number; bearing: number; /** bearing의 sin·cos */ sin: number; cos: number; d: number; x: number; halfWidth: number; speed: number; since: number; zeal: number; cls: ShotClass; id: number; alive: boolean }
/** 폭발의 바람. t: 터진 뒤 흐른 초 */
export interface Blast { x: number; y: number; radius: number; t: number; zeal: number }
/** 한 몬스터의 들썩임. (dx, dy): 밀려나는 쪽, push: 밀려난 거리, tilt: 그쪽으로 기운 각, squash: 눌린 정도(-는 늘어남) */
export interface Flinch { on: boolean; hop: number; push: number; tilt: number; squash: number; dx: number; dy: number }

/** 바람이 닿는 폭(m), 들썩임이 끝나는 시간(초), 기술이 오는 것을 알아채는 거리(m) */
const GUST_REACH = [3.5, 9] as const, GUST_SECONDS = 1.5, ALARM = 24, BLAST_SPEED = 48, ALARM_SECONDS = .35;
export const newFlinch = (): Flinch => ({ on: false, hop: 0, push: 0, tilt: 0, squash: 0, dx: 0, dy: 1 });

/** 세기 a로 t초 전에 바람을 맞은 몸: 튀어 올랐다가 떨어져 한 번 눌리고 제자리로 돌아온다. */
function toss(out: Flinch, a: number, t: number, seed: number, zeal: number, dx: number, dy: number): void {
  const air = .34 + .2 * a + .08 * seed, k = t / air, size = a * (.55 + .45 * zeal);
  if (size <= out.push || k < 0) return;
  out.on = true; out.dx = dx; out.dy = dy;
  const height = (.5 + 1.9 * zeal) * a * (.7 + .6 * seed);
  if (k < 1) {
    out.hop = 4 * height * k * (1 - k);
    // 센 바람은 한 바퀴 굴린다
    out.tilt = a > .62 && zeal > .3 && seed > .35 ? Math.PI * 2 * k * k * (3 - 2 * k) : .7 * size * Math.sin(Math.PI * k);
    out.push = 1.5 * size * Math.min(1, k * 1.4); out.squash = -.16 * size * Math.sin(Math.PI * k);
  } else {
    const rest = (t - air) / (GUST_SECONDS - air), wob = Math.exp(-rest * 5);
    out.hop = 0; out.squash = .34 * size * wob * Math.cos(rest * 17); out.tilt = .26 * size * wob * Math.sin(rest * 21);
    out.push = 1.5 * size * (1 - rest * rest * (3 - 2 * rest));
  }
}

/** 앞머리가 along을 지난 뒤 흐른 초. 기술이 빨라지거나 느려져도 들썩임은 제 속도로 흐른다 */
function pastOf(w: Wind, along: number): number {
  const trail = w.trail;
  if (!trail || trail.length < 2) return (w.d - along) / Math.max(1, w.speed) + w.since;
  let lo = 0, hi = trail.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (trail[mid][0] < along) lo = mid + 1; else hi = mid; }
  const [bd, bt] = trail[lo], age = w.age ?? 0;
  if (!lo) return age - bt;
  const [ad, at] = trail[lo - 1];
  return age - (bd > ad ? at + (bt - at) * Math.max(0, Math.min(1, (along - ad) / (bd - ad))) : bt);
}

export function flinchAt(wx: number, wy: number, seed: number, winds: readonly Wind[], blasts: readonly Blast[], out: Flinch): Flinch {
  out.on = false; out.hop = out.push = out.tilt = out.squash = 0;
  for (const w of winds) {
    const rx = wx - w.ox, ry = wy - w.oy, s = w.sin, c = w.cos, along = rx * s + ry * c, lane = rx * c - ry * s - w.x;
    const reach = lerp(...GUST_REACH, w.zeal), beyond = Math.max(0, Math.abs(lane) - w.halfWidth), side = lane < 0 ? -1 : 1;
    if (beyond > reach || along < 0) continue;
    const a = 1 - beyond / reach, t = along > w.d ? 0 : pastOf(w, along);
    if (along > w.d) {
      // 닥쳐오는 기술 앞에서 움찔 물러선다. 이미 끝난 기술은 거기까지 오지 않는다
      const near = 1 - (along - w.d) / Math.min(ALARM, Math.max(4, w.speed * ALARM_SECONDS));
      if (!w.alive || near <= 0) continue;
      const fear = near * (.4 + .6 * a) * (.6 + .4 * w.zeal);
      if (fear * .3 <= out.push) continue;
      out.on = true; out.dx = s; out.dy = c;
      out.push = .3 * fear; out.tilt = .3 * fear; out.squash = .16 * fear; out.hop = .16 * fear * Math.abs(Math.sin((along - w.d) * .9 + seed * 6));
    } else if (t < GUST_SECONDS) toss(out, a, t, seed, w.zeal, s * .94 + c * side * .34, c * .94 - s * side * .34);      // 기술이 가던 쪽으로 밀리고, 옆으로는 조금만 벌어진다
  }
  for (const b of blasts) {
    const dx = wx - b.x, dy = wy - b.y, dist = Math.hypot(dx, dy), reach = b.radius * 1.3 + 5 + 5 * b.zeal;
    if (dist > b.radius + reach) continue;
    const t = b.t - dist / BLAST_SPEED;
    if (t >= 0 && t < GUST_SECONDS) toss(out, 1 - Math.max(0, dist - b.radius) / reach, t, seed, b.zeal, dist > .01 ? dx / dist : 0, dist > .01 ? dy / dist : 1);
  }
  return out;
}

/** 바람의 시계를 흘리고 잠잠해진 것을 버린다. 끝난 기술은 그 자리에 멈춘 채 지난 시간만 는다. */
export function ageGusts(winds: Wind[], blasts: Blast[], dt: number): void {
  for (let i = winds.length - 1; i >= 0; i--) { const w = winds[i]; w.age = (w.age ?? 0) + dt; if (!w.alive && (w.since += dt) > GUST_SECONDS) winds.splice(i, 1); }
  for (let i = blasts.length - 1; i >= 0; i--) if ((blasts[i].t += dt) > GUST_SECONDS + 1) blasts.splice(i, 1);
}
