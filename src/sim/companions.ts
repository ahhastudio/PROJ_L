import { monsterGold } from './spawn';
import { CLASS_ORDER } from './types';
import type { ClassId, GameData, PartyStats } from './types';

/** 동료: 쏠 수 있는(고용했고 정리 중이 아닌) 직업 중 주인공이 아닌 사람들. */
export function companions(stats: PartyStats): ClassId[] {
  return stats.active.filter((c) => c !== stats.main);
}

/**
 * 동료의 공격 한 번이 버는 골드: 집 근처 고블린 한 마리의 골드 × 골드 배율 × idle.rate.
 * 몬스터 골드가 거리와 무관하므로 직업·위력·최고 거리에 따라 달라지지 않는다.
 */
export function companionGold(stats: PartyStats, data: GameData): number {
  return monsterGold('goblin', data) * stats.goldMult * data.balance.idle.rate;
}

/** 동료의 차례: 성직자(cls 'priest')는 공격이 아니라 주인공을 축복하러 오는 차례다(gold 0). */
export interface CompanionShot { cls: ClassId; gold: number; }

/** 추적하는 공격이 나는 동안에도 마당에서 계속 쏘는 동료. 성직자의 축복과 그 합동기에 함께한 영웅은 돌아와서 잇는다. */
export function stayHome(stats: PartyStats, union: readonly ClassId[] = []): ClassId[] {
  return companions(stats).filter((c) => c !== 'priest' && !union.includes(c));
}

/** 동료들의 자동 공격 박자. 마당과 추적하는 공격이 나는 동안 step을 부른다(부르지 않으면 멈춘다). */
export class CompanionSim {
  /** 직업별 다음 공격까지 남은 초 */
  private readonly left: Record<ClassId, number>;

  /** 플레이어가 가만히 있은 시간(초) */
  private still = 0;
  private haste: PartyStats['haste'];

  constructor(private readonly data: GameData) {
    // 처음부터 어긋나게 시작해 한꺼번에 쏘지 않는다
    const gap = data.balance.idle.interval / CLASS_ORDER.length;
    this.left = { sword: gap, archer: gap * 2, mage: gap * 3, priest: gap * 4 };
  }

  /** 동료가 더 일하는 시간(초) */
  private overtime = 0;

  /** 플레이어가 한동안 가만히 있어 용사들도 일을 멈추고 노는 중인가. */
  get resting(): boolean { return this.still >= this.data.balance.idle.restAfter + this.overtime; }

  /** 주인공이 노는 중인가. 부려 먹기를 찍었으면 동료가 일하는 동안 먼저 논다. */
  get loafing(): boolean {
    const { restAfter, loafAfter } = this.data.balance.idle;
    return this.still >= (this.overtime > 0 ? Math.min(loafAfter, restAfter) : restAfter);
  }

  /** 마당에서 실제 발사 전에 자세를 준비한다. 휴식이 먼저라면 예고하지 않는다. */
  secondsToShot(cls: ClassId): number {
    const left = this.left[cls] / (this.haste?.[cls] ?? 1);
    return this.still + left < this.data.balance.idle.restAfter + this.overtime ? left : Infinity;
  }

  /** 다시 일하게 한다(마당을 떠날 때). */
  wake(): void { this.still = 0; }

  /** active: 이번 프레임에 플레이어가 무언가 조작했는지. who: 지금 쏠 수 있는 동료(나머지는 차례가 멈춘다). */
  step(dt: number, stats: PartyStats, active: boolean, who: readonly ClassId[] = companions(stats)): CompanionShot[] {
    const out: CompanionShot[] = [];
    if (!(dt > 0)) return out;
    this.haste = stats.haste;
    this.overtime = stats.overtime ?? 0;
    this.still = active ? 0 : this.still + dt;
    if (this.resting) return out;
    for (const cls of who) {
      this.left[cls] -= dt * (stats.haste?.[cls] ?? 1);
      if (this.left[cls] > 1e-9) continue;
      // 성직자는 쏘지 않고 bless.every마다 주인공에게 와서 축복한다(골드 없음)
      const priest = cls === 'priest';
      this.left[cls] += priest ? stats.bless?.every ?? this.data.balance.idle.interval : stats.allyInterval ?? this.data.balance.idle.interval;
      out.push({ cls, gold: priest ? 0 : companionGold(stats, this.data) });
    }
    return out;
  }
}
