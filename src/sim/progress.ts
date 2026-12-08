import type { GameData, NodeDef, Progress } from './types';

export function newProgress(): Progress {
  return {
    version: 1, gold: 0, levels: {}, bestDistance: 0, runs: 0, raidsCleared: 0, raidPending: false,
    cleanup: { classes: [], remaining: 0 }, demonLordDefeated: false,
  };
}

/** 현재 레벨이 level일 때 다음 레벨을 사는 가격. */
export function nodeCost(def: NodeDef, level: number): number {
  return Math.floor(def.baseCost * def.costGrowth ** level);
}

export function canBuy(p: Progress, nodeId: string, data: GameData): boolean {
  const def = data.nodes.find((n) => n.id === nodeId);
  if (!def) return false;
  const level = p.levels[nodeId] ?? 0;
  if (level >= def.maxLevel) return false;
  if (def.requires.length > 0 && !def.requires.some((r) => (p.levels[r] ?? 0) >= 1)) return false;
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
