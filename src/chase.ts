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

/** 눈이 감기는 시간과, 감긴 채 자는 시간, 뜨는 시간(초). */
export const EYES_CLOSE = 0.9;
const EYES_SLEEP = 0.45;
const EYES_OPEN = 0.55;
/** 감기는 동안 눈이 열린 정도: [때(0..1), 열림]. 꾸벅 감겼다 억지로 뜨고, 그러다 다 감긴다. */
const DROWSY: readonly (readonly [number, number])[] = [[0, 1], [0.38, 0.34], [0.58, 0.68], [1, 0]];
const ease = (k: number): number => k * k * (3 - 2 * k);

/** 졸려서 감겼다 떠지는 눈꺼풀. open: 0(다 감김) ~ 1(다 뜸). */
export class Eyelids {
  private t = 0;
  private phase: 'open' | 'closing' | 'sleeping' | 'opening' = 'open';

  get open(): number {
    if (this.phase === 'open') return 1;
    if (this.phase === 'sleeping') return 0;
    if (this.phase === 'opening') return ease(Math.min(1, this.t / EYES_OPEN));
    const k = Math.min(1, this.t / EYES_CLOSE);
    for (let i = 1; i < DROWSY.length; i++) {
      const [a, from] = DROWSY[i - 1], [b, to] = DROWSY[i];
      if (k <= b) return from + (to - from) * ease((k - a) / (b - a));
    }
    return 0;
  }

  /** 다 감겼다. */
  get asleep(): boolean { return this.phase !== 'open' && this.open <= 0.001; }

  close(): void { if (this.phase !== 'closing') { this.phase = 'closing'; this.t = 0; } }
  /** 다 감긴 채 잠깐 잤다가 뜬다. */
  reopen(): void { if (this.phase === 'closing') { this.phase = 'sleeping'; this.t = 0; } }

  update(dt: number): void {
    this.t += dt;
    if (this.phase === 'sleeping' && this.t >= EYES_SLEEP) { this.phase = 'opening'; this.t -= EYES_SLEEP; }
    if (this.phase === 'opening' && this.t >= EYES_OPEN) this.phase = 'open';
  }
}
