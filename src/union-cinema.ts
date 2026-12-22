// 합동기의 세계 안 연출(순수 계산): 발동 → (얼굴 컷인) → 발사 → 비행(그대로) → 명중.
// 카메라 자리는 모두 기준점에서 발사 방향으로 잰 거리(m)다. 비행 속도와 추적 카메라에는 손대지 않는다.
import type { ClassId, SpectacleTuning } from './sim/types';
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
/** 포효를 삼키고 노려보는 때. 이 얼굴이 그대로 얼굴 컷인의 첫 화면이 된다. */
export const IGNITE_GLARE = .925;

/** 전투 표정: 노려보기, 포효. */
export type BattlePose = 'glare' | 'roar';
/** 발동: 노려보다가 기운이 터지며 포효하고, 카메라가 얼굴에 닿을 때 다시 노려본다. 눈은 감지 않는다. */
export const igniteFace = (k: number): BattlePose => (k >= IGNITE_BURST - .02 && k < IGNITE_GLARE ? 'roar' : 'glare');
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
 * 발사 장면이 카메라를 덮치는 방식. 2인은 맨손으로 함께 쏘는 에네르기파(beam), 3인은 마지막까지 기다린 주인공의 무기다:
 * 칼날이 화면을 가르거나(blade), 화살이 렌즈에 박히거나(arrow), 빛덩이가 삼킨다(orb).
 */
export type Assault = 'beam' | 'blade' | 'arrow' | 'orb';
export const assaultOf = (lead: ClassId, count: number): Assault => (count === 2 ? 'beam' : lead === 'sword' ? 'blade' : lead === 'archer' ? 'arrow' : 'orb');
/** 2인이 손바닥을 끝까지 내지르는 때(발사 박자의 초). 얼굴 컷인에서 이미 다 모았으므로 준비 동작 없이 곧바로 쏜다. */
export const BEAM_AT = .05;
/** 2인이 쏠 때 동료가 주인공의 어깨 너머로 다가서는 자리(오른쪽, 뒤 m)와 커지는 배율. 얼굴 컷인의 구도와 같다. */
export const SHOULDER = { side: .62, back: .5, grow: 1.28 } as const;
/** 그 두 사람의 한가운데(주인공에게서 오른쪽 m). */
const PAIR = .2;

/**
 * 처음과 휘두르는 순간의 [거리, 옆으로 돈 각(오른쪽 +), 눈높이, 바라보는 높이, 화각, 기울기]와, 휘두른 뒤 카메라가 밀려나는 거리(m).
 * 처음 각은 동료가 오른쪽에 선 대형의 값이고, 왼쪽에 서면 뒤집는다. 끝 각은 그 직업의 얼굴이 보이는 쪽이다.
 */
type Frame = readonly [number, number, number, number, number, number];
const RELEASE: Record<Assault, { from: Frame; to: Frame; recoil: number }> = {
  beam: { from: [2, -.3, .82, .86, 62, .1], to: [1.5, -.08, .98, .82, 70, -.06], recoil: .36 },
  blade: { from: [1.85, -.16, .3, .9, 78, .15], to: [1.2, -.2, .56, 1.06, 84, -.1], recoil: .06 },
  arrow: { from: [1.85, -.08, .3, .88, 78, .15], to: [1.2, .3, .56, .9, 82, -.1], recoil: .3 },
  orb: { from: [1.85, -.12, .28, .92, 78, .14], to: [1.36, -.3, .4, 1.04, 82, -.1], recoil: .4 },
};

/**
 * 발사: 짧은 몸이 작아 보이지 않게 처음부터 바짝 붙은 광각이다. 발치에서 올려다보다 무기를 휘두르는 순간(strike초) 렌즈가 무기에 스치도록 파고든다.
 * 화살과 빛덩이는 밀려나는 카메라를 따라잡아 덮친다. t는 컷인이 끝나기 전에는 음수다.
 */
export function releaseShot(assault: Assault, t: number, strike: number, center: number, span: number, aspect: number): Shot {
  const s = finite(t), wide = assault === 'beam' ? Math.sqrt(portrait(aspect)) : portrait(aspect), { from, to, recoil } = RELEASE[assault];
  const rush = clamp01((s + RELEASE_LEAD) / (strike + RELEASE_LEAD)) ** 2, since = Math.max(0, s - strike), blow = 1 - Math.exp(-since / .07);
  const at = (i: number): number => mix(from[i], to[i], rush), pair = assault === 'beam';
  const dist = mix((from[0] + (pair ? 0 : .3 * span)) * wide, to[0] * wide, rush) + recoil * blow, focus = pair ? PAIR : center * (1 - rush);
  // 동료가 선 쪽의 반대편에서 찍어 주인공 앞을 가리지 않는다
  const side = center < 0 && !pair ? -1 : 1, angle = mix(from[1] * side, to[1], rush);
  return {
    ahead: Math.cos(angle) * dist, right: focus + Math.sin(angle) * dist, up: at(2),
    lookAhead: 0, lookRight: focus, lookUp: at(3), fov: at(4) + 10 * blow, roll: mix(from[5] * side, to[5], rush) * (1 + .9 * blow),
  };
}

/** 화살과 빛덩이가 렌즈에 닿기까지(휘두른 뒤 초). */
export const COVER_SECONDS = .3;
/** 무기에서 렌즈까지 온 몫: 놓인 순간은 눈에 보일 만큼 느리다가 갑자기 덮친다. 빛덩이는 얼굴을 가리지 않게 더 늦게 온다. */
export function lensTravel(assault: Assault, since: number): number {
  const k = clamp01(finite(since) / COVER_SECONDS);
  return assault === 'orb' ? .2 * k + .8 * k ** 3 : .62 * k + .38 * k ** 4;
}

/** 비행이 시작된 뒤 찢긴 화면이 완전히 사라지기까지(초). */
export const TEAR_SECONDS = .3;
export interface Tear { enter: number; open: number; }
/** 화면 속에서 화살이 박히는 자리(화면 높이를 1로 잰 가로·세로 치우침). 렌즈를 비껴 겨눠야 화살대가 뒤로 뻗어 보인다. */
export const ARROW_HIT = { x: .12, y: -.14 } as const;

/** 화면 찢기의 박자. since: 무기를 휘두른 뒤 흐른 초, gone: 비행으로 넘어간 뒤 흐른 초(아직이면 음수). enter: 선·금·불길, open: 틈. */
export function tearAt(assault: Assault, since: number, gone: number, out: Tear): Tear {
  const k = clamp01(gone / TEAR_SECONDS);
  if (assault === 'blade') {
    out.enter = gone >= 0 ? 1 : clamp01((since - .035) / .075);
    // 베인 뒤 잠깐 어긋난 채 버티다가 벌어진다
    out.open = gone >= 0 ? .076 + 1.5 * k ** 1.6 : .016 * clamp01((since - .05) / .05) + .06 * ramp(.2, RELEASE_AFTER, since);
  } else if (assault === 'arrow') {
    out.enter = gone >= 0 ? 1 : clamp01((since - COVER_SECONDS + .02) / .05);
    out.open = gone >= 0 ? .02 + 1.15 * k ** 1.35 : .02 * clamp01((since - COVER_SECONDS) / .04);
  } else {
    out.enter = gone >= 0 ? 1 : clamp01((since - COVER_SECONDS + .05) / .08);
    out.open = gone >= 0 ? 2.5 * k ** 1.5 : 0;
  }
  return out;
}

/** 멎은 동안 카메라가 폭심으로 다가가는 거리의 몫. */
const CREEP = .55;
/** 명중 연출이 다루는 폭발 반지름(m)의 한계. 실제 피해 범위와는 상관없다. */
export const visualBlast = (radius: number): number => Math.min(26, Math.max(11, finite(radius)));

/**
 * 명중: 멎은 순간은 폭심 바로 앞, 풀리면 충격에 떠밀려 땅바닥 높이에서 올려다보고, 가라앉으며 천천히 떠오른다.
 * 기술이 막 지나와 비어 있는 길(반폭 lane) 안에 머물러 나무나 몬스터가 화면을 막지 않는다. 멎은 동안에도 폭심으로 파고든다(CREEP).
 */
export function impactShot(t: number, freeze: number, radius: number, lane: number, aspect: number): Shot {
  const s = Math.max(0, finite(t)), R = radius, far = portrait(aspect);
  const push = 1 - Math.exp(-Math.max(0, s - freeze) / .2), crane = ramp(.75, 2.5, s);
  const back = (mix(1.2, 2.25, push) + .75 * crane) * R * far * (1 + CREEP * (1 - Math.min(1, s / Math.max(1e-3, freeze))) ** 1.6);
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

/**
 * 이어서 움직이는 컷의 길이(초). SWING: 무기를 휘두르는 순간의 흑백, FUSE: 네 신수가 합쳐지며 색이 빠졌다 터지는 시간,
 * BLAST: 명중의 흑백이 색으로 돌아오는 시간, BLAST_FREEZE: 그 안에서 폭발이 부풀기 시작하는 때.
 */
export const SWING_SECONDS = .29, FUSE_SECONDS = .42, BLAST_SECONDS = .54, BLAST_FREEZE = .28;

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
