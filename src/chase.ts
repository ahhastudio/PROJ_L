// 날아가는 기술을 쫓는 화면(순수 계산): 빠를수록 물러나 위에서 보고, 부서진 것이 화면에 머물게 한다.

/** 가장 가까운 구도와 가장 먼 구도의 속도(m/s). */
const SLOW = 60;
const FAST = 900;
/** 발사 직후 카메라가 마당에 있는 동안의 속도 한계(m/s)와 그것이 풀리는 빠르기(초). */
const LAUNCH_SPEED = 60;
const LAUNCH_RELEASE = 0.22;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 합동기 신수의 합체와 발사 후 추적에서 공통으로 쓰는 카메라의 옆 거리 / 뒤 거리. */
export const TEAM_SIDE = .56;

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

/** 단독 발도·사격은 발사와 동시에 가속한다. 후반에는 원래 장거리 배속에 합류한다.
 * 최소 속도는 초반에도 비슷한 타격 박자가 나오게 하고 속도 업그레이드는 그대로 더해진다. */
export function launchRush(cls: 'sword' | 'archer', flown: number, base: number): number {
  const archer = cls === 'archer';
  const peak = archer ? 185 : 115;
  const fade = Math.min(1, Math.max(0, (flown - .5) / .85));
  const boost = 1 - fade * fade * (3 - 2 * fade);
  return base + Math.max(0, peak - SLOW) * boost;
}

/** 카메라가 물러난 만큼 작은 기술(화살·불덩이)을 키우는 배율. */
export function viewScale(speed: number): number {
  return Math.min(2.4, chaseView(speed).back / chaseView(SLOW).back);
}

/** 기술이 다한 뒤 카메라가 관성으로 더 나아가는 거리(m). back: 기술과의 거리, t: 지난 초. */
export function endGlide(back: number, t: number): number {
  return back * 0.4 * (1 - Math.exp(-t / 0.25));
}
