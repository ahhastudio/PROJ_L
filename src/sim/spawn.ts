import type { GameData } from './types';

/** 집에서 거리 r에 있는 type 몬스터의 체력. */
export function monsterHp(type: string, r: number, data: GameData): number {
  const b = data.balance;
  return b.baseHp * data.monsters[type].hpMult * Math.exp(b.hpGrowthPerMeter * r);
}

/** 집에서 거리 r에 있는 type 몬스터의 골드. */
export function monsterGold(type: string, r: number, data: GameData): number {
  const b = data.balance;
  return b.baseGold * data.monsters[type].goldMult * Math.exp(b.hpGrowthPerMeter * r * b.goldExponent);
}
