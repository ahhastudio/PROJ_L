// 단독 공격의 성장(순수 계산): 노드를 찍을 때마다 이펙트가 조금씩 자란다. 화면 연출만 정하고 판정에는 관여하지 않는다.
import { artStage, type ArtStage } from './attack-evolution';
import type { ClassesData, ClassId, PartyStats } from './sim/types';

/** 날아가는 기술의 생김새를 정하는 값. */
export interface ShotGrowth {
  /** 공격 범위 0(처음)..1(범위 노드를 다 찍음): 폭, 곁가지, 폭발의 크기 */
  reach: number;
  /** 공격력 0..1: 두께, 겹, 꼬리의 길이, 심의 밝기 */
  force: number;
  /** 첫 공격력 노드 5·10레벨의 고유 모양 */
  stage: ArtStage;
  /** 신수의 성장 0(닫힘), .2(1단계)..1(5단계) */
  spirit: number;
}

export const SEED: ShotGrowth = { reach: 0, force: 0, stage: 0, spirit: 0 };

/** 힘이 이만큼(2의 거듭제곱) 커지면 다 자란다. 초반 노드의 몫이 크게 보이도록 완만하게 굽힌다. */
const FORCE_SPAN = 20, FORCE_BEND = .62;
/** 범위가 이만큼(2의 거듭제곱) 커지면 다 자란다. */
const REACH_SPAN = { sword: 3.4, archer: 3.6, mage: 2.2 } as const;

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

/** 연출의 화려함 0(노드 없음: 깨끗한 한 획)..1(다 자람). 신수가 깃들면 거의 다 화려하다. */
export const vigor = (g: ShotGrowth, spirit = g.spirit): number => clamp01(Math.max(.45 * g.force + .55 * g.reach + .1 * g.stage, spirit > 0 ? .8 + .2 * spirit : 0));
/** 발사·잔해·마무리에 쓰는 세기. 검사와 궁수는 노드가 없을 때 가볍게 시작하고, 마법사는 처음부터 한 방이 크다. */
export const zealOf = (cls: ClassId, g: ShotGrowth, spirit = g.spirit): number => (cls === 'sword' || cls === 'archer' ? vigor(g, spirit) : 1);
const doublings = (now: number, base: number): number => Math.log2(Math.max(1, now / base) || 1);

/** 지금 능력치에서 그 직업의 성장을 구한다(축복을 받으면 그만큼 더 자라 보인다). */
export function shotGrowth(cls: ClassId, stats: Pick<PartyStats, ClassId | 'union'>, base: Pick<ClassesData, ClassId>, levels: Record<string, number>): ShotGrowth {
  if (cls === 'priest') return { ...SEED, stage: artStage(cls, levels) };
  const width = cls === 'mage' ? doublings(stats.mage.radius, base.mage.radius) : doublings(stats[cls].halfWidth, base[cls].halfWidth);
  return {
    reach: clamp01(width / REACH_SPAN[cls]),
    force: clamp01(doublings(stats[cls].power, base[cls].power) / FORCE_SPAN) ** FORCE_BEND,
    stage: artStage(cls, levels),
    spirit: (stats.union.spiritLevels?.[cls] ?? 0) / 5,
  };
}
