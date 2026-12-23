// 2·3인 합동기의 신수 등장(순수 계산): 기술의 빛에서 신수가 하나씩 렌즈로 덮쳐 와 얼굴을 채우고, 카메라 곁을 스쳐 앞질러 나간다.
// 카메라는 끊지 않는다. 앞장서 달리며 뒤를 보고 모든 신수를 날아가는 방향 그대로 맞은 뒤, 마지막 신수가 스쳐 가면 한 번에 뒤로 휘돈다. 앞은 -z, 오른쪽은 +x, 높이는 기술의 가운데에서 잰다(m).
// 모든 때는 신수 박자(beast-phase.ts, TEAM_RATE배)로 잰다.
import { guardianEyes, guardianGrowth, guardianPivot, guardianSize } from './guardian-size';
import type { ClassId } from './sim/types';

/** 신수가 하나씩 빛에서 튀어나오는 간격. */
export const RUSH_GAP = .74;
/** 튀어나온 뒤 얼굴이 렌즈에 가장 가까이 닿는 때. */
export const RUSH_HIT = .36;
/** 렌즈 곁을 스치기 시작해 제 줄로 들어서기까지. 먼저 나온 신수는 카메라 앞쪽에서 달리다가 마지막 신수와 함께 줄에 들어선다. */
export const PASS_FROM = .56;
const PASS_TO = .92, LANE_FROM = .72, LANE_TO = 1.2;

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const ramp = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export interface Point { x: number; y: number; z: number; }

/**
 * 신수마다의 길(다 자란 몸 기준). reach: 몸 가운데에서 코끝까지(m), gap: 가장 가까울 때 코끝과 렌즈 사이(m), face: 가장 가까울 때 눈이 렌즈보다 높은 정도,
 * arc: 날아오는 동안 솟는 높이, nose: 처음과 마지막의 고개(라디안, +가 위), turn: 렌즈에 비스듬히 선 각,
 * past: 렌즈 곁을 스칠 때 오른쪽·위로 비키는 거리, bank: 스치며 기우는 각, spin: 튀어나오며 도는 바퀴.
 */
interface Path { reach: number; gap: number; face: number; arc: number; nose: readonly [number, number]; turn: number; past: readonly [number, number]; bank: number; spin: number; }
const PATHS: Record<ClassId, Path> = {
  // 땅을 박차고 낮게 덮친다
  sword: { reach: 4.1, gap: 2.5, face: .21, arc: 1.4, nose: [.3, -.24], turn: .56, past: [3.3, -.5], bank: -.2, spin: 0 },
  // 솟구쳤다가 위에서 휘감아 내려온다
  archer: { reach: 7.6, gap: 2.8, face: .28, arc: 4.6, nose: [.5, -.16], turn: -.42, past: [2.8, 2.7], bank: .5, spin: 1 },
  // 접은 날개를 렌즈 앞에서 활짝 펴고 위로 쓸고 지나간다
  mage: { reach: 4.6, gap: 2.5, face: .3, arc: 2.2, nose: [.3, -.16], turn: .5, past: [2.4, 3.1], bank: -.7, spin: 0 },
  // 등딱지째 돌며 날아와 땅을 울리며 멈춰 선다
  priest: { reach: 4.4, gap: 3, face: .1, arc: 3.4, nose: [0, .06], turn: -.3, past: [4, -.3], bank: .12, spin: 1 },
};

/** 튀어나온 뒤 u에서 신수가 있는 자리와 자세. */
export interface Rush extends Point {
  /** 렌즈 쪽으로 튼 정도: 바라보는 방향(라디안, 0이면 진행 방향)·고개·기울기. */
  yaw: number; pitch: number; roll: number;
  /** 몸의 크기 배율과 진행 방향으로 늘어난 배율. */
  size: number; stretch: number;
  /** 1이면 이 길 위, 0이면 함께 달리는 제 줄. */
  hold: number;
  /** 빛에서 몸이 맺히는 정도 1(빛)..0(온몸), 두른 기운의 세기 0..1. */
  melt: number; energy: number;
}

/** 함께 달릴 때와 렌즈를 덮칠 때의 몸 배율. 어린 신수는 조금 더 키워, 멀리서도 알아보되 자랄수록 커지는 차이는 남긴다. */
export const rushScale = (level: number): number => 1.25 * (1.45 - .45 * guardianGrowth(level));
/** 렌즈가 올려다보는 기울기. */
const TILT = .13;
/** 빛의 한가운데. */
export const RUSH_CORE: Point = { x: 0, y: .5, z: 0 };

/** 다 자란 신수에 대한, 렌즈 앞에서 두는 거리의 비율. */
export const rushClose = (cls: ClassId, level: number): number => .7 + .3 * guardianSize(cls, level).size * rushScale(level) / 1.25;
/** 어린 신수는 떠 있다: 몸의 기준점에서 발끝까지의 높이(m). */
export const rushFeet = (cls: ClassId, level: number): number => guardianPivot(cls) * (1 - guardianSize(cls, level).size) * rushScale(level);

/**
 * eye: 렌즈를 덮칠 때의 카메라 자리(스치기 시작한 뒤에는 그때 자리에 멈춰 둔다: 카메라가 휘돌아도 신수는 날아가던 방향으로 곧게 나아간다),
 * i: 몇 번째로 나오는가, count: 모두 몇 마리인가. 나오기 전이면 null.
 */
export function guardianRush(cls: ClassId, seconds: number, i: number, count: number, eye: Point, level = 5): Rush | null {
  const u = seconds - i * RUSH_GAP, final = seconds - (count - 1) * RUSH_GAP;
  if (u < 0) return null;
  // 어린 신수는 몸이 작은 만큼 렌즈에 더 바싹 다가온다. 그래도 자랄수록 화면을 크게 채운다.
  const p = PATHS[cls], c = RUSH_CORE, body = guardianSize(cls, level), scale = rushScale(level), nigh = rushClose(cls, level), reach = p.reach * body.length * scale / 1.25;
  const dx = c.x - eye.x, dz = c.z - eye.z, flat = Math.max(1e-3, Math.hypot(dx, dz)), fx = dx / flat, fz = dz / flat;
  // 확 튀어나와 렌즈 앞에서 잠깐 버티며 조금씩 더 파고든다
  const burst = 1 - (1 - clamp01(u / RUSH_HIT)) ** 2.6, creep = 1.2 * nigh * ramp(RUSH_HIT * .6, PASS_FROM + .1, u);
  const near = reach + p.gap * nigh - creep, from = flat + reach * .75;
  // 먼저 옆으로 비키고 나서 앞으로 나아간다: 머리가 렌즈를 뚫고 지나가지 않는다
  const depth = mix(from, near, burst), pass = ramp(PASS_FROM + .05, PASS_TO, u), dodge = ramp(PASS_FROM - .05, PASS_FROM + .17, u);
  // 몸집과 거리가 달라도 눈이 언제나 렌즈가 보는 줄 위에 온다
  const eyes = guardianEyes(cls, level), bow = p.nose[1], up = (eyes.up * Math.cos(bow) + eyes.ahead * Math.sin(bow)) * scale;
  const low = eye.y + TILT * (near + creep * .4 - eyes.ahead * scale) + p.face * body.size * scale / 1.25 - up;
  // 렌즈 정면 → 화면 오른쪽으로 비켜 스치고, 그대로 카메라를 앞질러 나간다
  const ahead = mix(depth, 1.2 * nigh, pass) - 6 * ramp(PASS_FROM + .15, PASS_TO + .3, u), right = p.past[0] * nigh * dodge;
  const arc = p.arc * Math.sin(Math.PI * clamp01(u / (RUSH_HIT * 1.05)) ** .8);
  // 비스듬히 튼 만큼 몸을 반대로 비켜 얼굴이 렌즈 한가운데에 오게 한다
  const turn = p.turn * (1 - .55 * burst), aside = right - reach * .8 * Math.sin(turn) * (1 - dodge);
  const y = mix(mix(c.y, low, burst) + arc, low + p.past[1] * nigh, dodge);
  const face = Math.atan2(fx, fz), turned = ramp(PASS_FROM - .06, PASS_TO, u);
  const spin = p.spin * Math.PI * 2 * (1 - burst) ** 1.4;
  return {
    x: eye.x + fx * ahead - fz * aside, y, z: eye.z + fz * ahead + fx * aside,
    yaw: (face + turn) * (1 - turned) + (cls === 'priest' ? spin : 0),
    pitch: mix(mix(p.nose[0], p.nose[1], burst), 0, turned),
    roll: (cls === 'archer' ? spin : 0) + p.bank * Math.sin(Math.PI * ramp(PASS_FROM - .08, LANE_TO, u)) + .3 * Math.sign(p.turn) * (1 - burst),
    size: mix(.3, 1, ramp(0, .2, u)), stretch: 1 + .45 * (1 - burst) + .18 * Math.sin(Math.PI * pass),
    hold: 1 - ramp(LANE_FROM, LANE_TO, final), melt: 1 - ramp(.02, .22, u), energy: ramp(.03, .16, u),
  };
}

/** 카메라가 신수마다 얼굴을 맞는 방향(π의 몇 배, 0이면 바로 앞, 1이면 바로 뒤). 날아가는 방향에서 벗어나지 않게 바로 앞에서 조금씩만 흐른다. */
const AIMS: Record<number, readonly number[]> = { 1: [.06], 2: [-.06, .07], 3: [-.09, 0, .08] };

/** 등장하는 동안의 카메라: 도는 각(라디안), 거리, 높이, 바라보는 높이, 화각에 더하는 각(도), 기울기, 뒤로 돌아간 정도 0..1. settled: 추적 구도에 닿는 때. */
export function rushOrbit(seconds: number, count: number, end: number, settled: number): { angle: number; dist: number; up: number; lookY: number; fov: number; roll: number; swing: number } {
  const n = Math.min(3, Math.max(1, count)), aims = AIMS[n], hit = (i: number): number => i * RUSH_GAP + RUSH_HIT;
  const last = hit(n - 1), swing = ramp(last + PASS_FROM - RUSH_HIT, settled, seconds) ** .8;
  let angle = aims[0] - .02 * (1 - ramp(0, hit(0) + .1, seconds)), bump = 0, roll = 0;
  for (let i = 0; i < n; i++) {
    // 신수가 닿는 순간 화각이 왈칵 벌어졌다가 스쳐 가는 동안 풀린다
    const u = seconds - hit(i), b = ramp(-.3, -.02, u) * (1 - ramp(.18, .5, u));
    bump = Math.max(bump, b);
    roll += (i % 2 ? 1 : -1) * (.2 * ramp(-.36, -.1, u) * (1 - ramp(-.02, .34, u)) - .1 * ramp(0, .2, u) * (1 - ramp(.2, .5, u)));
    if (i) angle += (aims[i] - aims[i - 1]) * ramp(hit(i - 1) + .2, hit(i) - .06, seconds);
  }
  angle += (end / Math.PI - aims[n - 1]) * swing;
  return { angle: angle * Math.PI, dist: 13.2 - 1.6 * bump - 4 * Math.sin(Math.PI * swing ** 1.4), up: 1.7, lookY: 2.7 + .5 * bump, fov: 15 * bump, roll, swing };
}
