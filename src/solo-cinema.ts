// 혼자 가득 모아 쏘는 공격의 박자와 카메라(순수 계산). 발사와 마무리는 저마다 1초 안에 끝난다.
// 발사: 등 뒤에서 용사의 오른쪽 앞으로 휘돌아 들어가 얼굴과 내지르는 동작을 가까이 보고, 기술이 렌즈 곁을 스쳐 나가는 쪽으로 고개를 돌려 그대로 쫓아간다.
import type { ClassId } from './sim/types';
import type { BattlePose } from './render/battle-face';

/** 휘돌아 들어가는 시간, 내지르는 동작을 시작하는 때, 기술이 나가는 때(초). */
export const SOLO_IN = .27, SOLO_WIND = .24, SOLO_STRIKE = SOLO_WIND + .17;
/** 기술을 따라 고개를 돌리기 시작하는 때와 추적 카메라에 다 넘긴 때. */
export const SOLO_WHIP = SOLO_STRIKE + .05, SOLO_SECONDS = SOLO_WHIP + .4;
/** 마당 구도를 붙잡아 두는 시간: 이때부터 추적 카메라와 신수의 추격이 시작된다. */
export const SOLO_HOLD = SOLO_STRIKE + .03;
/** 마무리가 다 그려지는 시간(초). */
export const FINISH_SECONDS = .92;

export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
export const ease = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const out = (k: number, p = 3): number => 1 - (1 - clamp01(k)) ** p;

/** 용사를 가운데 둔 근접 구도. angle: 정면에서 오른쪽으로 돈 각(라디안), eyeH·lookH: 땅에서의 높이(m), berth: 빠져나올 때 용사를 비켜 가는 거리(m). */
export interface SoloEye { into: number; away: number; turn: number; angle: number; radius: number; eyeH: number; lookH: number; aside: number; fov: number; roll: number; berth: number }

/** 직업마다의 근접 구도: 검사는 바닥 가까이에서 올려다보고, 궁수는 화살 끝에서 마주 보고, 마법사는 지팡이까지 담는다. */
const CLOSE: Record<ClassId, Omit<SoloEye, 'into' | 'away' | 'turn'>> = {
  sword: { angle: .72, radius: 2.15, eyeH: .62, lookH: 1.12, aside: .1, fov: 66, roll: -.13, berth: .9 },
  archer: { angle: .5, radius: 2.05, eyeH: .95, lookH: 1.2, aside: .06, fov: 62, roll: .09, berth: 1.1 },
  mage: { angle: .2, radius: 2.45, eyeH: .72, lookH: 1.3, aside: .13, fov: 66, roll: -.1, berth: 2.1 },
  priest: { angle: .62, radius: 2.4, eyeH: .8, lookH: 1.25, aside: .08, fov: 62, roll: -.07, berth: 1.2 },
};

/** 발사하고 t초의 카메라. 연출이 끝났으면 null. */
export function soloEye(t: number, cls: ClassId): SoloEye | null {
  if (!(t >= 0) || t >= SOLO_SECONDS) return null;
  const c = CLOSE[cls], push = ease(SOLO_IN * .5, SOLO_WHIP, t), punch = t < SOLO_STRIKE ? 0 : Math.exp(-(t - SOLO_STRIKE) / .09);
  return {
    into: out(clamp01(t / SOLO_IN) ** 1.6, 2.6), away: ease(SOLO_WHIP, SOLO_SECONDS, t), turn: ease(SOLO_WHIP, SOLO_WHIP + .27, t),
    // 멈춘 사진이 되지 않게 들어간 뒤에도 천천히 밀고 들며 돈다
    angle: c.angle - .16 * push, radius: c.radius - .38 * push + .14 * punch, eyeH: c.eyeH + .05 * push, lookH: c.lookH, aside: c.aside,
    fov: c.fov + 9 * punch + 12 * Math.sin(Math.PI * clamp01((t - SOLO_WHIP) / (SOLO_SECONDS - SOLO_WHIP))), roll: c.roll * (1 - .4 * push), berth: c.berth,
  };
}

/** 발사 동안의 표정. 눈은 깜빡이지 않고, 마법사는 입을 다문다(battle-face가 직업마다 그린다). */
export function soloFace(t: number): BattlePose | null {
  return !(t >= 0) || t >= SOLO_SECONDS ? null : t < SOLO_STRIKE - .06 ? 'glare' : 'roar';
}

/** 발사의 바람: 기를 모으며 일고, 내지르는 순간 확 치솟는다. */
export function soloGust(t: number): number {
  if (!(t >= 0) || t >= SOLO_SECONDS) return 0;
  return t < SOLO_STRIKE ? .35 + .4 * ease(0, SOLO_STRIKE, t) : .75 + .55 * Math.exp(-(t - SOLO_STRIKE) / .16);
}

/** 신수가 뒤에서 일어서는 정도 0..1과, 기술과 함께 뛰쳐나가는 정도 0..1. */
export function loomAt(t: number): { rise: number; leap: number } {
  const k = clamp01((t - .03) / .27), back = 1.45;
  return { rise: t < .03 ? 0 : 1 + (back + 1) * (k - 1) ** 3 + back * (k - 1) ** 2, leap: ease(SOLO_STRIKE - .03, SOLO_HOLD + .05, t) };
}
