// 판이 끝나면 화면이 까매지고, 이불을 덮고 눕는 모습이 잠깐 비친 뒤 다시 까매졌다가 밝아진다(순수 계산).

/** 까매지는 시간, 까만 채 기다리는 시간, 누운 모습을 비추는 시간, 밝아지는 시간(초). */
export const FADE_OUT = 0.4;
const DARK_HOLD = 0.2;
export const SHOW_SECONDS = 2.4;
const FADE_IN = 0.45;
/** 둥근 빛이 열리는 시간(초). */
const SPOT_OPEN = 0.35;
/** 둥근 빛이 닫히는 시간, 다시 까만 채 있는 시간(초). */
const SPOT_CLOSE = 0.45;
const DARK_AGAIN = 0.3;

interface Wake { charging: boolean; firePressed: boolean; moveX: number; moveY: number; slots: readonly number[]; openTree: boolean; }

/** 무언가 하면 자는 모습을 건너뛴다(고개만 돌리는 것은 빼고). */
export function wakes(s: Wake): boolean {
  return s.charging || s.firePressed || s.moveX !== 0 || s.moveY !== 0 || s.slots.length > 0 || s.openTree;
}

export class Blackout {
  private t = 0;
  private phase: 'open' | 'closing' | 'covered' | 'show' | 'again' | 'opening' = 'open';
  private nap = false;

  /** 까만 정도 0..1. */
  get dark(): number {
    if (this.phase === 'open') return 0;
    if (this.phase === 'closing') return Math.min(1, this.t / FADE_OUT);
    if (this.phase === 'opening') return Math.max(0, 1 - this.t / FADE_IN);
    return 1;
  }

  /** 까만 가운데 자는 모습을 비추는 둥근 빛 0..1. */
  get spot(): number {
    if (this.phase !== 'show') return 0;
    const shut = Math.max(0, Math.min(1, (SHOW_SECONDS - this.t) / SPOT_CLOSE));
    return Math.min(1, this.t / SPOT_OPEN, shut * shut);
  }

  /** 자는 모습을 보여 주는 중(까맣게 기다리는 동안 포함). */
  get showing(): boolean { return this.nap && (this.phase === 'covered' || this.phase === 'show'); }
  /** 비추기 시작하고 흐른 시간(초). */
  get seconds(): number { return this.phase === 'show' ? this.t : 0; }

  close(): void { if (this.phase === 'open') { this.phase = 'closing'; this.t = 0; } }

  /** 까매졌으면 nap이면 자는 모습을 비추고, 아니면 바로 밝아진다. */
  reopen(nap: boolean): void {
    if (this.phase !== 'closing') return;
    this.phase = 'covered';
    this.t = 0;
    this.nap = nap;
  }

  /** 자는 모습을 건너뛰고 밝아진다. */
  wake(): void { if (this.showing) { this.phase = 'opening'; this.t = 0; } }

  update(dt: number): void {
    this.t += dt;
    if (this.phase === 'covered' && this.t >= DARK_HOLD) { this.phase = this.nap ? 'show' : 'opening'; this.t -= DARK_HOLD; }
    if (this.phase === 'show' && this.t >= SHOW_SECONDS) { this.phase = 'again'; this.t -= SHOW_SECONDS; }
    if (this.phase === 'again' && this.t >= DARK_AGAIN) { this.phase = 'opening'; this.t -= DARK_AGAIN; }
    if (this.phase === 'opening' && this.t >= FADE_IN) { this.phase = 'open'; this.nap = false; }
  }
}

/** 누운 주인공 기준 카메라 자리(m, 발치 쪽 비스듬히 위). 천천히 다가간다. */
export function napCamera(seconds: number): { ahead: number; right: number; up: number; look: number } {
  const k = 1 - 0.1 * Math.min(1, seconds / SHOW_SECONDS);
  return { ahead: 2.0 * k, right: 1.9 * k, up: 3.3 * k, look: 0.3 };
}
