import { chargeMult } from './aim';
import { CLASS_ORDER } from './types';
import type { ClassId, GameData, PartyStats } from './types';

/** 동료: 쏠 수 있는(고용했고 정리 중이 아닌) 직업 중 주인공이 아닌 사람들. */
export function companions(stats: PartyStats): ClassId[] {
  return stats.active.filter((c) => c !== stats.main);
}

/**
 * 동료의 공격 한 번이 버는 골드: 비차지 한 방에 딱 한 마리가 쓰러지는 거리의 몬스터 한 마리 골드.
 * hp·gold가 거리에 따라 e^(g·r)·e^(g·goldExponent·r)로 늘므로 그 거리의 골드 = baseGold × (한 방 ÷ baseHp)^goldExponent.
 * 최고 거리와 무관해 기록을 깨도 줄지 않는다. 관통·폭발·악마속성 배율 같은 직업의 성질은 넣지 않는다.
 */
export function companionGold(cls: ClassId, stats: PartyStats, data: GameData): number {
  const b = data.balance;
  const hit = stats[cls].power * chargeMult(0, b);
  return b.baseGold * (hit / b.baseHp) ** b.goldExponent * stats.goldMult * b.idle.rate;
}

export interface CompanionShot { cls: ClassId; gold: number; }

/** 동료들의 자동 공격 박자. 마당에 있는 동안만 step을 부른다(부르지 않으면 멈춘다). */
export class CompanionSim {
  /** 직업별 다음 공격까지 남은 초 */
  private readonly left: Record<ClassId, number>;

  constructor(private readonly data: GameData) {
    // 처음부터 어긋나게 시작해 한꺼번에 쏘지 않는다
    const gap = data.balance.idle.interval / CLASS_ORDER.length;
    this.left = { sword: gap, archer: gap * 2, mage: gap * 3, priest: gap * 4 };
  }

  step(dt: number, stats: PartyStats): CompanionShot[] {
    const out: CompanionShot[] = [];
    if (!(dt > 0)) return out;
    for (const cls of companions(stats)) {
      this.left[cls] -= dt;
      if (this.left[cls] > 1e-9) continue;
      this.left[cls] += this.data.balance.idle.interval;
      out.push({ cls, gold: companionGold(cls, stats, this.data) });
    }
    return out;
  }
}
