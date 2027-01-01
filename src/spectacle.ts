// 연출 단계와 세기(순수, DOM·three 없음, 단위 테스트 대상). 화면 연출만 정하고 규칙·골드에는 손대지 않는다.
// 진행(산 노드 레벨 합) → 단계 0..4. 새 게임은 0(게이지와 무기 빛뿐)이고 노드를 살수록 차지·컷인·속도감·파괴가 강해진다.
// 숫자는 모두 balance.json의 spectacle에서 읽는다.
import type { SpectacleTuning } from './sim/types';

export type { SpectacleTuning };

export const MAX_TIER = 4;

/** 3인 컷인 진행률. 왼쪽 동료, 오른쪽 동료, 주인공의 타격 순간을 카메라·동작·빛·소리가 공유한다. */
export const TRIO_STRIKES = [.25, .5, .79] as const;

/** 2인 컷인에서 앞 영웅이 손을 뒤로 당겼다가 끝까지 내지르는 구간(동작 진행). out에서 손바닥의 빛이 터진다. */
export const DUO_THRUST = { pull: .745, push: .822, out: .854 } as const;
/** 2인이 함께 입을 벌리는 때(동작 진행): 손을 당기기 직전. 빛이 터질 때까지 0.4초쯤 외친다. */
export const DUO_SHOUT = .69;

/**
 * 3인의 마무리(발사 박자의 초). 무기가 카메라를 덮치는 순간을 슬로모션으로 늘려 보인다.
 * strike: 무기를 휘두르거나 놓는 때, launch: 실제 기술이 출발하는 때. 출발한 뒤 비행 카메라로 넘어가기까지는 다른 공격과 같다.
 */
export const TRIO_FINISH = {
  blade: { strike: .2, launch: .28 },
  arrow: { strike: .22, launch: .4 },
  orb: { strike: .22, launch: .4 },
} as const;

/**
 * 넷이 함께 쏘는 컷인의 시간표(초): 눈매에서 무기를 쥔 손으로 옮겨(grip) 빠져나오며 함께 공격하고(hit), 저마다 제 칸을 깨뜨리고,
 * 숨을 죽였다가(gathered) 네 칸이 한꺼번에 터진다(burst).
 */
export const FOUR_STRIKE = {
  gaze: .325, grip: .45, tight: .55, pull: .67,
  hit: .81, crack: .825, gathered: 1.035, burst: 1.21,
} as const;

/** 4인 컷인 안에서 공유하는 동작과 신수 전환 시점. */
export const SQUAD_CUT = { eyes: .4, cry: .464, guardian: .70 } as const;

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

/** 단계별 배열에서 그 단계의 값(범위 밖은 끝 값). */
export function perTier(values: number[], tier: number): number {
  const i = Math.min(values.length - 1, Math.max(0, Math.floor(tier)));
  return values[i];
}

/** 산 노드 레벨 합 → 단계(0..4). */
export function spectacleTier(levels: Record<string, number>, t: SpectacleTuning): number {
  let sum = 0;
  for (const k in levels) { const v = levels[k]; if (Number.isFinite(v) && v > 0) sum += v; }
  const th = t.tierLevels;
  let tier = 0;
  while (tier < MAX_TIER && sum >= th[tier + 1]) tier++;
  return tier;
}

/** 연출이 한 판에 더할 수 있는 실제 시간(초)의 최악: 합동기 발동 + 가장 긴 컷인(3인은 기술이 출발하기까지의 마무리 포함) + 멈춤 예산 + 합동기 명중의 여운. */
export function spectacleExtraSeconds(t: SpectacleTuning): number {
  const trio = cutInSeconds(3, t) + Math.max(...Object.values(TRIO_FINISH).map((f) => f.launch));
  return t.union.igniteSeconds + Math.max(t.cutIn.maxSeconds, trio) + t.hitStop.runBudget + t.union.lingerSeconds;
}

/** 차지 연출 층의 세기(0..1). 흔들림(shake)은 spectacle.shake가 이미 곱해져 있다. */
export interface ChargeLayers {
  /** 화면 가장자리 직업 색 빛(확대된 차지 화면에서도 보이는 단계 1의 신호) */
  edge: number;
  glow: number; aura: number; dust: number; cracks: number; shake: number; focus: number; sky: number; lightning: number;
}

export function newChargeLayers(): ChargeLayers {
  return { edge: 0, glow: 0, aura: 0, dust: 0, cracks: 0, shake: 0, focus: 0, sky: 0, lightning: 0 };
}

/** 그 층이 켜지는 단계부터 한 단계 오를 때마다 조금 더 세진다(켜지는 단계 0.7, 그 위로 1까지). */
function layerGain(tier: number, from: number): number {
  if (tier < from) return 0;
  return Math.min(1, 0.7 + 0.15 * (tier - from));
}

/** 단계·차지 비율 → 차지 연출 층 세기. out에 써서 돌려준다(매 프레임 객체를 만들지 않게). */
export function chargeLayers(tier: number, ratio: number, t: SpectacleTuning, out: ChargeLayers): ChargeLayers {
  const r = clamp01(finite(ratio));
  const u = t.unlocks;
  const ease = r * r * (3 - 2 * r);
  out.glow = r * perTier(t.charge.glow, tier);
  out.edge = clamp01((ease - .06) / .94) * layerGain(tier, u.edge);
  out.aura = ease * layerGain(tier, u.aura);
  out.dust = r * layerGain(tier, u.dust);
  out.cracks = clamp01((r - 0.3) / 0.7) * layerGain(tier, u.cracks);
  out.shake = r * r * layerGain(tier, u.shake) * Math.max(0, t.shake);
  out.focus = clamp01((r - 0.2) / 0.8) * layerGain(tier, u.focus);
  out.sky = ease * layerGain(tier, u.sky);
  const lf = t.charge.lightningFrom;
  out.lightning = r >= lf ? clamp01((r - lf) / Math.max(1e-6, 1 - lf) + 0.5) * layerGain(tier, u.lightning) : 0;
  return out;
}

/** 한 화면에 모인 용사들을 보여 주는 컷. 이때만 HUD와 기술명 표시를 발사까지 미룬다. */
export function hasTeamCut(count: number): boolean {
  return count === 2 || count === 3 || count === 4;
}

/** 3인 컷인의 길이(초) */
export const TRIO_SECONDS = 1.62;
const TRIO_PACE = TRIO_SECONDS / 2.6;
/** 합동기 컷인의 길이(초): 2인 동작을 기준으로 합류하는 용사마다 시간을 더 준다. */
export function cutInSeconds(heroes: number, t: SpectacleTuning): number {
  const c = t.cutIn;
  if (heroes < 2) return c.baseSeconds;
  const seconds = Math.min(c.maxSeconds, c.duoSeconds + c.sliverSeconds * (heroes - 2));
  // 3인은 기를 모으지 않고 기본 공격을 한 방씩 잇달아 쏜다
  return heroes === 3 ? seconds * TRIO_PACE : seconds;
}

/**
 * 컷인 동작의 시간표 [실제 초, 동작 진행]. 얼굴이 자리를 잡은 순간에만 0.1~0.2초 붙들고, 돌진과 타격은 원래 빠르기로 지나간다.
 * 2인: 주인공 혼자 → 동료 합류 → 함성 → 타격. 3인: 달려오는 셋 → 한 명씩 내지른 순간. 4인: 다문 얼굴 → 눈 감고 모으기 → 함성 → 신수.
 * 4인의 마지막 0.35초는 신수 비행 카메라와 겹쳐 이어지므로 기울기를 바꾸지 않는다.
 */
const ACTS: Record<number, readonly (readonly [number, number])[]> = {
  2: [[0, 0], [.16, .1], [.38, .15], [.72, .36], [.94, .42], [1.22, .58], [1.56, .7], [1.76, .79], [2.25, 1]],
  3: [[0, 0], [.12, .06], [.21, .1], [.43, .245], [.57, .285], [.85, .495], [.99, .535], [1.3, .79], [1.4, .84], [1.62, 1]],
  4: [[0, 0], [.12, .05], [.45, .16], [.75, .29], [1, .385], [1.12, .44], [1.2, .47], [1.65, .6], [1.88, .7], [2.12, .8], [2.4, .86], [2.75, 1]],
};

/** 컷인의 실제 진행(0..1, 신수 비행으로 이어지면 1을 넘는다) → 동작 진행. 자세·칸·소리가 모두 이 값을 따른다. */
export function cutActProgress(count: number, t: number): number {
  const acts = ACTS[count];
  if (!acts) return t;
  if (!(t > 0)) return 0;
  const at = t * acts[acts.length - 1][0];
  let i = 1;
  while (i < acts.length - 1 && at > acts[i][0]) i++;
  const [s0, a0] = acts[i - 1], [s1, a1] = acts[i];
  return a0 + (a1 - a0) * (at - s0) / (s1 - s0);
}

/** cutActProgress의 역: 동작 진행 act에 이르는 실제 진행. */
export function cutActTime(count: number, act: number): number {
  const acts = ACTS[count];
  if (!acts) return act;
  let i = 1;
  while (i < acts.length - 1 && act > acts[i][1]) i++;
  const [s0, a0] = acts[i - 1], [s1, a1] = acts[i];
  return (s0 + (s1 - s0) * (act - a0) / (a1 - a0)) / acts[acts.length - 1][0];
}

/** 얼굴 컷인이 발동의 마지막 화면(주인공 얼굴 클로즈업)에서 물러나는 구간(동작 진행). */
const HUG: Record<number, readonly [number, number]> = { 2: [.11, .37], 3: [.055, .215], 4: [.055, .2] };

/** 1이면 발동의 마지막 화면 그대로(주인공 얼굴이 화면을 채운다), 0이면 컷인 본래 구도. */
export function cutHug(count: number, act: number): number {
  const h = HUG[count];
  if (!h) return 0;
  const k = clamp01((act - h[0]) / (h[1] - h[0]));
  // 확 물러났다가 제자리에 미끄러져 앉는다
  return (1 - k) ** 3 * (1 + 3 * k * (1 - k));
}

/** 3인: 마지막 폭발이 가운데부터 찢어지며 뒤의 발사 장면이 드러나기 시작하는 때(동작 진행). 2인은 화면을 바꾸지 않고 컷인 속에서 그대로 쏜다. */
export const BREAK_OPEN = .87;
export const breaking = (count: number, act: number): boolean => count === 3 && act >= BREAK_OPEN;

/**
 * 컷인의 시간 흐름(실제 시간). 도는 동안 sim은 나아가지 않는다(timeScale 0) — 입력 상태와는 상관없다.
 * 조각 i는 stagger초씩 늦게 slideSeconds 동안 미끄러져 들어오고, 마지막 snapSeconds 동안 한꺼번에 빠져나간다.
 * skip(): 시작하고 skipAfter초가 지났으면 곧바로 빠져나가기(snapSeconds)로 넘어간다.
 * lead: 칸이 나오기 전에 세계 안에서 발동하는 시간(초). 그동안 t는 음수다. 발동 중에 건너뛰면 칸도 나오지 않는다.
 * tail: 그림의 마지막 몇 초는 발사 박자가 이어받는다(2인). 그만큼 일찍 끝나고, 건너뛰면 곧바로 그 부분으로 넘어간다.
 */
export class CutIn {
  private t = 0;
  private duration = 0;
  private n = 0;
  private live = false;
  private lead = 0;
  private tail = 0;
  private ignite = 0;
  private whole = 0;
  private hold = 0;
  /** 넷이 함께 쏘는 장면이 있다. resumes: 그 뒤에 신수가 이어받는다 */
  gathers = false;
  resumes = false;
  /** skipAfter 전에 들어온 건너뛰기(버리지 않고 모아 둔다) */
  private skipQueued = false;

  constructor(private readonly c: SpectacleTuning['cutIn']) {}

  get active(): boolean { return this.live; }
  /** 발동의 진행 0..1(칸이 나오면 1) */
  get ignition(): number { return this.live && this.t < 0 ? clamp01((this.lead + this.t) / this.ignite) : 1; }
  /** 넷이 함께 쏘기 시작한 뒤 흐른 초(아니면 음수) */
  get strikeAge(): number { return this.gathers && this.live ? this.t : -1; }
  /** 얼굴 컷인에서 신수가 칸을 찢기 직전(초). 넷이 함께 쏘는 장면은 그 앞을 모두 건너뛴다 */
  private get holdAt(): number { return cutActTime(4, SQUAD_CUT.guardian) * this.total - .1; }
  /** 얼굴 컷인이 보여 줄 때(초): 넷이 쏘는 동안에는 멈춰 있다 */
  get shown(): number { return this.gathers ? this.holdAt + Math.max(0, this.t - this.hold) : this.t; }
  /** 칸이 나온 때부터 흐른 시간(초, 발동 중에는 음수) */
  get elapsed(): number { return this.t; }
  /** 마당에서 대형을 잡기 시작한 뒤 흐른 시간(초) */
  get sinceStart(): number { return this.t + this.lead; }
  /** 그림의 전체 길이(초, 발사 박자가 이어받는 부분까지) */
  get total(): number { return this.whole; }
  get remaining(): number { return this.live ? Math.max(0, this.duration - this.t) : 0; }
  /** 전체 진행 0..1 */
  get progress(): number { return this.live ? clamp01(this.shown / Math.max(1e-6, this.total)) : 0; }
  get count(): number { return this.n; }
  /** sim 시간 배율: 도는 동안 0 */
  get timeScale(): number { return this.live ? 0 : 1; }
  /** 빠져나가기 0..1(끝에서 1) */
  get out(): number {
    if (!this.live) return 0;
    return clamp01(1 - (this.duration - this.t) / Math.max(1e-6, this.c.snapSeconds));
  }

  /** gather: 넷이 함께 쏘는 장면을 끼운다. dive: 발동 가운데 보여 줄 몫(카메라가 얼굴로 파고들기 전에 끊는다), resumes: 신수가 이어받는다(아니면 거기서 끝난다) */
  start(seconds: number, count: number, lead = 0, tail = 0, gather?: { dive: number; resumes: boolean }): void {
    this.ignite = Math.max(1e-6, finite(lead));
    this.lead = Math.max(0, finite(lead)) * (gather?.dive ?? 1);
    this.tail = Math.max(0, finite(tail));
    this.duration = Math.max(this.c.snapSeconds, finite(seconds) - this.tail);
    this.whole = this.duration + this.tail;
    this.gathers = !!gather;
    this.resumes = !!gather?.resumes;
    this.hold = gather ? FOUR_STRIKE.burst - .12 : 0;
    if (gather) this.duration = gather.resumes ? this.duration - this.holdAt + this.hold : FOUR_STRIKE.burst;
    this.n = Math.max(1, Math.floor(count));
    this.t = 0 - this.lead;
    this.live = true;
    this.skipQueued = false;
  }

  /** 조각 i가 들어온 정도 0..1. */
  appear(i: number): number {
    if (!this.live) return 0;
    return clamp01((this.t - i * this.c.stagger) / Math.max(1e-6, this.c.slideSeconds));
  }

  update(realDt: number): void {
    if (!this.live) return;
    const dt = Number.isFinite(realDt) && realDt > 0 ? realDt : 0;
    this.t += dt;
    if (this.skipQueued && this.t + this.lead >= this.c.skipAfter) { this.skipQueued = false; this.skip(); }
    if (this.t >= this.duration) this.live = false;
  }

  skip(): void {
    if (!this.live) return;
    if (this.t + this.lead < this.c.skipAfter) { this.skipQueued = true; return; }
    if (this.t < 0 || this.tail) { this.live = false; return; }
    this.duration = Math.min(this.duration, this.t + this.c.snapSeconds);
  }

  cancel(): void {
    this.live = false;
    this.skipQueued = false;
  }
}

// ── 발사 박자 ─────────────────────────────────────────────────────

/** 공격 박자 길이(실제 초): 단계별, 단계 0도 0이 아니다. */
export function beatSeconds(tier: number, t: SpectacleTuning): number {
  return Math.max(0.05, finite(perTier(t.beat.seconds, tier)));
}

/** 파티 index번째(직업 순서)가 공격 동작을 시작하는 시각(박자 시작부터 실제 초). 네 명이 박자의 70% 안에 다 시작한다. */
export function volleyDelay(index: number, beatLen: number, t: SpectacleTuning): number {
  const gap = Math.min(Math.max(0, t.beat.stagger), (Math.max(0, beatLen) * 0.7) / 3);
  return Math.max(0, Math.floor(index)) * gap;
}

export type BeatPhase = 'idle' | 'cut' | 'beat' | 'follow';

/**
 * 발사 박자: 컷인(있으면) → 공격 박자(마당 카메라가 용사들의 공격 동작을 붙잡는다) → 추적 카메라. 실제 시간으로 센다.
 * 화면만 정한다: 판의 sim은 컷인이 끝난 프레임 다음부터(박자와 같은 프레임에) 평소대로 돈다. 박자는 sim 시간도 실제 시간도 늘리지 않는다.
 */
/** 기술 모양이 무기 끝에서 sim 자리로 모이는 거리(m)와 최소 시간(초). */
export const LAUNCH_BLEND = 8;
export const LAUNCH_SECONDS = 0.12;

/**
 * 무기 끝 → sim 자리 모임의 진행(0..1): 첫 자리에서 간 거리 / LAUNCH_BLEND와 지난 시간 / LAUNCH_SECONDS 중 작은 쪽.
 * 빨리 감기로 한 프레임에 수십 m를 가도 적어도 LAUNCH_SECONDS초는 무기 끝에서 나오는 모습이 보인다.
 */
export function launchBlend(dist: number, seconds: number): number {
  const a = Number.isFinite(dist) ? dist / LAUNCH_BLEND : 1;
  const b = Number.isFinite(seconds) ? seconds / LAUNCH_SECONDS : 1;
  return Math.min(1, Math.max(0, Math.min(a, b)));
}

export class LaunchBeat {
  phase: BeatPhase = 'idle';
  /** 공격 박자가 시작된 뒤 흐른 실제 초 */
  elapsed = 0;
  private length = 0;
  private fresh = false;

  /** seconds: 박자 길이, cutting: 컷인으로 시작하는가. */
  start(seconds: number, cutting: boolean): void {
    this.length = Math.max(0, finite(seconds));
    this.phase = cutting ? 'cut' : 'beat';
    this.elapsed = 0;
    this.fresh = !cutting;
  }

  /**
   * 한 렌더 프레임(실제 dt). cutFrame: 이번 프레임을 컷인이 먹었는가(그 프레임은 sim도 멈춰 있다).
   * 공격 박자가 이 프레임에 시작했으면 true.
   */
  update(dt: number, cutFrame: boolean): boolean {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    let started = false;
    if (this.phase === 'cut') {
      if (cutFrame) return false;
      this.phase = 'beat';
      this.elapsed = 0;
      started = true;
    } else if (this.phase === 'beat' && this.fresh) {
      started = true;
    }
    this.fresh = false;
    if (this.phase !== 'beat') return false;
    this.elapsed += d;
    // 시작한 프레임에는 끝내지 않는다: 긴 프레임(최대 0.25초) 뒤에도 공격 박자가 적어도 한 장은 그려진다
    if (!started && this.elapsed >= this.length - 1e-9) this.phase = 'follow';
    return started;
  }

  /** 마당 카메라가 용사들을 붙잡고 있는가(컷인 또는 공격 박자). */
  get holdsYard(): boolean { return this.phase === 'cut' || this.phase === 'beat'; }

  cancel(): void {
    this.phase = 'idle';
    this.elapsed = 0;
    this.fresh = false;
  }
}

/**
 * 큰 처치의 잠깐 멈춤(화면 시간 늘이기). 멈춘 동안 scale = slow.
 * 한 번은 maxSingle까지, 합은 토큰 통(budget, 초당 refillPerSecond 채움)으로 묶어 연쇄 처치가 판을 붙잡지 않게 한다.
 */
export class HitStop {
  private left = 0;
  private bucket: number;
  /** 이번 판에 남은 멈춤 예산(초) */
  private run: number;

  constructor(private readonly h: SpectacleTuning['hitStop']) {
    this.bucket = h.budget;
    this.run = h.runBudget;
  }

  get scale(): number { return this.left > 0 ? this.h.slow : 1; }

  request(seconds: number): void {
    const want = Math.min(this.h.maxSingle, Math.max(0, finite(seconds)));
    const extra = want - this.left;
    // 통에 모자라면 통째로 거절한다(부스러기 멈춤이 프레임마다 이어지지 않게)
    if (extra <= 0 || extra > this.bucket || extra > this.run) return;
    this.left += extra;
    this.bucket -= extra;
    this.run -= extra;
  }

  /** realDt초를 흘리고, 그동안의 늘인 시간(멈춘 몫은 slow배)을 돌려준다. */
  advance(realDt: number): number {
    const dt = Number.isFinite(realDt) && realDt > 0 ? realDt : 0;
    const stopped = Math.min(this.left, dt);
    this.update(dt);
    return dt - stopped + stopped * this.h.slow;
  }

  update(realDt: number): void {
    const dt = Number.isFinite(realDt) && realDt > 0 ? realDt : 0;
    this.left = Math.max(0, this.left - dt);
    this.bucket = Math.min(this.h.budget, this.bucket + this.h.refillPerSecond * dt);
  }

  reset(): void {
    this.left = 0;
    this.bucket = this.h.budget;
  }

  /** 새 판: 멈춤과 판 예산을 처음으로. */
  resetRun(): void {
    this.reset();
    this.run = this.h.runBudget;
  }
}

/** 연속 처치: windowSeconds 안에 다음 처치가 오면 이어진다. level = count/full(최대 1). 화면 세기에만 쓴다. */
export class KillChain {
  count = 0;
  private gap = 0;

  constructor(private readonly c: SpectacleTuning['chain']) {}

  get level(): number { return clamp01(this.count / Math.max(1, this.c.full)); }

  kill(): void {
    this.count = this.gap <= this.c.windowSeconds ? this.count + 1 : 1;
    this.gap = 0;
  }

  update(dt: number): void {
    this.gap += Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (this.gap > this.c.windowSeconds) this.count = 0;
  }

  reset(): void {
    this.count = 0;
    this.gap = 0;
  }
}

/** 비행 속도감: 속도선 세기(0..1), 넓어지는 화각(도), 발사 순간 화각 차기(도), 속도 흔들림(spectacle.shake 포함). */
export interface FlightFx { lines: number; fovWide: number; fovKick: number; shake: number; }

export function newFlightFx(): FlightFx {
  return { lines: 0, fovWide: 0, fovKick: 0, shake: 0 };
}

/**
 * speed: 화면에 보이는 속도(m/s, 배속 포함). 속도 몫 k는 speedBase에서 0, speedHigh에서 1(로그, 그 위는 1).
 * 기본 속도는 은은하게(속도선은 단계 값의 45%), 빨리 감기일수록 단계 값까지 세진다. 단계 0은 모두 0.
 */
export function flightFx(tier: number, speed: number, t: SpectacleTuning, out: FlightFx): FlightFx {
  const f = t.flight;
  const sp = Math.max(f.speedBase, finite(speed));
  const k = clamp01(Math.log(sp / f.speedBase) / Math.log(Math.max(f.speedBase * 1.0001, f.speedHigh) / f.speedBase));
  const on = tier > 0 ? 1 : 0;
  out.lines = clamp01(perTier(f.lines, tier) * (0.45 + 0.55 * k)) * on;
  out.fovWide = perTier(f.fovWide, tier) * (0.3 + 0.7 * k) * on;
  out.fovKick = perTier(f.fovKick, tier) * on;
  out.shake = f.shake * k * (tier / MAX_TIER) * Math.max(0, t.shake);
  return out;
}

/** 파괴 연출의 단계별 크기. 단계 0은 원래 있던 파편·숫자만(scale 1, 나머지 0). */
export interface DestructionFx {
  /** 파편 크기 배율 */ scale: number;
  /** 흰 번쩍임 덩어리 불투명도 배율 */ blob: number;
  /** 충격파 고리 크기 배율 */ ring: number;
  /** 처치 흙먼지 개수 */ dust: number;
  /** 큰 처치 화면 번쩍임 */ flash: number;
  /** 큰 처치 흔들림 */ shake: number;
  /** 땅 박힘 흔들림 */ groundShake: number;
  /** 큰 처치·우두머리 처치 멈춤(초) */ hitStop: number; bossHitStop: number;
  /** 연속 처치가 크기를 키우는 몫 */ chain: number;
}

export function newDestructionFx(): DestructionFx {
  return { scale: 1, blob: 0, ring: 0, dust: 0, flash: 0, shake: 0, groundShake: 0, hitStop: 0, bossHitStop: 0, chain: 0 };
}

export function destructionFx(tier: number, t: SpectacleTuning, out: DestructionFx): DestructionFx {
  const d = t.destruction, h = t.hitStop;
  out.scale = perTier(d.scale, tier);
  out.blob = perTier(d.blob, tier);
  out.ring = perTier(d.ring, tier);
  out.dust = perTier(d.dust, tier);
  out.flash = perTier(d.flash, tier);
  out.shake = perTier(d.shake, tier);
  out.groundShake = perTier(d.groundShake, tier);
  out.hitStop = perTier(h.seconds, tier);
  out.bossHitStop = perTier(h.bossSeconds, tier);
  out.chain = perTier(d.chain, tier);
  return out;
}
