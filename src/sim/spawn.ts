import type { GameData } from './types';

/** 집에서 거리 r에 있는 type 몬스터의 체력. */
export function monsterHp(type: string, r: number, data: GameData): number {
  const b = data.balance;
  return b.baseHp * data.monsters[type].hpMult * Math.exp(b.hpGrowthPerMeter * r);
}

/** type 몬스터의 처치 골드. 거리·방향과 무관한 정수. */
export function monsterGold(type: string, data: GameData): number {
  return data.monsters[type].gold;
}
