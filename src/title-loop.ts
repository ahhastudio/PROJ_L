// 메인 화면의 되풀이(순수 계산): 자명종이 운다 → 용사가 칼로 내리친다 → 그 바람에 고블린 떼가 앞에서부터 나자빠진다 → 주섬주섬 일어난다 → 자명종이 펴진다.

/** 내리치는 주기, 처음 내리칠 때까지, 들었다 내리치기까지(초). */
export const SWING_EVERY = 8;
const FIRST = 2.4;
export const STRIKE = 0.5;
/** 자명종이 우는 시간(초, 내리치기 전까지)과 찌그러져 있는 시간. */
const RING = 1.6;
const CRUSHED = 5;
/** 칼바람의 빠르기(m/s)와 사라지는 거리(m). */
const WAVE_SPEED = 42;
const WAVE_RANGE = 130;
/** 나자빠지는 시간, 일어나기 시작하는 때와 걸리는 시간(초). */
const FALL = 0.4;
const RISE_AT = 4.4;
const RISE = 0.7;
/** 칼을 드는 각(라디안). */
const LIFT = 1.15;
/** 내리치기 전에 자명종 위로 들고 있는 각. */
const HOVER = 0.62;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export class TitleLoop {
  /** 칼을 들기 시작하고 흐른 시간(초). 음수면 들기 전. */
  private t = -FIRST;

  /** 지금 바로 내리친다(막 내리친 참이면 그대로). */
  swing(): void { if (this.t < 0 || this.t > STRIKE) this.t = 0; }

  update(dt: number): void {
    this.t += dt;
    if (this.t >= SWING_EVERY) this.t -= SWING_EVERY;
  }

  /** 칼을 든 각. */
  get lift(): number {
    if (this.t < 0 || this.t >= STRIKE) return HOVER * (1 - this.crush);
    const k = this.t / STRIKE;
    return k < 0.75 ? HOVER + (LIFT - HOVER) * Math.sin((k / 0.75) * (Math.PI / 2)) : LIFT * (1 - ((k - 0.75) / 0.25) ** 2);
  }

  /** 자명종이 울고 있다. */
  get ringing(): boolean { return (this.t >= -RING && this.t < STRIKE) || this.t >= SWING_EVERY - RING; }

  /** 자명종이 찌그러진 정도 0..1. */
  get crush(): number {
    if (this.t < STRIKE) return 0;
    return 1 - clamp01((this.t - CRUSHED) / 0.4);
  }

  /** 내리친 순간의 번쩍임 1..0. */
  get burst(): number { return this.t < STRIKE ? 0 : clamp01(1 - (this.t - STRIKE) / 0.45); }

  /** 칼바람이 간 거리(m, 없으면 null). */
  get waveAt(): number | null {
    const d = (this.t - STRIKE) * WAVE_SPEED;
    return d >= 0 && d <= WAVE_RANGE ? d : null;
  }

  /** dist만큼 떨어진 고블린이 나자빠진 정도 0..1과 튀어 오른 정도 0..1. */
  fallen(dist: number, out: { down: number; hop: number }): void {
    const s = this.t - STRIKE - dist / WAVE_SPEED;
    const k = this.t < STRIKE ? 0 : clamp01(s / FALL);
    out.hop = 4 * k * (1 - k);
    out.down = k * (1 - clamp01((this.t - RISE_AT) / RISE));
  }
}
