// 연출 단계와 세기(순수, DOM·three 없음, 단위 테스트 대상). 화면 연출만 정하고 규칙·골드에는 손대지 않는다.
// 진행(산 노드 레벨 합) → 단계 0..4. 새 게임은 0(게이지와 무기 빛뿐)이고 노드를 살수록 차지·컷인·속도감·파괴가 강해진다.
// 숫자는 모두 balance.json의 spectacle에서 읽는다.
import type { SpectacleTuning } from './sim/types';

export type { SpectacleTuning };

export const MAX_TIER = 4;

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

/** 단계별 배열에서 그 단계의 값(범위 밖은 끝 값). */
export function perTier(values: number[], tier: number): number {
  const i = Math.min(values.length - 1, Math.max(0, Math.floor(tier)));
  return values[i];
}

/** 산 노드 레벨 합 → 단계(0..4)와 연속 세기(0..1, 단계 문턱에서 tier/4). */
export function spectacleLevel(levels: Record<string, number>, t: SpectacleTuning): { tier: number; intensity: number } {
  let sum = 0;
  for (const k in levels) { const v = levels[k]; if (Number.isFinite(v) && v > 0) sum += v; }
  const th = t.tierLevels;
  let tier = 0;
  while (tier < MAX_TIER && sum >= th[tier + 1]) tier++;
  if (tier >= MAX_TIER) return { tier: MAX_TIER, intensity: 1 };
  const frac = (sum - th[tier]) / Math.max(1, th[tier + 1] - th[tier]);
  return { tier, intensity: (tier + clamp01(frac)) / MAX_TIER };
}

/** 차지 연출 층의 세기(0..1). 흔들림(shake)은 spectacle.shake가 이미 곱해져 있다. */
export interface ChargeLayers {
  glow: number; aura: number; dust: number; cracks: number; shake: number; focus: number; sky: number; lightning: number;
}

export function newChargeLayers(): ChargeLayers {
  return { glow: 0, aura: 0, dust: 0, cracks: 0, shake: 0, focus: 0, sky: 0, lightning: 0 };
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

/** 이 발사에 컷인을 넣는가: 중간 단계 이상이고 차지가 문턱 이상일 때. */
export function shouldCutIn(tier: number, ratio: number, t: SpectacleTuning): boolean {
  return tier >= t.cutIn.minTier && finite(ratio) >= t.cutIn.minCharge;
}

/** 컷인 길이(초): 문턱에서 baseSeconds, 꼭대기 단계 만충에서 maxSeconds. 인원이 늘면 조금 길어지되 상한은 maxSeconds. */
export function cutInSeconds(tier: number, ratio: number, heroes: number, t: SpectacleTuning): number {
  const c = t.cutIn;
  const kt = clamp01((tier - c.minTier) / Math.max(1, MAX_TIER - c.minTier));
  const kr = clamp01((finite(ratio) - c.minCharge) / Math.max(1e-6, 1 - c.minCharge));
  const base = c.baseSeconds + (c.maxSeconds - c.baseSeconds) * kt * kr;
  return Math.min(c.maxSeconds, base + c.sliverSeconds * Math.max(0, heroes - 1));
}

/**
 * 컷인의 시간 흐름(실제 시간). 도는 동안 sim은 나아가지 않는다(timeScale 0) — 입력 상태와는 상관없다.
 * 조각 i는 stagger초씩 늦게 slideSeconds 동안 미끄러져 들어오고, 마지막 snapSeconds 동안 한꺼번에 빠져나간다.
 * skip(): 시작하고 skipAfter초가 지났으면 곧바로 빠져나가기(snapSeconds)로 넘어간다.
 */
export class CutIn {
  private t = 0;
  private duration = 0;
  private n = 0;
  private live = false;

  constructor(private readonly c: SpectacleTuning['cutIn']) {}

  get active(): boolean { return this.live; }
  /** 시작부터 흐른 시간(초) */
  get elapsed(): number { return this.t; }
  /** 전체 길이(초) */
  get total(): number { return this.duration; }
  get remaining(): number { return this.live ? Math.max(0, this.duration - this.t) : 0; }
  /** 전체 진행 0..1 */
  get progress(): number { return this.live ? clamp01(this.t / Math.max(1e-6, this.duration)) : 0; }
  get count(): number { return this.n; }
  /** sim 시간 배율: 도는 동안 0 */
  get timeScale(): number { return this.live ? 0 : 1; }
  /** 빠져나가기 0..1(끝에서 1) */
  get out(): number {
    if (!this.live) return 0;
    return clamp01(1 - (this.duration - this.t) / Math.max(1e-6, this.c.snapSeconds));
  }

  start(seconds: number, count: number): void {
    this.duration = Math.max(this.c.snapSeconds, finite(seconds));
    this.n = Math.max(1, Math.floor(count));
    this.t = 0;
    this.live = true;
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
    if (this.t >= this.duration) this.live = false;
  }

  skip(): void {
    if (!this.live || this.t < this.c.skipAfter) return;
    this.duration = Math.min(this.duration, this.t + this.c.snapSeconds);
  }

  cancel(): void {
    this.live = false;
  }
}

/**
 * 큰 처치의 잠깐 멈춤(화면 시간 늘이기). 멈춘 동안 scale = slow.
 * 한 번은 maxSingle까지, 합은 토큰 통(budget, 초당 refillPerSecond 채움)으로 묶어 연쇄 처치가 판을 붙잡지 않게 한다.
 */
export class HitStop {
  private left = 0;
  private bucket: number;

  constructor(private readonly h: SpectacleTuning['hitStop']) {
    this.bucket = h.budget;
  }

  get scale(): number { return this.left > 0 ? this.h.slow : 1; }

  request(seconds: number): void {
    const want = Math.min(this.h.maxSingle, Math.max(0, finite(seconds)));
    const extra = want - this.left;
    // 통에 모자라면 통째로 거절한다(부스러기 멈춤이 프레임마다 이어지지 않게)
    if (extra <= 0 || extra > this.bucket) return;
    this.left += extra;
    this.bucket -= extra;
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

/** 비행 속도감: 속도선 세기(0..1), 넓어지는 화각(도), 속도 흔들림(spectacle.shake 포함). speed: 화면에 보이는 속도(m/s, 배속 포함). */
export function flightFx(tier: number, speed: number, t: SpectacleTuning): { lines: number; fovWide: number; shake: number } {
  const f = t.flight;
  const k = clamp01(0.6 + 0.4 * Math.log2(1 + Math.max(0, finite(speed)) / Math.max(1, f.speedRef)));
  return {
    lines: clamp01(perTier(f.lines, tier) * k),
    fovWide: perTier(f.fovWide, tier) * k,
    shake: f.shake * k * (tier / MAX_TIER) * Math.max(0, t.shake),
  };
}
