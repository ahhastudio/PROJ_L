// 용사의 차지·공격 자세(순수 계산, three 없음 — 단위 테스트 대상).
// 팔다리가 짧은 몸이라 온몸으로 움직인다: 돌고, 뛰고, 눌렸다 튀어 오르며, 무기가 크게 호를 그린다.
// 방향은 모두 몸 기준(+x 왼쪽, +y 위, +z 앞)이다. 차지하면 첫 자세(힘을 모음)로 들어가고, 쏘면 그 뒤를 잇는다.
import type { ClassId } from '../sim/types';

type V3 = readonly [number, number, number];

/** 한 순간의 자세. */
export interface HeroPose {
  /** 오른팔·왼팔이 뻗는 쪽 */
  armR: V3; armL: V3;
  /** 무기의 자루에서 끝으로 가는 쪽과, 날(활은 화살)이 향하는 쪽 */
  wy: V3; wz: V3;
  /** 앞으로 숙임(라디안), 제자리 돌기(라디안, 왼쪽 +) */
  lean: number; spin: number;
  /** 뛰어오른 높이와 앞으로 나간 거리(m) */
  up: number; step: number;
  /** 늘어남(1보다 크면 길쭉, 작으면 납작) */
  squash: number;
}

/** 공격 한 번의 길이와, 기술이 무기에서 나가는 때(초). */
export const ATTACK_SECONDS = 0.8;
export const STRIKE_AT = 0.17;
/** 자세로 들어가고 나오는 시간(초). */
const ENTER = 0.11;
const LEAVE = 0.2;

// 자동 공격은 먼저 돌아서고, 자세를 잡아 한 박자 머문 뒤 발사 직전에 힘을 싣는다.
export const PREP_SECONDS: Record<ClassId, number> = { archer: .68, mage: .6, priest: .56, sword: .52 };
export function windupProgress(cls: ClassId, secondsLeft: number): number {
  return Math.max(0, Math.min(1, 1 - secondsLeft / PREP_SECONDS[cls]));
}

/** 궁수의 반동은 놓은 뒤에, 다른 직업은 뻗는 순간에 발사한다. */
export function windupTime(cls: ClassId, progress: number): number {
  const loaded = Math.min(1, Math.max(0, (progress - .38) / .42));
  const release = cls === 'archer' ? 0 : Math.max(0, (progress - .8) / .2);
  return .1 * loaded + (STRIKE_AT - .1) * release;
}

const TAU = Math.PI * 2;
interface Key extends HeroPose { t: number; }
const key = (t: number, p: Partial<HeroPose>, base: HeroPose): Key => ({ ...base, ...p, t });

export const STAFF = { upper: [-0.44, -1, 0.18], fore: [-0.12, 0.18, 1], wy: [-0.1, 1, 0.14], wz: [0.8, 0, 0.7] } as const;

const REST: HeroPose = { armR: [-0.6, -0.7, 0.2], armL: [0.6, -0.7, 0.2], wy: [0, 1, 0], wz: [0, 0, 1], lean: 0, spin: 0, up: 0, step: 0, squash: 1 };

function track(wind: Partial<HeroPose>, rest: [number, Partial<HeroPose>][]): Key[] {
  const out: Key[] = [key(0, wind, REST)];
  for (const [t, p] of rest) out.push(key(t, p, out[out.length - 1]));
  return out;
}

/** 직업마다: 0초가 차지 자세, 그 뒤가 공격. */
const TRACKS: Readonly<Record<ClassId, readonly Key[]>> = {
  // 검사: 검을 오른쪽 뒤로 젖혔다가 한 바퀴 크게 돌려 벤다
  sword: track({ armR: [-0.85, 0.35, 0.25], armL: [-0.45, 0.2, 0.9], wy: [-0.3, 0.8, -0.6], wz: [0, 0.4, 1], lean: 0.12, spin: -0.75, squash: 0.93 }, [
    [0.1, { spin: -1.15, squash: 0.84, lean: 0.2, wy: [-0.6, 0.5, -0.65] }],
    [0.19, { armR: [-0.7, 0.2, 0.75], armL: [0.8, 0.2, 0.5], wy: [-0.55, 0.12, 0.85], spin: 0.7, squash: 1.08, up: 0.22, lean: 0.1, step: 0.15 }],
    [0.3, { armR: [-0.9, 0.2, 0.4], wy: [-0.9, 0.15, 0.4], spin: 3.2, up: 0.3 }],
    [0.42, { spin: 5.9, up: 0.06, squash: 0.95 }],
    [0.5, { armR: [0.2, 0.3, 1], wy: [0.75, 0.45, 0.5], spin: TAU + 0.45, up: 0, squash: 0.85, lean: 0.22 }],
    [0.6, { spin: TAU + 0.25, squash: 1.03 }],
    [0.8, { spin: TAU, squash: 1, lean: 0.05, step: 0 }],
  ]),
  // 궁수: 옆으로 서서 힘껏 당겼다가, 놓으며 뒤로 튕긴다
  archer: track({ armL: [0.91, 0.12, 0.41], armR: [-0.85, 0.3, 0.1], wy: [0, 1, 0], wz: [0.91, 0, 0.41], spin: -1.15, lean: -0.06 }, [
    [0.1, { squash: 0.9, lean: -0.14, armR: [-0.95, 0.35, -0.1], step: -0.05 }],
    [0.18, { armR: [-0.8, 0.9, -0.5], squash: 1.1, step: -0.3, up: 0.16, lean: -0.1, wy: [0.3, 0.9, -0.1] }],
    [0.3, { wy: [0.75, 0.45, 0.35], wz: [0.4, -0.85, 0.2], up: 0, step: -0.42, squash: 0.88, armR: [-0.9, 0.5, -0.3] }],
    [0.42, { squash: 1.03 }],
    [0.8, { spin: 0, step: 0, squash: 1, wy: [0.1, 1, 0.1], wz: [0.2, 0, 1], lean: 0 }],
  ]),
  // 마법사: 지팡이를 세워 모았다가 짧게 젖히고 앞으로 내리찍는다
  mage: track({ armR: [-0.45, 0.85, 0.25], armL: [0.5, 0.35, 0.8], wy: [-0.15, 1, 0.2], wz: STAFF.wz, lean: -0.1, squash: 1.04 }, [
    [0.09, { wy: [-0.1, 1, -0.09], lean: -0.16, squash: 1.14, up: 0.22, step: -0.12 }],
    [0.19, { armR: [-0.2, 0.1, 1], armL: [0.7, 0.2, -0.3], wy: [0, 0.3, 1], wz: [0.6, -0.9, 0.25], lean: 0.42, squash: 0.8, up: 0, step: 0.5 }],
    [0.28, { squash: 1.06, lean: 0.36 }],
    [0.4, { squash: 0.98, lean: 0.34 }],
    [0.8, { armR: [-0.4, -0.3, 0.8], wy: [0, 1, 0.1], wz: STAFF.wz, lean: 0, squash: 1, step: 0 }],
  ]),
  // 성직자: 웅크렸다가 성물을 치켜들고 빙글 뛰어오른다
  priest: track({ armL: [0.45, -0.1, 0.9], armR: [-0.45, -0.1, 0.9], wy: [0.15, 0.8, 0.6], lean: 0.2, squash: 0.9 }, [
    [0.1, { squash: 0.74, lean: 0.3 }],
    [0.19, { armL: [0.4, 1, 0.2], armR: [-0.7, 0.8, 0.1], wy: [0, 1, 0.15], lean: -0.1, squash: 1.2, up: 0.4, spin: 1 }],
    [0.32, { up: 0.6, spin: 4, squash: 1.05 }],
    [0.46, { up: 0.1, spin: 6, squash: 1.1 }],
    [0.54, { up: 0, spin: TAU, squash: 0.76, lean: 0.12 }],
    [0.64, { squash: 1.06 }],
    [0.8, { armL: [0.6, 0, 0.8], armR: [-0.6, -0.7, 0.2], squash: 1, lean: 0 }],
  ]),
};

const smooth = (k: number): number => k * k * (3 - 2 * k);
const mix3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** 손목 회전과 무관하게 몸을 기준으로 지팡이가 향할 방향을 정한다. */
export function staffDirection(pose: HeroPose, weight: number): V3 {
  return mix3(STAFF.wy, pose.wy, weight);
}

/** 공격하고 t초의 자세(t ≤ 0이면 차지 자세). */
export function heroPose(cls: ClassId, t: number): HeroPose {
  const tr = TRACKS[cls];
  let i = 0;
  while (i < tr.length - 1 && tr[i + 1].t <= t) i++;
  const a = tr[i], b = tr[Math.min(i + 1, tr.length - 1)];
  const k = b.t > a.t ? smooth(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))) : 0;
  return mixPose(a, b, k);
}

function mixPose(a: HeroPose, b: HeroPose, k: number): HeroPose {
  const n = (x: number, y: number): number => x + (y - x) * k;
  return {
    armR: mix3(a.armR, b.armR, k), armL: mix3(a.armL, b.armL, k), wy: mix3(a.wy, b.wy, k), wz: mix3(a.wz, b.wz, k),
    lean: n(a.lean, b.lean), spin: n(a.spin, b.spin), up: n(a.up, b.up), step: n(a.step, b.step), squash: n(a.squash, b.squash),
  };
}

/** 연사 때는 회전을 마친 쪽에서 다음 준비 자세로 이어 한 바퀴 거꾸로 돌지 않는다. */
export function attackPose(cls: ClassId, time: number, windup: number): HeroPose {
  const pose = heroPose(cls, time);
  if (windup <= 0 || time <= .34) return pose;
  const next = heroPose(cls, windupTime(cls, windup));
  const blend = smooth(Math.min(1, (time - .34) / .2)) * Math.max(1 - attackWeight(time), smooth(Math.min(1, windup * 1.25)));
  pose.spin = wrapSpin(pose.spin);
  return mixPose(pose, next, blend);
}

/** 공격 자세의 세기 0..1. */
export function attackWeight(t: number): number {
  if (t < 0 || t >= ATTACK_SECONDS) return 0;
  return smooth(Math.min(1, t / ENTER, (ATTACK_SECONDS - t) / LEAVE));
}

/** 돈 각을 (-π, π]로: 한 바퀴 돌고 나면 제자리다. */
export function wrapSpin(a: number): number {
  return a - TAU * Math.round(a / TAU);
}

/** 맨손 자세: 팔뚝의 방향과, 몸을 튼 채 앞을 보는 고갯짓(라디안)이 더 있다. */
export interface KiPose extends HeroPose { foreR: V3; foreL: V3; head: number; }

const HELD = { wy: [0, 1, 0], wz: [0, 0, 1], up: 0 } as const;
/** 오른쪽 허리에 두 손을 모아 기를 쥔다. */
const CUP: KiPose = { ...HELD, armR: [-0.85, -0.62, -0.28], foreR: [0.32, -0.12, 1], armL: [0.1, -0.62, 0.9], foreL: [-1, -0.1, 0.12], spin: -0.62, head: 0.5, lean: 0.16, step: -0.06, squash: 0.92 };
/** 앞사람은 한 손으로, 뒷사람은 두 손으로 내지른다. 얼굴 컷인의 마지막 자세(assets.ts setCutPose)와 같은 팔이다. */
const PUSH: readonly KiPose[] = [
  { ...HELD, armR: [-0.31, -0.13, 1], foreR: [-0.2, 0.02, 1], armL: [0.62, -0.8, -0.3], foreL: [0.5, -0.75, 0.2], spin: 0.3, head: -0.24, lean: 0.17, step: 0.16, squash: 1.03 },
  { ...HELD, armR: [-0.26, -0.12, 1], foreR: [0.16, 0.02, 1], armL: [0.26, -0.12, 1], foreL: [-0.16, 0.02, 1], spin: 0, head: 0, lean: 0.12, step: 0.1, squash: 1.02 },
];
/** 내지르기 직전: 팔꿈치를 조금 접고 버틴다. */
const HOLD: readonly KiPose[] = [
  { ...PUSH[0], armR: [-0.62, -0.42, 0.72], foreR: [0.12, 0.1, 1], spin: 0.02, head: -0.02, lean: 0.06, step: 0, squash: 0.94 },
  { ...PUSH[1], armR: [-0.6, -0.4, 0.7], foreR: [0.2, 0.12, 1], armL: [0.6, -0.4, 0.7], foreL: [-0.2, 0.12, 1], lean: 0.02, step: 0, squash: 0.95 },
];

function mixKi(a: KiPose, b: KiPose, k: number): KiPose {
  return { ...mixPose(a, b, k), foreR: mix3(a.foreR, b.foreR, k), foreL: mix3(a.foreL, b.foreL, k), head: a.head + (b.head - a.head) * k };
}

/**
 * 맨손으로 기를 모아 내지르는 자세. rear: 뒤에서 받치는 사람인가.
 * push 0: 허리에 모음, 1: 두 팔을 앞으로 들어 버팀(얼굴 컷인이 지나는 동안 넘어온다), 2: 끝까지 내지름. 그 사이는 이어진다.
 */
export function kiPose(rear: boolean, push: number, tremble = 0): KiPose {
  const i = rear ? 1 : 0, k = Math.min(2, Math.max(0, push));
  const p = k <= 1 ? mixKi(CUP, HOLD[i], smooth(k)) : mixKi(HOLD[i], PUSH[i], 1 - (2 - k) ** 3);
  return { ...p, lean: p.lean + tremble };
}
