// 습격 장치의 실제 수치: 물건 레벨(복사본 수와 함께 오르는 값)과 장치 공통 강화(device.*)를 합친다. 시뮬과 배치 화면이 같이 쓴다.
import type { Balance, PartyStats } from './types';

export type DeviceStats = NonNullable<PartyStats['device']>;
export const NO_DEVICE: DeviceStats = { power: 1, speed: 1, range: 1, pierce: 0 };
type Items = Balance['raid']['items'];
const above = (level: number) => Math.max(0, level - 1);

/** 베개 곡사포: 느리게, 멀리, 높이 쏘아 떨어진 자리에서 터진다. */
export function pillowSpec(I: Items, level: number, d: DeviceStats = NO_DEVICE) {
  const P = I.pillow;
  return { interval: P.interval * d.speed, range: P.range * d.range, minRange: P.minRange, speed: P.speed, radius: P.radius * d.range,
    share: (P.share + P.shareLevel * above(level)) * d.power };
}

/** 자명종: 가까이 오면 울리고, delay초 뒤 터진 다음 rest초 쉰다. */
export function clockSpec(I: Items, level: number, d: DeviceStats = NO_DEVICE) {
  const C = I.clock;
  return { trigger: C.trigger * d.range, delay: C.delay, radius: C.radius * d.range, rest: C.rest * d.speed,
    share: (C.share + C.shareLevel * above(level)) * d.power };
}

/** 선풍기 게틀링: 짧은 사거리, 빠른 연사, 직선으로 hits+pierce마리를 뚫는 작은 탄. */
export function fanSpec(I: Items, level: number, d: DeviceStats = NO_DEVICE) {
  const F = I.fan;
  return { interval: F.interval * d.speed, range: (F.range + F.rangeLevel * above(level)) * d.range, half: F.half, width: F.width,
    share: (F.share + F.shareLevel * above(level)) * d.power, hits: F.hits + Math.max(0, Math.round(d.pierce)) };
}

/** 스프링클러: 둘레 안의 적이 느리게 걷고, 벗어나도 linger초 동안 느리다. */
export function sprinklerSpec(I: Items, level: number, d: DeviceStats = NO_DEVICE) {
  const S = I.sprinkler;
  return { radius: (S.radius + S.radiusLevel * above(level)) * d.range, slow: Math.max(0.1, S.slow - S.slowLevel * above(level)), linger: S.linger };
}
