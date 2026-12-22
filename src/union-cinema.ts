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

/** 발동 장면에서 기운이 한 번 더 터지는 때(0..1). */
export const IGNITE_BURST = .46;
/** 마지막에 주인공 얼굴로 파고들어 얼굴 컷인과 이어 붙이는 때. */
export const IGNITE_DIVE = .76;
/** 감았던 눈을 번쩍 뜨는 때. 이 얼굴이 그대로 얼굴 컷인의 첫 화면이 된다. */
export const IGNITE_EYES = .925;

/** 전투 표정: 이 악물고 눈 감기, 노려보기, 포효. */
export type BattlePose = 'brace' | 'glare' | 'roar';
/** 발동: 눈을 감고 모으다가 터지며 포효하고, 다시 삼켰다가 카메라가 얼굴에 닿을 때 눈을 뜬다. */
export const igniteFace = (k: number): BattlePose =>
  k < IGNITE_BURST - .02 ? 'brace' : k < .68 ? 'roar' : k < IGNITE_EYES ? 'brace' : 'glare';
/** 발사: 노려보며 달려들다 무기를 휘두르기 직전부터 포효한다. */
export const releaseFace = (t: number, strike: number): BattlePose => (t < strike - .05 ? 'glare' : 'roar');

/**
 * 발동: 끊지 않고 한 대로 찍는다. 발치로 낮게 미끄러져 들어와 용사들 앞을 옆으로 돌고, 기운이 터질 때 조금 떠밀렸다가,
 * 돌던 방향 그대로 주인공 얼굴로 파고든다. 모든 값이 부드럽게 이어져 화면이 튀지 않는다.
 * k 0..1, center·span: 대형 한가운데의 오른쪽 치우침과 반폭(m).
 */
export function ignitionShot(k: number, center: number, span: number, aspect: number): Shot {
  const far = portrait(aspect) * (1 + .24 * span), t = clamp01(finite(k));
  const arrive = 1 - (1 - clamp01(t / .34)) ** 3, swing = ramp(0, .96, t), back = ramp(IGNITE_BURST - .06, .7, t), dive = ramp(IGNITE_DIVE, .97, t);
  const angle = mix(.5, -.36, swing), dist = mix((mix(4.1, 2.65, arrive) + .4 * back) * far, 1.7, dive), focus = center * (1 - dive);
  return {
    ahead: Math.cos(angle) * dist, right: focus + Math.sin(angle) * dist, up: mix(mix(mix(.16, .3, arrive), .5, back), .95, dive),
    lookAhead: 0, lookRight: focus, lookUp: mix(mix(mix(.4, 1.02, arrive), 1.3, back), 1.08, dive),
    fov: mix(mix(mix(64, 52, arrive), 59, back), 33, dive), roll: mix(-.17, .09, swing) * (1 - dive),
  };
}

/** 무기를 휘두른 뒤 비행으로 넘어가기까지(초). 터지자마자 떠난다. */
export const RELEASE_AFTER = .34;
/** 컷인의 마지막 폭발이 찢어지며 뒤가 보이는 동안 카메라가 먼저 출발하는 시간(초). */
export const RELEASE_LEAD = .3;

/**
 * 발사: 넓은 정면에서 점점 빨라지며 주인공에게 꽂히듯 파고들고, 무기를 휘두르는 순간(strike초) 화각이 터진다.
 * 그 뒤에도 물러나지 않아 폭발이 화면을 덮친다. t는 컷인이 끝나기 전에는 음수다.
 */
export function releaseShot(t: number, strike: number, center: number, span: number, aspect: number): Shot {
  const s = finite(t), wide = portrait(aspect), far = wide * (1 + .24 * span);
  const rush = clamp01((s + RELEASE_LEAD) / (strike + RELEASE_LEAD)) ** 2.6, blow = 1 - Math.exp(-Math.max(0, s - strike) / .06);
  const dist = mix(4.4 * far, 1.95 * wide, rush) - .25 * blow, angle = mix(-.55, -.22, rush), focus = center * (1 - rush);
  return {
    ahead: Math.cos(angle) * dist, right: focus + Math.sin(angle) * dist, up: mix(.35, .8, rush),
    lookAhead: 0, lookRight: focus, lookUp: mix(.9, 1.04, rush), fov: mix(64, 42, rush) + 24 * blow, roll: mix(.16, -.04, rush) - .07 * blow,
  };
}

/** 명중 연출이 다루는 폭발 반지름(m)의 한계. 실제 피해 범위와는 상관없다. */
export const visualBlast = (radius: number): number => Math.min(26, Math.max(11, finite(radius)));

/**
 * 명중: 멎은 순간은 폭심 바로 앞, 풀리면 충격에 떠밀려 땅바닥 높이에서 올려다보고, 가라앉으며 천천히 떠오른다.
 * 기술이 막 지나와 비어 있는 길(반폭 lane) 안에 머물러 나무나 몬스터가 화면을 막지 않는다. creep: 멎은 동안에도 폭심으로 파고드는 정도.
 */
export function impactShot(t: number, freeze: number, radius: number, lane: number, aspect: number, creep = 0): Shot {
  const s = Math.max(0, finite(t)), R = radius, far = portrait(aspect);
  const push = 1 - Math.exp(-Math.max(0, s - freeze) / .2), crane = ramp(.75, 2.5, s);
  const back = (mix(1.2, 2.25, push) + .75 * crane) * R * far * (1 + creep * (1 - Math.min(1, s / Math.max(1e-3, freeze))) ** 1.6);
  return {
    ahead: -back, right: Math.min(lane * .7, R * .3) * (1 + .8 * crane), up: mix(mix(.085, .13, push), .62, crane) * R + .4,
    lookAhead: 0, lookRight: 0, lookUp: mix(mix(.34, .68, push), .8, crane) * R, fov: mix(48, 62, push) - 6 * crane, roll: mix(.15, .055, push) * (1 - crane),
  };
}

/**
 * 비행 초반의 밤: 발사 장면의 어둠을 신수가 뛰쳐나오는 동안 끌고 가다가, 추적 구도에 안착할 때까지 서서히 걷는다.
 * t: 비행 카메라로 넘어온 뒤 흐른 초, hold: 어둠을 붙들고 있는 시간, fade: 걷히는 시간.
 */
export const flightDusk = (t: number, hold: number, fade = 1.1): number => 1 - ramp(hold, hold + fade, t);

/** 명중한 뒤 t초의 화면 시간 배율: 멎음 → 슬로모션 → 원래 속도. */
export function impactRate(t: number, u: SpectacleTuning['union']): number {
  if (!(t >= 0)) return 1;
  if (t < u.freezeSeconds) return .02;
  return mix(u.slowRate, 1, ramp(.55, 1, (t - u.freezeSeconds) / Math.max(1e-3, u.slowSeconds)));
}

/** 발사 순간의 흑백 컷(무기를 휘두른 뒤 t초): 0 없음, 4 흰 종이에 휘두르는 모습, 5 뒤집은 판. 0.1초보다 짧으면 실제 속도에서 보이지 않는다. */
export const muzzlePrint = (t: number): 0 | 4 | 5 => (t >= 0 && t < .22 ? (t < .15 ? 4 : 5) : 0);

/** 4인 합동기의 움직이는 컷. FUSE_SECONDS: 신수가 합쳐지며 색이 빠졌다 터지는 시간, BLAST_SECONDS: 명중의 흑백이 색으로 돌아오는 시간, BLAST_FREEZE: 그 안에서 폭발이 부풀기 시작하는 때(초). */
export const FUSE_SECONDS = .42, BLAST_SECONDS = .54, BLAST_FREEZE = .28;

/** 임팩트 프레임의 판화: 0 없음, 1 흰 종이에 먹, 2 뒤집은 판, 3 기술 색 종이. 멎은 동안에만 한 장씩 넘어간다. */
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

export interface CutPunch { zoom: number; shake: number; }

/** 컷인의 실제 진행 p(전체 seconds초): 박자마다 확 당기고 떨다가 풀린다. */
export function cutPunch(count: number, p: number, seconds: number, out: CutPunch): CutPunch {
  const marks = PUNCHES[count];
  out.zoom = 1; out.shake = 0;
  if (!marks || !(p > 0) || p >= 1) return out;
  let pull = .06 * p;
  marks.forEach(([at, power]) => {
    const t = (p - cutActTime(count, at)) * seconds;
    if (t < 0) return;
    pull += (count === 4 ? .06 : .15) * power * Math.min(1, t / .035) * Math.exp(-t / .22);
    out.shake = Math.max(out.shake, power * Math.exp(-t / .09));
  });
  out.zoom = 1 + pull + .02 * out.shake;
  return out;
}
