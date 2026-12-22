// 합동기의 세계 안 연출(순수 계산): 발동 → (얼굴 컷인) → 발사 → 비행(그대로) → 명중.
// 카메라 자리는 모두 기준점에서 발사 방향으로 잰 거리(m)다. 비행 속도와 추적 카메라에는 손대지 않는다.
import type { SpectacleTuning } from './sim/types';
import { SQUAD_CUT, TRIO_STRIKES, cutActTime } from './spectacle';

/** 기준점에서 앞(ahead)·오른쪽(right)·위(up)의 눈, 바라보는 점, 세로 화각(도), 화면 기울기(라디안). */
export interface Shot {
  ahead: number; right: number; up: number;
  lookAhead: number; lookRight: number; lookUp: number;
  fov: number; roll: number;
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const ramp = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
/** 확 다가갔다 천천히 멎는다. */
const punch = (k: number): number => 1 - (1 - clamp01(k)) ** 4;
const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

/** 세로로 긴 화면에서는 물러나 같은 폭을 담는다. */
const portrait = (aspect: number): number => Math.min(2.2, Math.max(1, 1.3 / (aspect > 0 ? aspect : 1.78)));

/** 발동 장면에서 두 번째 카메라로 끊는 때(0..1). */
export const IGNITE_CUT = .46;
/** 마지막에 주인공 얼굴로 파고들어 얼굴 컷인과 이어 붙이는 때. */
export const IGNITE_DIVE = .84;

/**
 * 발동: 발치에서 얼굴로 솟는 정면 저각 → 반대편에서 돌며 물러나 기운 기둥 전체 → 주인공 얼굴로 돌진.
 * k 0..1, center·span: 대형 한가운데의 오른쪽 치우침과 반폭(m).
 */
export function ignitionShot(k: number, center: number, span: number, aspect: number): Shot {
  const far = portrait(aspect) * (1 + .24 * span), t = clamp01(finite(k));
  if (t < IGNITE_CUT) {
    // 빠르게 자리를 잡고, 얼굴을 알아볼 동안 아주 천천히 다가간다
    const u = t / IGNITE_CUT, e = .88 * punch(u * 2.1) + .12 * u;
    return {
      ahead: mix(3.9, 2.55, e) * far, right: center + mix(1.7, .85, e) * far, up: mix(.16, .3, e),
      lookAhead: 0, lookRight: center, lookUp: mix(.35, 1.02, e), fov: mix(66, 50, e), roll: mix(-.2, -.1, e),
    };
  }
  const u = (t - IGNITE_CUT) / (1 - IGNITE_CUT), e = .85 * punch(u * 1.7) + .15 * u, dive = ramp(IGNITE_DIVE, 1, t) ** 2;
  const angle = mix(-.95, -.38, e) * (1 - dive), dist = mix(mix(2.4, 3, e) * far, 1.7, dive);
  return {
    ahead: Math.cos(angle) * dist, right: center * (1 - dive) + Math.sin(angle) * dist, up: mix(mix(.2, .5, e), .95, dive),
    lookAhead: 0, lookRight: center * (1 - dive), lookUp: mix(mix(.9, 1.35, e), 1.08, dive), fov: mix(mix(56, 60, e), 40, dive), roll: mix(.13, .05, e) * (1 - dive),
  };
}

/** 발사: 정면 아래에서 조여 들다가, 무기를 휘두르는 순간(strike초) 기술에 떠밀리듯 물러난다. */
export function releaseShot(t: number, strike: number, center: number, span: number, aspect: number): Shot {
  const s = Math.max(0, finite(t)), far = portrait(aspect) * (1 + .24 * span);
  const wind = clamp01(s / Math.max(1e-3, strike)), blow = 1 - Math.exp(-Math.max(0, s - strike) / .11);
  return {
    ahead: (mix(3.9, 2.7, punch(wind)) + 1.9 * blow) * far, right: center - (1.2 - .3 * blow) * far, up: .28 + .3 * blow,
    lookAhead: 0, lookRight: center, lookUp: .98 + .1 * blow, fov: mix(56, 47, wind) + 25 * blow, roll: mix(.12, -.05, blow),
  };
}

/** 명중 연출이 다루는 폭발 반지름(m)의 한계. 실제 피해 범위와는 상관없다. */
export const visualBlast = (radius: number): number => Math.min(26, Math.max(11, finite(radius)));

/**
 * 명중: 멎은 순간은 폭심 바로 앞, 풀리면 충격에 떠밀려 땅바닥 높이에서 올려다보고, 가라앉으며 천천히 떠오른다.
 * 기술이 막 지나와 비어 있는 길(반폭 lane) 안에 머물러 나무나 몬스터가 화면을 막지 않는다.
 */
export function impactShot(t: number, freeze: number, radius: number, lane: number, aspect: number): Shot {
  const s = Math.max(0, finite(t)), R = radius, far = portrait(aspect);
  const push = 1 - Math.exp(-Math.max(0, s - freeze) / .2), crane = ramp(.75, 2.5, s);
  const back = (mix(1.2, 2.25, push) + .75 * crane) * R * far;
  return {
    ahead: -back, right: Math.min(lane * .7, R * .3) * (1 + .8 * crane), up: mix(mix(.085, .13, push), .62, crane) * R + .4,
    lookAhead: 0, lookRight: 0, lookUp: mix(mix(.34, .68, push), .8, crane) * R, fov: mix(48, 62, push) - 6 * crane, roll: mix(.15, .055, push) * (1 - crane),
  };
}

/** 명중한 뒤 t초의 화면 시간 배율: 멎음 → 슬로모션 → 원래 속도. */
export function impactRate(t: number, u: SpectacleTuning['union']): number {
  if (!(t >= 0)) return 1;
  if (t < u.freezeSeconds) return .02;
  return mix(u.slowRate, 1, ramp(.55, 1, (t - u.freezeSeconds) / Math.max(1e-3, u.slowSeconds)));
}

/** 임팩트 프레임의 판화: 0 없음, 1 흰 종이에 먹, 2 뒤집은 판, 3 기술 색 종이. 멎은 동안에만 두세 프레임씩 바뀐다. */
export function printFrame(t: number, freeze: number): 0 | 1 | 2 | 3 {
  if (!(t >= 0) || t >= freeze) return 0;
  const k = t / freeze;
  return k < .36 ? 1 : k < .68 ? 2 : 3;
}

/** 얼굴 컷인의 타격 박자(진행률)와 세기. 소리(audio/director)의 박자와 같다. */
const PUNCHES: Record<number, readonly (readonly [number, number])[]> = {
  2: [[.26, .5], [.58, .7], [.78, 1]],
  3: [[TRIO_STRIKES[0], .7], [TRIO_STRIKES[1], .7], [TRIO_STRIKES[2], 1]],
  4: [[SQUAD_CUT.eyes, .55], [SQUAD_CUT.cry, .8]],
};

export interface CutPunch { zoom: number; shake: number; stamp: boolean; }

/** 컷인의 실제 진행 p(전체 seconds초): 박자마다 확 당기고 떨다가 풀린다. stamp: 마지막 박자의 두 프레임을 판화로 찍는다. */
export function cutPunch(count: number, p: number, seconds: number, out: CutPunch): CutPunch {
  const marks = PUNCHES[count];
  out.zoom = 1; out.shake = 0; out.stamp = false;
  if (!marks || !(p > 0) || p >= 1) return out;
  let pull = .06 * p;
  marks.forEach(([at, power], i) => {
    const t = (p - cutActTime(count, at)) * seconds;
    if (t < 0) return;
    pull += (count === 4 ? .06 : .15) * power * Math.min(1, t / .035) * Math.exp(-t / .22);
    out.shake = Math.max(out.shake, power * Math.exp(-t / .09));
    if (i === marks.length - 1 && count < 4 && t < .07) out.stamp = true;
  });
  out.zoom = 1 + pull + .02 * out.shake;
  return out;
}
