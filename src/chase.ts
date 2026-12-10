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

/** 장면을 닫고 여는 데 걸리는 시간(초). */
export const IRIS_CLOSE = 0.32;
const IRIS_OPEN = 0.42;

/** 만화의 끝처럼 동그랗게 닫혔다 열리는 화면. open: 0(다 닫힘) ~ 1(다 열림). */
export class Iris {
  private k = 1;
  private closing = false;

  get open(): number { return this.closing ? 1 - (1 - this.k) ** 2 : this.k * this.k; }
  get shut(): boolean { return this.closing; }
  close(): void { this.closing = true; }
  reopen(): void { this.closing = false; }

  update(dt: number): void {
    this.k = Math.min(1, Math.max(0, this.k + (this.closing ? -dt / IRIS_CLOSE : dt / IRIS_OPEN)));
  }
}
