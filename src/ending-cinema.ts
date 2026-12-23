// 엔딩의 시간표와 움직임(순수 계산): 합동기가 마왕성에 닿은 순간(0초)부터 침실로 돌아가기까지.
// 결계에 꽂힌다 → 봉인 넷이 떠오르고, 신수가 한 마리씩 제 봉인을 들이받아 깨뜨린다 → 성문을 뚫고 복도를 달린다 → 마왕이 두 손으로 막는다
// → 빛에 삼켜져 손끝부터 먼지가 된다 → 왕관만 남아 떨어진다 → 하늘이 열리고 성이 무너진다.
// 화면은 모두 이 시각만으로 정해진다. 앞 프레임을 기억하지 않으므로 건너뛰거나 느려져도 같은 순간에 같은 그림이 나온다.

export const ENDING = {
  /** 결계에 네 신수의 봉인이 떠오르는 때 */
  mark: .36,
  /** 봉인 넷이 깨지는 박자(점점 빨라진다), 결계가 산산조각 나는 때, 성문에 닿는 때, 복도로 들어서는 때 */
  seals: [1.2, 1.82, 2.4, 2.94], shatter: 3.32, gate: 3.82, hall: 4.28,
  /** 마왕이 받아 낸다 · 이를 악문 얼굴 · 다시 옆모습 · 버티지 못한다 · 빛 속 */
  clash: 5.2, grit: 5.9, wide: 6.56, give: 7, void: 7.2,
  /** 먼지가 되기 시작해 끝나는 때, 고요한 방, 왕관이 바닥에 닿는 때, 왕관마저 흩어지는 때 */
  dust: 8.36, dusted: 11.26, hush: 11.86, crown: 12.51, scatter: 14.01,
  /** 하늘이 열린다 · 성이 무너진다 · 집 */
  sky: 14.76, fall: 15.51, home: 19.01,
} as const;

/** 막힌 결계(넷이 모두 깨어나지 않았을 때)의 길이(초)와 기술이 결계에 닿는 때. */
export const BLOCKED_SECONDS = 4.6, BLOCKED_HIT = 1.25;

export type EndingShot = 'ward' | 'dive' | 'nave' | 'clash' | 'grit' | 'void' | 'hush' | 'sky' | 'home';
const SHOTS: readonly (readonly [number, EndingShot])[] = [
  [ENDING.home, 'home'], [ENDING.sky, 'sky'], [ENDING.hush, 'hush'], [ENDING.void, 'void'], [ENDING.wide, 'clash'], [ENDING.grit, 'grit'], [ENDING.clash, 'clash'],
  [ENDING.hall, 'nave'], [ENDING.shatter, 'dive'], [-Infinity, 'ward'],
];
export const endingShot = (t: number): EndingShot => SHOTS.find(([at]) => t >= at)![1];
/** 왕좌 방을 그리는 장면인가(나머지는 들판의 마왕성이다). */
export const inHall = (s: EndingShot): boolean => s === 'nave' || s === 'clash' || s === 'grit' || s === 'void' || s === 'hush';

export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** a에서 b까지 부드럽게 0..1 */
export const ramp = (v: number, a: number, b: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
/** 확 나갔다가 멎는다 */
export const rush = (v: number, a: number, b: number): number => 1 - (1 - clamp01((v - a) / (b - a))) ** 3;
/** at에서 치솟았다가 fall초로 가라앉는 충격(그 전에는 0) */
export const kick = (t: number, at: number, fall: number, rise = .02): number => (t < at ? 0 : Math.min(1, (t - at) / rise) * Math.exp(-(t - at) / fall));

/** 막아 선 마왕을 광선이 박자마다 다시 밀어붙이는 때(점점 세진다). 마지막 한 번이 버티지 못하는 순간(give)이다. */
export const SURGES: readonly number[] = [ENDING.clash + .36, ENDING.grit + .22, ENDING.wide + .02];
/** 밀어붙이는 힘 0..1쯤: 박자에 치솟았다가 가라앉는다. */
export const surge = (t: number): number => SURGES.reduce((sum, at, i) => sum + (.7 + .15 * i) * kick(t, at, .16, .04), 0);
/**
 * i번째 신수가 제 봉인을 깨뜨리는 움직임. 한 마리씩 차례로 나선다:
 * 광선에서 뛰쳐나와 봉인 앞에 크게 버텨 서고(away 0→1) → 한 번 웅크렸다가(dash가 살짝 음수) → 들이받아(dash 1, 봉인의 박자) → 그대로 뚫고 → 광선으로 돌아간다(away 1→0).
 */
export interface Strike { away: number; dash: number; }
/** 뛰쳐나오기 시작하는 때와 내닫기 시작하는 때(봉인의 박자보다 앞선 초), 다 돌아온 때(뒤진 초) */
export const STRIKE_OUT = .45, STRIKE_DASH = .13, STRIKE_HOME = .38;
export function sealStrike(i: number, t: number): Strike {
  const at = ENDING.seals[i], run = clamp01((t - at + STRIKE_DASH) / STRIKE_DASH);
  return {
    away: rush(t, at - STRIKE_OUT, at - STRIKE_DASH - .06) * (1 - ramp(t, at + .13, at + STRIKE_HOME)),
    dash: run * run - .16 * ramp(t, at - STRIKE_DASH - .14, at - STRIKE_DASH) * (1 - run) + .3 * rush(t, at, at + .14),
  };
}

// ── 광선의 끝 ─────────────────────────────────────────────────────

/** 결계의 앞면과 성문의 앞면(성 앞 바닥을 원점으로 집 쪽 거리, m). */
export const WARD_FACE = 149, GATE_FACE = 25;
/** 들판에서 광선 끝의 자리: 결계에 박혀 조금씩 파고들다가, 깨지는 순간 튀어 나가 성문에서 한 번 걸리고 안으로 사라진다. */
export function beamTip(t: number): number {
  const { shatter, gate, hall } = ENDING;
  if (t < shatter) return WARD_FACE - 1.2 * ramp(t, 0, .2) + 1.6 * kick(t, .02, .1) - ENDING.seals.reduce((sum, at) => sum + .9 * rush(t, at, at + .1), 0);
  if (t < gate) return mix(WARD_FACE - 4.8, GATE_FACE, ((t - shatter) / (gate - shatter)) ** 1.5);
  const k = (t - gate) / (hall - gate);
  return GATE_FACE - 1.5 * ramp(k, 0, .12) - 86 * clamp01((k - .1) / .9) ** 1.6;
}

/** 복도 끝에서 마왕이 받아 내는 자리까지, 그리고 밀려나는 동안의 광선 끝(왕좌 앞이 0, m). */
export const NAVE_FROM = 196, BRACE = 19;
export function hallTip(t: number): number {
  const { hall, clash } = ENDING, k = Math.max(0, (t - hall) / (clash - hall));
  return k < 1 ? mix(NAVE_FROM, BRACE, k ** 1.12) : BRACE - slide(t);
}
/** 마왕이 뒤로 밀려난 거리(m): 부딪혀 주르륵, 버티다가, 끝내 왕좌까지. */
export function slide(t: number): number {
  const { clash, give } = ENDING;
  return 5.2 * rush(t, clash, clash + .3) + SURGES.reduce((sum, at) => sum + .8 * rush(t, at, at + .16), 0) + 5.5 * ramp(t, give - .16, give + .2) ** 2;
}

/** 광선의 크기 배율: 결계 앞에서는 성만큼 크고, 성문을 지나 복도에 맞게 줄어든다. */
export const beamSize = (t: number): number => mix(mix(6.4, 2.65, ramp(t, ENDING.shatter, ENDING.hall)), 2, ramp(t, ENDING.hall, ENDING.clash));

/**
 * 들판에서 합동기를 쫓던 카메라(chase.ts teamView)의 구도를 광선 크기 1에 맞춰 잰 값: 광선 끝에서 오른쪽·위·뒤로 떨어진 눈, 바라보는 자리의 높이와 앞쪽 거리(m), 화각(도).
 * 비행부터 결계, 성문, 복도까지 이 구도 하나로 달린다. 크기에 맞춰 함께 늘어나므로 장면이 바뀌어도 광선은 화면 속 같은 자리에 같은 각도로 있다.
 */
export const CHASE = { eye: [4.2, -1.1, 18.5], look: [.6, -9.5], fov: 66 } as const;
export function chaseOffset(t: number): readonly [number, number, number] {
  const k = beamSize(t) * chaseZoom(t), [x, y, z] = CHASE.eye;
  return [x * k, y * k, z * k];
}

/** 각도는 그대로 둔 채 다가선 몫(1보다 작을수록 가깝다): 박히는 순간 살짝, 봉인이 하나 깨질 때마다 한 걸음씩 파고들고, 뚫리는 순간 제 거리로 튕겨 나간다. */
export function chaseZoom(t: number): number {
  const { seals, shatter } = ENDING;
  const steps = seals.reduce((sum, at) => sum + .045 * rush(t, at, at + .14), 0);
  return mix(1 - .03 * rush(t, 0, .3) - steps, 1, ramp(t, shatter, shatter + .5));
}

// ── 소멸 ──────────────────────────────────────────────────────────

/** 먼지가 몸을 훑고 간 정도: 0이면 손끝, 1이면 뿔 끝. 처음엔 머뭇거리다 얼굴에서 다시 느려진다. 시작 전에는 음수. */
export function dustFront(t: number): number {
  const { dust, dusted } = ENDING;
  if (t < dust) return -.2;
  const k = clamp01((t - dust) / (dusted - dust));
  return mix(-.06, 1.08, .55 * k + .45 * k * k * (3 - 2 * k) - .1 * Math.sin(k * Math.PI * 2) * .5);
}

/** 떨어지는 왕관: 바닥에서의 높이(m), 기울기(라디안), 돈 각, 지금 막 부딪혔는가. s: 바닥에 처음 닿은 뒤 흐른 초(그 전에는 음수). */
export interface Fall { up: number; tilt: number; spin: number; }
const GRAVITY = 62;
/** 튀어 오른 높이(m)의 차례. 마지막 뒤에는 테를 따라 구르며 멎는다. */
const HOPS = [2.6, .7, .16] as const;
const hopSeconds = (h: number): number => 2 * Math.sqrt(2 * h / GRAVITY);
/** 왕관이 바닥을 치는 때들(처음 닿은 뒤 초). 소리도 이 박자를 쓴다. */
export const CLINKS: readonly number[] = HOPS.reduce<number[]>((at, h) => [...at, at[at.length - 1] + hopSeconds(h)], [0]);
export function crownFall(s: number): Fall {
  if (s < 0) return { up: GRAVITY * s * s / 2 + 9 * -s, tilt: .5 + 1.5 * s, spin: 5 * s };
  for (let i = 0; i < HOPS.length; i++) {
    const from = CLINKS[i], to = CLINKS[i + 1];
    if (s >= to) continue;
    const u = (s - from) / (to - from), side = i % 2 ? -1 : 1;
    return { up: 4 * HOPS[i] * u * (1 - u), tilt: side * mix(.5, .34, i / 2) * (.6 + .4 * Math.cos(u * Math.PI)), spin: 5 * s };
  }
  const rest = s - CLINKS[HOPS.length], hold = Math.exp(-rest / .2);
  // 테로 구르며 점점 잦게 떨다가 멎는다
  return { up: 0, tilt: .3 * hold * Math.cos(16 * rest + 30 * rest * rest), spin: 5 * (CLINKS[HOPS.length] + .28 * (1 - Math.exp(-rest / .28))) };
}

/** 세로로 긴 화면에서는 화각을 벌려 같은 폭을 담는다. */
export const lens = (fov: number, aspect: number): number => Math.min(96, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(1, 1.3 / Math.max(.3, aspect))) * 180 / Math.PI);
/** 여러 주파수가 섞인 손떨림 -1..1 */
export const tremor = (t: number, seed: number): number => .55 * Math.sin(t * 61 + seed * 7.1) + .3 * Math.sin(t * 97 + seed * 3.7) + .15 * Math.sin(t * 151 + seed);
