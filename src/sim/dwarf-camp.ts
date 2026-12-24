// 설원의 드워프 야영지. 꺼져 가는 모닥불에 마법사의 불을 붙여 주면 드워프들이 몸을 녹이고 용사의 집 옆으로 이사 온다.
import { isSpecial } from './field';
import type { ClassId, GameData, Launch, Monster, PartyStats, Progress } from './types';

/** 불이 붙는 공격인가: 마법사가 가득 모아 쏘았거나 마법사가 낀 합동기다. 세기는 묻지 않는다. */
export function bringsFire(launch: Launch, main: ClassId, union: readonly ClassId[] | undefined): boolean {
  if (launch.auto || launch.dash || launch.sky) return false;
  return union ? union.includes('mage') : main === 'mage' && launch.chargeRatio >= 1;
}

/** 불을 붙여 준 답례로 받는 골드 */
export function campGold(gold: number, stats: PartyStats, data: GameData): number {
  return gold * stats.goldMult * (1 + data.balance.gemShare);
}

/** 광부가 1초에 캐는 골드: 영웅들이 가장 잘 벌었을 때의 몫 */
export function minerRate(p: Pick<Progress, 'bestGoldRate'>, stats: PartyStats): number {
  return (stats.relic?.yardIncome ?? 0) * (p.bestGoldRate ?? 0);
}

/** 영웅들이 들판에서 번 초당 골드를 재어 최고를 기억한다. 한 번뿐인 큰 골드(보스·용·상자)는 넣지 않는다. */
export class Takings {
  static readonly WINDOW = 30;
  private readonly bins = new Float64Array(Takings.WINDOW);
  private time = 0;

  /** 영웅이 쓰러뜨린 m의 골드. 보통 몬스터만 친다. */
  add(gold: number, m: Monster | undefined): void { if (gold > 0 && m && !isSpecial(m) && !m.awake && m.type !== 'portal' && m.type !== 'chest' && m.type !== 'miniboss') this.bins[Math.floor(this.time) % Takings.WINDOW] += gold; }

  /** 마당과 판의 시간만 흘린다. WINDOW초가 지날 때마다 그동안의 평균을 견준다. */
  tick(dt: number, p: Pick<Progress, 'bestGoldRate'>): void {
    const before = Math.floor(this.time);
    this.time += dt;
    for (let s = before + 1; s <= Math.floor(this.time); s++) {
      if (s >= Takings.WINDOW) {
        const rate = this.bins.reduce((a, b) => a + b, 0) / Takings.WINDOW;
        if (rate > (p.bestGoldRate ?? 0)) p.bestGoldRate = rate;
      }
      this.bins[s % Takings.WINDOW] = 0;
    }
  }

  reset(): void { this.bins.fill(0); this.time = 0; }
}
