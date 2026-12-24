// 날아가는 기술을 쫓는 화면(순수 계산): 빠를수록 물러나 위에서 보고, 부서진 것이 화면에 머물게 한다.

/** 가장 가까운 구도와 가장 먼 구도의 속도(m/s). */
const SLOW = 60;
const FAST = 900;
/** 발사 직후 카메라가 마당에 있는 동안의 속도 한계(m/s)와 그것이 풀리는 빠르기(초). */
const LAUNCH_SPEED = 60;
const LAUNCH_RELEASE = 0.22;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 합동기를 쫓는 카메라의 옆 거리 / 뒤 거리: 거의 뒤에서 보되 나선의 옆모습이 남을 만큼만 비켜선다. */
export const TEAM_SIDE = .3;

/** back 뒤·up 위에서, ahead 앞·높이 lookY를 본다(m). speed: 화면에 보이는 속도(m/s). */
export function chaseView(speed: number): { back: number; up: number; ahead: number; lookY: number } {
  const v = Number.isFinite(speed) ? Math.min(FAST, Math.max(SLOW, speed)) : SLOW;
  const k = Math.log(v / SLOW) / Math.log(FAST / SLOW);
  return { back: lerp(13, 50, k), up: lerp(6, 22, k), ahead: lerp(16, 14, k), lookY: 1 };
}

/**
 * 합동기를 쫓는 화면(신수의 합체도 이 구도에서 끝난다): 땅 가까이 깔려 바싹 붙고, 넓은 화각으로 살짝 올려다본다.
 * 속도는 그대로인데 땅과 나무가 렌즈 곁을 스쳐 더 빨라 보인다. fov: 기본 화각에 더하는 각(도).
 */
export function teamView(speed: number): { back: number; side: number; up: number; ahead: number; lookY: number; fov: number } {
  const c = chaseView(speed), near = c.back < 14 ? c.back : 14 + (c.back - 14) * .4, back = near * .78;
  return { back, side: back * TEAM_SIDE, up: c.up * .32 * near / c.back, ahead: c.ahead * 1.5, lookY: 7, fov: 13 };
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

/** 쫓는 고양이를 멀리서 보는 구도(모두 고양이 크기의 배수): 비켜선 각(0은 바로 뒤, π는 바로 앞. 얼굴이 보이게 앞쪽 옆에 선다), 거리, 눈높이, 기술에서 뒤로 물러난 초점과 그 높이. */
export const CAT_SHOT = { yaw: 2.2, away: 8.6, up: 2.3, back: 1.8, look: 1.3 };
/** 고양이를 보려고 물러난 화면에서 기술과 날아가는 몸을 키우는 배율. k: 물러난 몫 0..1 */
export function catZoom(size: number, k: number): number {
  return 1 + (Math.max(1, size * CAT_SHOT.away / 100) - 1) * k;
}

/** 카메라가 물러난 만큼 몬스터를 키우는 배율. back: 기술 뒤로 물러난 거리(m). 먼 구역의 큰 몬스터가 집 앞 고블린보다 작아 보이지 않게 한다. */
export function monsterScale(back: number): number {
  return Math.min(2.4, Math.max(1, back / chaseView(SLOW).back));
}

/** 기술이 다한 뒤 카메라가 관성으로 더 나아가는 거리(m). back: 기술과의 거리, t: 지난 초. */
export function endGlide(back: number, t: number): number {
  return back * 0.4 * (1 - Math.exp(-t / 0.25));
}
