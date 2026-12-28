// 판이 끝나면 화면이 까맣게 닫혔다가, 마당으로 돌아온 뒤 다시 열린다(순수 계산).

/** 까매지는 시간, 까만 채 기다리는 시간, 밝아지는 시간(초). */
export const FADE_OUT = 0.4;
const DARK_HOLD = 0.07;
const FADE_IN = 0.36;

export class Blackout {
  private t = 0;
  private phase: 'open' | 'closing' | 'covered' | 'opening' = 'open';

  /** 까만 정도 0..1. */
  get dark(): number {
    if (this.phase === 'open') return 0;
    if (this.phase === 'covered') return 1;
    const t = Math.min(1, this.t / (this.phase === 'closing' ? FADE_OUT : FADE_IN));
    const fade = t * t * (3 - 2 * t);
    return this.phase === 'closing' ? fade : 1 - fade;
  }

  close(): void { if (this.phase === 'open') { this.phase = 'closing'; this.t = 0; } }

  /** 까매지는 중이면 잠깐 까만 채 있다가 밝아진다. */
  reopen(): void {
    if (this.phase !== 'closing') return;
    this.phase = 'covered';
    this.t = 0;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.phase === 'covered' && this.t >= DARK_HOLD) { this.phase = 'opening'; this.t -= DARK_HOLD; }
    if (this.phase === 'opening' && this.t >= FADE_IN) this.phase = 'open';
  }
}
