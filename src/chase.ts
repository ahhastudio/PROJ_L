// 날아가는 기술을 쫓는 화면(순수 계산): 빠를수록 물러나 위에서 보고, 부서진 것이 화면에 머물게 한다.

/** 가장 가까운 구도와 가장 먼 구도의 속도(m/s). */
const SLOW = 60;
const FAST = 900;
/** 발사 직후 카메라가 마당에 있는 동안의 속도 한계(m/s)와 그것이 풀리는 빠르기(초). */
const LAUNCH_SPEED = 60;
const LAUNCH_RELEASE = 0.22;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** back 뒤·up 위에서, ahead 앞·높이 lookY를 본다(m). speed: 화면에 보이는 속도(m/s). */
export function chaseView(speed: number): { back: number; up: number; ahead: number; lookY: number } {
  const v = Number.isFinite(speed) ? Math.min(FAST, Math.max(SLOW, speed)) : SLOW;
  const k = Math.log(v / SLOW) / Math.log(FAST / SLOW);
  return { back: lerp(13, 50, k), up: lerp(6, 22, k), ahead: lerp(16, 14, k), lookY: 1 };
}

/** 발사하고 t초일 때 기술 속도의 한계(m/s). hold: 카메라가 마당에 머무는 공격 박자(초). */
export function launchSpeedCap(t: number, hold: number): number {
  return LAUNCH_SPEED * Math.exp(Math.max(0, t - hold) / LAUNCH_RELEASE);
}

/** 카메라가 물러난 만큼 작은 기술(화살·불덩이)을 키우는 배율. */
export function viewScale(speed: number): number {
  return Math.min(2.4, chaseView(speed).back / chaseView(SLOW).back);
}

/** 기술이 다한 뒤 카메라가 관성으로 더 나아가는 거리(m). back: 기술과의 거리, t: 지난 초. */
export function endGlide(back: number, t: number): number {
  return back * 0.4 * (1 - Math.exp(-t / 0.25));
}

/** 이불을 덮는 시간과, 덮은 채 자는 시간, 걷는 시간(초). */
export const BLANKET_UP = 0.9;
const BLANKET_HOLD = 0.5;
const BLANKET_DOWN = 0.55;
/** 덮는 동안 열린 정도: [때(0..1), 열림]. 끌어올리다 살짝 흘러내리고, 다시 훅 덮는다. */
const PULL: readonly (readonly [number, number])[] = [[0, 1], [0.42, 0.4], [0.58, 0.52], [1, 0]];
const ease = (k: number): number => k * k * (3 - 2 * k);

/** 장면을 덮었다 걷히는 이불. open: 0(다 덮음) ~ 1(다 걷힘). */
export class Blanket {
  private t = 0;
  private phase: 'open' | 'closing' | 'covered' | 'opening' = 'open';

  get open(): number {
    if (this.phase === 'open') return 1;
    if (this.phase === 'covered') return 0;
    if (this.phase === 'opening') return ease(Math.min(1, this.t / BLANKET_DOWN));
    const k = Math.min(1, this.t / BLANKET_UP);
    for (let i = 1; i < PULL.length; i++) {
      const [a, from] = PULL[i - 1], [b, to] = PULL[i];
      if (k <= b) return from + (to - from) * ease((k - a) / (b - a));
    }
    return 0;
  }

  /** 다 덮었다. */
  get covered(): boolean { return this.phase !== 'open' && this.open <= 0.001; }

  close(): void { if (this.phase !== 'closing') { this.phase = 'closing'; this.t = 0; } }
  /** 다 덮은 채 잠깐 잤다가 걷는다. */
  reopen(): void { if (this.phase === 'closing') { this.phase = 'covered'; this.t = 0; } }

  update(dt: number): void {
    this.t += dt;
    if (this.phase === 'covered' && this.t >= BLANKET_HOLD) { this.phase = 'opening'; this.t -= BLANKET_HOLD; }
    if (this.phase === 'opening' && this.t >= BLANKET_DOWN) this.phase = 'open';
  }
}
