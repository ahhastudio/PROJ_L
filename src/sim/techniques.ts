import type { ClassId, PartyStats, Projectile } from './types';

export function shotSpeed(p: Projectile, s: PartyStats): number {
  return s.flightSpeed * (p.union?.move?.speed ?? 1) * (p.cls === 'archer' ? s.archer.speed ?? 1 : 1);
}

export function bladeWidth(s: PartyStats, d: number): number {
  return s.sword.halfWidth * (1 + (s.sword.expand ?? 0) * Math.min(1, d / 120));
}

// 파편 폭발은 17.5m까지 커진다. 축복·거대화 시에도 착탄 지점은 본체와 함께 멀어진다.
export function fragmentRadius(s: PartyStats): number {
  return Math.min(17.5, (.39 + (s.mage.fragments ?? 0)) * s.mage.radius);
}

/** 한 번의 폭발에서 불길이 닿을 수 있는 최외곽. */
export function fireReach(s: PartyStats): number {
  const m = s.mage;
  return m.radius * Math.max(1 + (m.rim ? .06 : 0), m.chain ? 1.28 : 1, m.split ? .82 + fragmentRadius(s) / m.radius : 1);
}

export function skillReach(cls: ClassId, s: PartyStats): number {
  if (cls === 'sword') return bladeWidth(s, 120) + (s.sword.pressure ?? 0);
  if (cls === 'archer') return s.archer.halfWidth;
  return cls === 'mage' ? fireReach(s) + s.mage.halfWidth : s.priest.halfWidth;
}
