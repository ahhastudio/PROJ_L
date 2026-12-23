// 2·3인 합동기의 신수 등장(순수 계산): 영웅의 공격이 화면을 찢으면 그 틈의 빛에서 신수가 한꺼번에 터져 나온다. 땅에서는 박차고 달려들고, 위에서는 덮쳐 내려
// 얼굴들이 화면을 나눠 채웠다가, 낮게 깔린 카메라의 곁과 머리 위를 스쳐 앞질러 나간다.
// 카메라는 끊지 않는다. 앞장서 달리며 뒤를 보고 모두를 날아가는 방향 그대로 맞은 뒤, 스쳐 보내며 한 번에 뒤로 휘돈다. 앞은 -z, 오른쪽은 +x, 높이는 기술의 가운데에서 잰다(m).
// 모든 때는 신수 박자(beast-phase.ts, TEAM_RATE배)로 잰다.
import { guardianEyes, guardianGrowth, guardianPivot, guardianSize } from './guardian-size';
import type { ClassId } from './sim/types';

/** 튀어나와 렌즈를 덮치고 스쳐 가기까지. 여기부터는 함께 달린다. */
export const RUSH_SECONDS = 1.1;
/** 얼굴들이 화면을 채우는 때. 여기서 스치기 시작할 때까지 조금씩 더 파고든다. */
export const RUSH_HIT = .4;
/** 렌즈 곁을 스치기 시작해 제 줄로 들어서기까지. */
export const PASS_FROM = .92;
const PASS_TO = 1.4, LANE_FROM = 1.08, LANE_TO = 1.56;

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const ramp = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export interface Point { x: number; y: number; z: number; }
/** 렌즈의 자리와 올려다보는 기울기(tan). */
export interface Lens extends Point { tilt: number; }

/**
 * 신수마다의 몸짓(다 자란 몸 기준). view: 화면을 채울 때 눈과 렌즈 사이(m), arc: 날아오는 동안 솟는 높이,
 * low·high: 아래·위 자리에서 처음과 마지막의 고개(라디안, +가 위), turn: 몸을 비스듬히 튼 각, bank: 스치며 기우는 각, spin: 튀어나오며 도는 바퀴.
 */
interface Path { view: number; arc: number; low: readonly [number, number]; high: readonly [number, number]; turn: number; bank: number; spin: number; }
const PATHS: Record<ClassId, Path> = {
  // 땅을 박차고 낮게 달려든다. 위에서는 앞발을 뻗고 뛰어 덮친다
  sword: { view: 4, arc: 1.2, low: [.3, -.22], high: [.35, -.3], turn: .2, bank: -.2, spin: 0 },
  // 솟구쳤다가 휘감아 내려온다. 아래에서는 땅을 훑으며 고개를 쳐든다
  archer: { view: 4.4, arc: 2.6, low: [-.1, .1], high: [.4, -.24], turn: .24, bank: .5, spin: 1 },
  // 접은 날개를 활짝 펴고 내리꽂힌다
  mage: { view: 4.2, arc: 1.8, low: [0, 0], high: [.3, -.28], turn: .12, bank: -.6, spin: 0 },
  // 등딱지째 돌며 날아와 땅을 울리며 멈춰 선다
  priest: { view: 4.1, arc: 2.6, low: [0, .06], high: [0, -.2], turn: .2, bank: .12, spin: 1 },
};

/**
 * 화면에서 맡는 자리. aim: 얼굴이 머무는 자리(화면 오른쪽·위, 깊이에 대한 비율), from: 빛의 한가운데에서 튀어나오는 자리(오른쪽·위 m),
 * past: 렌즈를 스칠 때의 자리(오른쪽·위 m), far: 얼굴을 나눠 담느라 물러난 배율.
 */
interface Seat { high: boolean; aim: readonly [number, number]; from: readonly [number, number]; past: readonly [number, number]; far: number; }
const SOLO: Seat = { high: false, aim: [0, .02], from: [0, 0], past: [3.2, .6], far: .8 };
const DUO: readonly Seat[] = [
  { high: false, aim: [.38, -.22], from: [.6, -.4], past: [3.4, -.2], far: 1 },
  { high: true, aim: [-.38, .28], from: [-.6, 3], past: [-.7, 3.3], far: 1.06 },
];
const TRIO: readonly Seat[] = [
  { high: false, aim: [.06, -.32], from: [0, -.4], past: [3.4, -.2], far: 1.04 },
  { high: true, aim: [-.66, .16], from: [-1.4, 2.4], past: [-1.8, 3.3], far: 1.16 },
  { high: true, aim: [.72, .33], from: [1.4, 3], past: [2.2, 4], far: 1.2 },
];
/** 아래 자리를 맡는 차례. 땅을 딛는 신수가 먼저다. */
const GROUNDED: readonly ClassId[] = ['priest', 'sword', 'archer', 'mage'];
/** 함께 나오는 신수들 가운데 맡는 자리: 하나는 아래에서, 나머지는 위에서 나온다. */
export function rushSeat(cls: ClassId, cast: readonly ClassId[]): Seat {
  const i = GROUNDED.filter((c) => cast.includes(c)).indexOf(cls);
  // 홀로 나오면 한가운데를 채운다. 나는 신수는 렌즈를 내려다본다
  return (cast.length < 2 ? { ...SOLO, high: cls === 'archer' || cls === 'mage' } : cast.length < 3 ? DUO[i] : TRIO[i]) ?? SOLO;
}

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
/** 빛의 한가운데. */
export const RUSH_CORE: Point = { x: 0, y: .5, z: 0 };

/** 다 자란 신수에 대한, 렌즈 앞에서 두는 거리의 비율. */
export const rushClose = (cls: ClassId, level: number): number => .45 + .55 * guardianSize(cls, level).size * rushScale(level) / 1.25;
/** 어린 신수는 떠 있다: 몸의 기준점에서 발끝까지의 높이(m). */
export const rushFeet = (cls: ClassId, level: number): number => guardianPivot(cls) * (1 - guardianSize(cls, level).size) * rushScale(level);

/**
 * 튀어나온 뒤 seconds에서의 자리와 자세. cast: 함께 나오는 신수들,
 * lens: 렌즈를 덮칠 때의 카메라(스치기 시작한 뒤에는 그때 자리에 멈춰 둔다: 카메라가 휘돌아도 신수는 날아가던 방향으로 곧게 나아간다).
 */
export function guardianRush(cls: ClassId, seconds: number, cast: readonly ClassId[], lens: Lens, level = 5): Rush {
  const u = Math.max(0, seconds), p = PATHS[cls], seat = rushSeat(cls, cast), c = RUSH_CORE, scale = rushScale(level), nigh = rushClose(cls, level);
  const eyes = guardianEyes(cls, level), up = eyes.up * scale, ahead = eyes.ahead * scale;
  // 렌즈에서 빛을 보는 방향(fx, fz)과 화면 오른쪽(-fz, fx)
  const dx = c.x - lens.x, dz = c.z - lens.z, flat = Math.max(1e-3, Math.hypot(dx, dz)), fx = dx / flat, fz = dz / flat;
  // 확 튀어나와 화면을 채우고, 멎지 않고 조금씩 더 파고들다가, 비키면서 스쳐 지나간다
  const burst = 1 - (1 - clamp01(u / RUSH_HIT)) ** 2.6, dodge = ramp(PASS_FROM - .06, PASS_FROM + .18, u), pass = ramp(PASS_FROM + .04, PASS_TO, u);
  const view = p.view * seat.far * nigh * (1.12 - .32 * ramp(RUSH_HIT * .6, PASS_FROM + .1, u));
  const held = mix(flat + 1.5, view, burst), depth = mix(held, -ahead - 6, pass);
  // 두 눈이 지나는 길: 몸집과 거리가 달라도 얼굴이 화면에서 맡은 자리에 온다
  const side = mix(mix(seat.from[0], seat.aim[0] * held, burst), seat.past[0] * nigh, dodge);
  const rise = mix(c.y + seat.from[1], lens.y + (lens.tilt + seat.aim[1]) * held, burst) + p.arc * Math.sin(Math.PI * clamp01(u / (RUSH_HIT * 1.05)) ** .8);
  const height = mix(rise, lens.y + seat.past[1] * nigh, dodge);
  // 렌즈를 노려보되 몸은 빛에서 뻗어 나온 쪽에 남는다
  const nose = seat.high ? p.high : p.low, wing = Math.sign(seat.aim[0]) || 1, turned = ramp(PASS_FROM - .04, PASS_TO, u);
  const yaw = (Math.atan2(fx, fz) - .5 * Math.atan(seat.aim[0]) * burst + wing * p.turn * (2 - burst)) * (1 - turned), spin = p.spin * Math.PI * 2 * (1 - burst) ** 1.4;
  const pitch = mix(mix(nose[0], nose[1], burst), 0, turned);
  const roll = p.bank * Math.sin(Math.PI * ramp(PASS_FROM - .08, LANE_TO, u)) + .3 * wing * (1 - burst);
  // 두 눈의 자리에서 몸 가운데를 거꾸로 구한다(회전 차례 YXZ). 튀어나오며 도는 것은 제 몸을 축으로 돈다
  const ex = -up * Math.sin(roll), ey = up * Math.cos(roll), oy = ey * Math.cos(pitch) + ahead * Math.sin(pitch), oz = ey * Math.sin(pitch) - ahead * Math.cos(pitch);
  return {
    x: lens.x + fx * depth - fz * side - (ex * Math.cos(yaw) + oz * Math.sin(yaw)), y: height - oy, z: lens.z + fz * depth + fx * side - (oz * Math.cos(yaw) - ex * Math.sin(yaw)),
    yaw: yaw + (cls === 'priest' ? spin : 0), pitch, roll: roll + (cls === 'archer' ? spin : 0),
    size: mix(.3, 1, ramp(0, .2, u)), stretch: 1 + .45 * (1 - burst) + .18 * Math.sin(Math.PI * pass),
    hold: 1 - ramp(LANE_FROM, LANE_TO, u), melt: 1 - ramp(.02, .22, u), energy: ramp(.03, .16, u),
  };
}

/** 등장하는 동안의 카메라: 도는 각(라디안), 거리, 높이, 바라보는 높이, 화각에 더하는 각(도), 기울기, 뒤로 돌아간 정도 0..1. settled: 추적 구도에 닿는 때. */
export function rushOrbit(seconds: number, count: number, end: number, settled: number): { angle: number; dist: number; up: number; lookY: number; fov: number; roll: number; swing: number } {
  const swing = ramp(PASS_FROM, settled, seconds) ** .8, drift = ramp(0, PASS_FROM + .1, seconds);
  // 터져 나오는 순간 화각이 왈칵 벌어지고, 얼굴들이 버티는 동안 조금씩 파고든다
  const bump = ramp(.04, RUSH_HIT, seconds) * (1 - ramp(PASS_FROM + .06, PASS_FROM + .5, seconds));
  const roll = .1 * ramp(0, RUSH_HIT, seconds) * (1 - ramp(PASS_FROM - .1, PASS_FROM + .3, seconds)) - .16 * (1 - ramp(0, RUSH_HIT, seconds));
  // 위에서 덮치는 신수까지 담게 땅 가까이에서 올려다본다
  const gaze = count > 1 ? 5.9 : 4.3;
  return {
    angle: -.05 * Math.PI + .09 * Math.PI * drift + (end - .04 * Math.PI) * swing,
    dist: 13.2 - 1.2 * drift + (count > 2 ? 1.6 : -1) * Math.sin(Math.PI * swing ** 1.2), up: 1.5, lookY: mix(gaze, 2.8, ramp(0, .6, swing)), fov: 15 * bump, roll, swing,
  };
}
