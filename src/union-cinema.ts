// 합동기의 세계 안 연출(순수 계산): 발동 → (얼굴 컷인) → 발사 → 비행(그대로) → 명중.
// 카메라 자리는 모두 기준점에서 발사 방향으로 잰 거리(m)다. 비행 속도와 추적 카메라에는 손대지 않는다.
import type { ClassId, SpectacleTuning } from './sim/types';
import { DUO_THRUST, FOUR_STRIKE, SQUAD_CUT, TRIO_FINISH, TRIO_STRIKES, cutActTime } from './spectacle';
import { STRIKE_AT } from './render/hero-pose';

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
/** 카메라가 얼굴에 닿는 때. 노려보는 이 얼굴이 그대로 얼굴 컷인의 첫 화면이 된다. */
export const IGNITE_GLARE = .925;

/** 전투 표정: 노려보기(이를 악문다), 포효. 입은 발동부터 줄곧 다물고 있다가 마지막 한 방에서 한 번만 벌린다. */
export type BattlePose = 'glare' | 'focus' | 'roar';
/** 발사: 노려보며 달려들다 무기를 휘두르기 직전(칼은 슬로모션이 시작될 때)부터 포효한다. */
export const releaseFace = (t: number, strike: number): BattlePose => (t < strike - .05 ? 'glare' : 'roar');

/** 부른 동료 가운데 i번째가 뛰어내려 땅에 닿는 때(발동한 뒤 초). */
export const landAt = (i: number): number => .26 + .12 * i;
/** 뛰어내리는 동안의 높이(m)와 바깥쪽으로 벗어난 거리(m), 땅에 닿은 뒤 눌렸다 펴지는 세로 배율. t: 발동한 뒤 초. */
export function leapIn(i: number, t: number): { up: number; out: number; squash: number } {
  const land = landAt(i), u = clamp01(finite(t) / land), since = t - land;
  if (since < 0) return { up: 4.6 * (1 - u ** 1.7), out: 1.5 * (1 - u), squash: 1.14 };
  return { up: 0, out: 0, squash: 1 - .3 * Math.exp(-since / .07) * Math.cos(since * 21) };
}
/** 기운이 한 번 더 터지는 충격 0..1: 확 치솟았다가 가라앉는다. since: 터진 뒤 초. */
export const igniteShock = (since: number): number => (since > 0 ? ramp(0, .09, since) * Math.exp(-Math.max(0, since - .09) / .24) : 0);

/**
 * 발동: 끊지 않고 한 대로 찍는다. 발치로 낮게 미끄러져 들어와 용사들 앞을 옆으로 돌며 쉬지 않고 다가가고, 기운이 터질 때 화각이 왈칵 벌어졌다가,
 * 돌던 방향 그대로 주인공 얼굴로 파고든다. 짧은 몸이 작아 보이지 않게 물러나지 않는다. 모든 값이 부드럽게 이어져 화면이 튀지 않는다.
 * k 0..1, center·span: 대형 한가운데의 오른쪽 치우침과 반폭(m), seconds: 발동 장면의 길이, side: 도는 방향(-1이면 반대쪽에서 시작해 얼굴의 반대편에서 끝난다).
 */
export function ignitionShot(k: number, center: number, span: number, aspect: number, seconds = 2.2, side: 1 | -1 = 1): Shot {
  const far = portrait(aspect) * (1 + .24 * span), t = clamp01(finite(k));
  const arrive = 1 - (1 - clamp01(t / .34)) ** 3, swing = ramp(0, .96, t), creep = ramp(.2, .8, t), dive = ramp(IGNITE_DIVE, .97, t);
  const shock = igniteShock((t - IGNITE_BURST) * seconds);
  const angle = side * mix(.5, -.36, swing), dist = mix((mix(4.1, 2.5, arrive) - .3 * creep) * far, 1.7, dive), focus = center * (1 - dive);
  return {
    ahead: Math.cos(angle) * dist, right: focus + Math.sin(angle) * dist, up: mix(mix(.16, .27, arrive) + .06 * creep, .95, dive),
    lookAhead: 0, lookRight: focus, lookUp: mix(mix(.4, .98, arrive) + .1 * creep, 1.08, dive),
    fov: mix(mix(64, 52, arrive) + 6.8 * shock, 33, dive), roll: side * mix(-.19, .13, swing) * (1 - dive),
  };
}

/** 기술이 출발한 뒤 비행으로 넘어가기까지(초). 2인은 내지르자마자 떠난다. */
export const RELEASE_AFTER = .34;
/** 컷인의 마지막 폭발이 찢어지며 뒤가 보이는 동안 카메라가 먼저 출발하는 시간(초). */
export const RELEASE_LEAD = .3;

/**
 * 발사 장면이 카메라를 덮치는 방식. 2인은 맨손으로 함께 쏘는 에네르기파(beam), 3인은 마지막까지 기다린 주인공의 무기다:
 * 칼날이 화면을 가르거나(blade), 화살이 렌즈에 박히거나(arrow), 빛덩이가 삼킨다(orb).
 */
export type Assault = 'beam' | 'blade' | 'arrow' | 'orb';
export type Finisher = Exclude<Assault, 'beam'>;
const finisherOf = (lead: ClassId): Finisher => lead === 'sword' ? 'blade' : lead === 'archer' ? 'arrow' : 'orb';
export const assaultOf = (lead: ClassId, count: number): Assault => count === 2 ? 'beam' : finisherOf(lead);
/** 2인이 손바닥을 끝까지 내지르는 때(발사 박자의 초). 앞뒤로 선 얼굴 컷인 속에서 그대로 쏘므로 준비 동작이 따로 없다. */
export const BEAM_AT = .05;
/** 2인의 얼굴 컷인 가운데 발사 박자와 겹치는 마지막 부분(초): 내지르고, 빛이 화면을 삼키고, 비행으로 넘어갈 때까지. */
export const BEAM_SECONDS = BEAM_AT + RELEASE_AFTER;

/** 3인: 비행으로 넘어가는 때(발사 박자의 초). */
const endOf = (assault: Finisher): number => TRIO_FINISH[assault].launch + RELEASE_AFTER;
/** 3인: 무기를 휘두른 뒤 비행으로 넘어가기까지(초). */
export const finishAfter = (assault: Finisher): number => endOf(assault) - TRIO_FINISH[assault].strike;

/** 마무리의 슬로모션 [발사 박자의 초, 공격 동작의 초]. 칼은 잠깐 벼르다 단숨에 끝까지 휘둘러 멈추고, 화살과 빛덩이는 놓은 뒤가 느리다. */
const SLOW: Record<Finisher, readonly (readonly [number, number])[]> = {
  blade: [[0, 0], [.13, .1], [TRIO_FINISH.blade.strike, STRIKE_AT], [TRIO_FINISH.blade.strike + .035, .201], [endOf('blade'), .205]],
  arrow: [[0, 0], [TRIO_FINISH.arrow.strike, STRIKE_AT], [endOf('arrow'), .36]],
  orb: [[0, 0], [TRIO_FINISH.orb.strike, STRIKE_AT], [endOf('orb'), .42]],
};
/** 발사 박자 t초에 공격 동작이 나아간 초. */
export function finishPose(assault: Finisher, t: number): number {
  const keys = SLOW[assault], s = Math.max(0, finite(t));
  let i = 1;
  while (i < keys.length - 1 && s > keys[i][0]) i++;
  const [t0, p0] = keys[i - 1], [t1, p1] = keys[i];
  return p0 + (p1 - p0) * (s - t0) / (t1 - t0);
}
/**
 * 동작이 posed초까지 나아갔고 due초까지 나아가야 할 때 이번 프레임에 나아갈 초. 프레임 길이를 쓰지 않으므로 화면 주사율이 달라도
 * 같은 때에 같은 자세가 된다. 무기가 정면을 향하는 순간(STRIKE_AT)은 건너뛰지 않고 한 번 그린다(동작들도 거기서 한 번 멈춘다).
 */
export function poseStep(posed: number, due: number): number {
  const to = posed < STRIKE_AT && due > STRIKE_AT - 1e-4 ? STRIKE_AT + 1e-6 : due;
  return Math.max(0, to - posed);
}

/**
 * 처음과 휘두르는 순간의 [거리, 옆으로 돈 각(오른쪽 +), 눈높이, 바라보는 높이, 화각, 기울기]와, 휘두른 뒤에도 끝까지 파고드는 [거리, 화각].
 * 처음 각은 동료가 오른쪽에 선 대형의 값이고, 왼쪽에 서면 뒤집는다. 끝 각은 그 직업의 얼굴이 보이는 쪽이다.
 */
type Frame = readonly [number, number, number, number, number, number];
const RELEASE: Record<Finisher, { from: Frame; to: Frame; close: readonly [number, number] }> = {
  blade: { from: [1.45, -.16, .3, .92, 76, .15], to: [1.2, -.2, .56, 1.06, 84, -.1], close: [1, 72] },
  arrow: { from: [1.45, -.24, .3, .9, 76, .15], to: [1.2, .3, .56, .9, 82, -.1], close: [1.1, 56] },
  // 앞으로 뛰어들며 지팡이를 내밀므로 물러서서 받고, 화각으로 당긴다
  orb: { from: [2, -.12, .28, .92, 78, .14], to: [2.55, -.14, .5, .95, 62, -.1], close: [2.35, 48] },
};

/**
 * 3인의 발사: 짧은 몸이 작아 보이지 않게 처음부터 바짝 붙은 광각이다. 발치에서 올려다보다 무기를 휘두르는 순간(strike초) 렌즈가 무기에 스치도록 파고들고,
 * 칼날이 지나가고 화살이 날아오는 동안에도 물러나지 않고 끝까지 당긴다. t는 컷인이 끝나기 전에는 음수다.
 */
export function releaseShot(assault: Finisher, t: number, strike: number, center: number, span: number, aspect: number): Shot {
  const s = finite(t), wide = portrait(aspect), { from, to, close } = RELEASE[assault];
  const rush = clamp01((s + RELEASE_LEAD) / (strike + RELEASE_LEAD)) ** 2, since = Math.max(0, s - strike), blow = 1 - Math.exp(-since / .07), near = Math.min(1, since / finishAfter(assault));
  const at = (i: number): number => mix(from[i], to[i], rush);
  const dist = mix((from[0] + .2 * span) * wide, mix(to[0], close[0], near) * wide, rush), focus = center * (1 - rush);
  // 동료가 한쪽에만 섰으면 그 반대편에서 찍어 주인공 앞을 가리지 않고, 양옆에 고르게 섰으면 처음부터 얼굴이 보이는 쪽에서 찍는다
  const side = Math.abs(center) < .25 ? (Math.sign(to[1]) === Math.sign(from[1]) ? 1 : -1) : center < 0 ? -1 : 1, angle = mix(from[1] * side, to[1], rush);
  return {
    ahead: Math.cos(angle) * dist, right: focus + Math.sin(angle) * dist, up: at(2),
    lookAhead: 0, lookRight: focus, lookUp: at(3), fov: mix(at(4), close[1], near), roll: mix(from[5] * side, to[5], rush) * (1 + .9 * blow),
  };
}

/** 4분할에서는 네 명이 각자 3인 마무리의 주인공이다. 타격 시각을 맞추고, 끝난 동작은 마지막 자세에서 멈춘다. */
export function fourFinisher(cls: ClassId, age: number) {
  const kind = finisherOf(cls), strike = TRIO_FINISH[kind].strike;
  const t = Math.min(endOf(kind), strike + (age - FOUR_STRIKE.hit));
  return {
    attack: t < 0 ? null : finishPose(kind, t),
    face: releaseFace(t, strike),
    shot: releaseShot(kind, t, strike, 0, 0, 1.6),
  };
}

/** 2인의 빛이 렌즈에 닿기까지(내지른 뒤 초). */
export const COVER_SECONDS = .3;
/** 날아오는 것이 렌즈에 닿기까지(휘두른 뒤 초). */
export const coverSeconds = (assault: Assault): number => (assault === 'beam' ? COVER_SECONDS : finishAfter(assault) - .04);
/** 무기에서 렌즈까지 온 몫: 놓인 순간은 눈에 보일 만큼 느리다가 갑자기 덮친다. 빛덩이는 얼굴을 가리지 않게 더 늦게 온다. */
export function lensTravel(assault: Assault, since: number): number {
  const k = clamp01(finite(since) / coverSeconds(assault));
  return assault === 'orb' ? .1 * k + .9 * k ** 3.5 : .5 * k + .5 * k ** 3;
}

/** 비행이 시작된 뒤 찢긴 화면이 완전히 사라지기까지(초). 깨진 조각은 튀어나오는 신수의 얼굴 곁을 지나 더 오래 날아간다. */
export const tearSeconds = (assault: Assault): number => (assault === 'blade' ? .3 : .52);
/** 깨진 조각이 튀기 전에 금이 번지는 시간(초). */
const CRACK_SECONDS = .05;
export interface Tear { enter: number; open: number; }
/** 화면 속에서 화살이 박히는 자리(화면 높이를 1로 잰 가로·세로 치우침). 렌즈를 비껴 겨눠야 화살대가 뒤로 뻗어 보인다. */
export const ARROW_HIT = { x: .2, y: -.16 } as const;

/** 화면 찢기의 박자. since: 무기를 휘두른 뒤 흐른 초, gone: 비행으로 넘어간 뒤 흐른 초(아직이면 음수). enter: 선·금·불길, open: 틈. */
export function tearAt(assault: Assault, since: number, gone: number, out: Tear): Tear {
  const k = clamp01(gone / tearSeconds(assault)), cover = coverSeconds(assault), burst = 1.5 * clamp01((gone - CRACK_SECONDS) / (tearSeconds(assault) - CRACK_SECONDS)) ** 1.25;
  if (assault === 'blade') {
    out.enter = gone >= 0 ? 1 : clamp01((since - .035) / .12);
    // 베인 뒤 잠깐 어긋난 채 버티다가 벌어진다
    out.open = gone >= 0 ? .116 + 1.5 * k ** 1.6 : .016 * clamp01((since - .08) / .06) + .1 * ramp(.2, finishAfter('blade'), since);
  } else if (assault === 'arrow') {
    out.enter = gone >= 0 ? 1 : clamp01((since - cover + .02) / .05);
    out.open = gone >= 0 ? .02 + burst : .02 * clamp01((since - cover) / .04);
  } else {
    out.enter = gone >= 0 ? 1 : clamp01((since - cover + .05) / .08);
    out.open = gone >= 0 ? .02 * clamp01(gone / CRACK_SECONDS) + burst : 0;
  }
  return out;
}

/**
 * 명중의 폭발이 터지는 박자 [부풀기 시작한 뒤 흐른 초, 흔들림]. 인원수마다 모양이 다르다(render/union-nova.ts):
 * 2인은 돔이 부풀었다가 한 점에서 섬광이 되고, 3인은 세 번 잇따라 터지고, 4인은 기둥이 솟은 뒤 한 번 더 터진다.
 */
export const NOVA_BEATS: Record<2 | 3 | 4, readonly (readonly [at: number, shake: number])[]> = {
  2: [[0, .8], [1.12, 1]], 3: [[0, .6], [.17, .7], [.36, 1]], 4: [[0, 1], [.72, .9]],
};

/** 멎은 동안 카메라가 폭심으로 다가가는 거리의 몫. */
const CREEP = .55;
/** 명중 연출이 다루는 폭발 반지름(m)의 한계. 실제 피해 범위와는 상관없다. */
export const visualBlast = (radius: number): number => Math.min(26, Math.max(11, finite(radius)));

/**
 * 명중: 멎은 순간은 폭심 바로 앞, 풀리면 충격에 떠밀려 땅바닥 높이에서 올려다보고, 가라앉으며 천천히 떠오른다.
 * 기술이 막 지나와 비어 있는 길(반폭 lane) 안에 머물러 나무나 몬스터가 화면을 막지 않는다. 멎은 동안에도 폭심으로 파고든다(CREEP).
 */
export function impactShot(t: number, freeze: number, radius: number, lane: number, aspect: number, count = 3): Shot {
  const s = Math.max(0, finite(t)), R = radius, far = portrait(aspect);
  const push = 1 - Math.exp(-Math.max(0, s - freeze) / .2), crane = ramp(.75, 2.5, s);
  // 2인은 부푸는 돔에 파고들다가 섬광에 떠밀리고, 4인은 하늘로 솟는 기둥이 다 보이게 더 물러나 올려다본다
  const burst = s - freeze, wide = count === 4 ? .66 : count === 3 ? .2 : .3, look = count === 4 ? .5 : 0;
  const chase = count === 2 ? .45 * ramp(.3, NOVA_BEATS[2][1][0], burst) - .5 * ramp(NOVA_BEATS[2][1][0], NOVA_BEATS[2][1][0] + .3, burst) : 0;
  const back = (mix(1.2, 2.25 + wide, push) - chase + .75 * crane) * R * far * (1 + CREEP * (1 - Math.min(1, s / Math.max(1e-3, freeze))) ** 1.6);
  return {
    ahead: -back, right: Math.min(lane * .7, R * .3) * (1 + .8 * crane), up: mix(mix(.085, .13, push), .62, crane) * R + .4,
    lookAhead: 0, lookRight: 0, lookUp: (mix(mix(.34, .68, push), .8, crane) + look * push) * R, fov: mix(48, 62, push) - 6 * crane, roll: mix(.15, .055, push) * (1 - crane),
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

/** 얼굴 컷인의 타격 박자(진행률)와 세기. 소리(audio/director)의 박자와 같다(2인의 마지막 소리는 그 직전의 함성이고, 내지르는 소리는 game.ts가 낸다). */
const PUNCHES: Record<number, readonly (readonly [number, number])[]> = {
  // 마지막은 손바닥을 내지르는 순간이다
  2: [[.26, .5], [.58, .7], [DUO_THRUST.out, 1]],
  3: [[TRIO_STRIKES[0], .7], [TRIO_STRIKES[1], .7], [TRIO_STRIKES[2], 1]],
  // 동료의 칸 셋이 꽂히고, 넷이 노려보고, 차례로 포효하고, 함께 들이밀고, 신수가 칸을 찢는다(render/squad-cut.ts SQUAD_BEATS와 같은 때)
  4: [[.0967, .4], [.14, .4], [.19, .5], [SQUAD_CUT.eyes, .45], [SQUAD_CUT.cry, .8], [.4828, .5], [.5001, .5], [.5175, .6], [.5567, .45], [.5971, .55], [.6478, .65], [SQUAD_CUT.guardian, 1]],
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
