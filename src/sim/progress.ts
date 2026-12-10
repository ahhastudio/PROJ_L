import type { Rng } from './rng';
import { computeStats } from './stats';
import { CLASS_ORDER } from './types';
import type { ClassId, GameData, NodeDef, PartyStats, Progress, RunResult } from './types';

export function newProgress(): Progress {
  return {
    version: 1, gold: 0, levels: {}, bestDistance: 0, runs: 0, raidsCleared: 0, raidPending: false,
    cleanup: { classes: [], remaining: 0 }, demonLordDefeated: false, landmarksDone: [],
    main: 'sword', unionGauge: 0, unionSeen: false,
  };
}

/** 현재 레벨이 level일 때 다음 레벨을 사는 가격. */
export function nodeCost(def: NodeDef, level: number): number {
  return Math.floor(def.baseCost * def.costGrowth ** level);
}

/** 선행 조건: requires가 비었거나, 그중 하나라도 레벨 1 이상(OR). */
export function requirementsMet(p: Progress, def: NodeDef): boolean {
  return def.requires.length === 0 || def.requires.some((r) => (p.levels[r] ?? 0) >= 1);
}

export function canBuy(p: Progress, nodeId: string, data: GameData): boolean {
  const def = data.nodes.find((n) => n.id === nodeId);
  if (!def) return false;
  const level = p.levels[nodeId] ?? 0;
  if (level >= def.maxLevel) return false;
  if (!requirementsMet(p, def)) return false;
  return p.gold >= nodeCost(def, level);
}

/** 살 수 있으면 골드를 내고 레벨을 1 올린다. 못 사면 p를 건드리지 않고 false. */
export function buyNode(p: Progress, nodeId: string, data: GameData): boolean {
  if (!canBuy(p, nodeId, data)) return false;
  const def = data.nodes.find((n) => n.id === nodeId)!;
  const level = p.levels[nodeId] ?? 0;
  p.gold -= nodeCost(def, level);
  p.levels[nodeId] = level + 1;
  return true;
}

const RAID_COUNT = 4;

/** 한 판의 결과를 진행에 반영한다. 최고 거리를 넘으면 보너스 골드를 준다. 잡은 이벤트 대상은 다시 나오지 않는다. */
export function applyRunResult(
  p: Progress, r: RunResult, data: GameData,
): { bestBonus: number; newBest: boolean } {
  const b = data.balance;
  p.runs += 1;
  let bestBonus = 0;
  const distance = Math.min(r.distance, b.roadLength);
  const newBest = distance > p.bestDistance;
  if (newBest) {
    bestBonus = Math.floor(
      (distance - p.bestDistance) * b.bestBonusPerMeter
        * Math.exp(b.hpGrowthPerMeter * b.goldExponent * distance),
    );
    p.bestDistance = distance;
  }
  p.gold += r.gold + bestBonus;
  if (r.demonLordKilled) p.demonLordDefeated = true;
  for (const id of r.landmarksKilled) if (!p.landmarksDone.includes(id)) p.landmarksDone.push(id);
  if (p.raidsCleared < RAID_COUNT && p.bestDistance >= data.zones.gatekeepers[p.raidsCleared]) {
    p.raidPending = true;
  }
  return { bestBonus, newBest };
}

export function raidReady(p: Progress): boolean {
  return p.raidPending && p.cleanup.remaining <= 0;
}

/** 습격 결과 반영. 실패하면 동료(주인공이 아닌 해금 직업) 중 일부가 집 정리에 불려가고, 그 직업들을 돌려준다. */
export function applyRaidResult(
  p: Progress, success: boolean, gold: number, unlocked: ClassId[], data: GameData, rng: Rng,
): ClassId[] {
  p.gold += gold;
  if (success) {
    p.raidsCleared += 1;
    p.raidPending = false;
    return [];
  }
  const count = unlocked.length >= 4 ? 2 : unlocked.length >= 2 ? 1 : 0;
  const pool = unlocked.filter((c) => c !== p.main);
  const picked: ClassId[] = [];
  for (let i = 0; i < count; i++) picked.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  p.cleanup = { classes: picked, remaining: count > 0 ? data.balance.cleanupSeconds : 0 };
  return picked;
}

export function tickCleanup(p: Progress, dt: number): void {
  if (p.cleanup.remaining <= 0) return;
  p.cleanup.remaining = Math.max(0, p.cleanup.remaining - dt);
  if (p.cleanup.remaining === 0) p.cleanup.classes = [];
}

/** 합동 게이지: 처치 kills마리만큼 채운다(해금 전에는 그대로). 1에서 멈춘다. 합동기 자신의 처치는 넣지 않는다(부르는 쪽 몫). */
export function chargeUnion(p: Progress, kills: number, stats: PartyStats, data: GameData): void {
  if (!stats.union.unlocked || !(kills > 0)) return;
  p.unionGauge = Math.min(1, p.unionGauge + kills * data.balance.union.gaugePerKill * stats.union.chargeRate);
}

/** 합동기를 쓸 수 있나: 해금, 게이지 가득, 네 직업이 모두 발사에 참여(정리 중이 아님). */
export function unionReady(p: Progress, stats: PartyStats): boolean {
  return stats.union.unlocked && p.unionGauge >= 1 && CLASS_ORDER.every((c) => stats.active.includes(c));
}

/** 합동기를 썼다: 게이지를 비우고 긴 포즈 연출을 본 것으로 둔다. */
export function spendUnion(p: Progress): void {
  p.unionGauge = 0;
  p.unionSeen = true;
}

/** 그 직업이 주인공이 될 수 있나: 고용했고 집을 정리하는 중이 아니다. */
export function canBeMain(p: Progress, cls: ClassId, data: GameData): boolean {
  return computeStats(p, data).active.includes(cls);
}

/** 주인공을 바꾼다. 될 수 없으면 p를 건드리지 않고 false. */
export function setMain(p: Progress, cls: ClassId, data: GameData): boolean {
  if (!canBeMain(p, cls, data)) return false;
  p.main = cls;
  return true;
}
