import { nodeCost } from '../sim/progress';
import type { GameData } from '../sim/types';

// 합치기 전 궁수 노드의 비용표(2026-12 피어스·멀티샷 개편 전 값). 예전 저장의 레벨을 골드로 환산할 때만 쓴다.
interface OldNode { id: string; maxLevel: number; baseCost: number; costGrowth: number }
const OLD: Record<string, OldNode> = {
  archer_power: { id: 'archer_power', maxLevel: 10, baseCost: 15, costGrowth: 2.3 },
  archer_heavy: { id: 'archer_heavy', maxLevel: 10, baseCost: 150, costGrowth: 2.3 },
  archer_fletch: { id: 'archer_fletch', maxLevel: 6, baseCost: 40, costGrowth: 2.35 },
  archer_fletch_ii: { id: 'archer_fletch_ii', maxLevel: 6, baseCost: 6737.009580625001, costGrowth: 2.35 },
  archer_eagle: { id: 'archer_eagle', maxLevel: 8, baseCost: 500, costGrowth: 1.9 },
  archer_eagle_ii: { id: 'archer_eagle_ii', maxLevel: 7, baseCost: 84917.81520499996, costGrowth: 1.9 },
  archer_keep: { id: 'archer_keep', maxLevel: 8, baseCost: 400, costGrowth: 2.55 },
  archer_through: { id: 'archer_through', maxLevel: 2, baseCost: 6200, costGrowth: 9 },
};
/** 새 노드 id ← 합쳐진 예전 노드 id들 */
const BUNDLES: Record<string, string[]> = {
  archer_power: ['archer_power', 'archer_heavy'],
  archer_fletch: ['archer_fletch', 'archer_fletch_ii'],
  archer_eagle: ['archer_eagle', 'archer_eagle_ii'],
  archer_keep: ['archer_keep', 'archer_through'],
};
/** 저장 파일에 이 값이 있으면 합친 뒤 형식이다(예전 저장에는 없다). */
export const ARCHER_NODES_MARKER = 2;

function spent(def: OldNode, level: number): number {
  let gold = 0;
  for (let l = 0; l < level; l++) gold += Math.floor(def.baseCost * def.costGrowth ** l);
  return gold;
}
function oldLevel(levels: Record<string, unknown>, id: string): number | null {
  if (!Object.prototype.hasOwnProperty.call(levels, id)) return null;
  const v = levels[id];
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

/** 합쳐진 궁수 노드 4개를 예전 저장에서 골드 환산으로 옮긴다. 저장에 archerNodes 표식이 없고(예전 저장) 묶음 id가 있을 때만 돈다. */
export function migrateArcher(levels: Record<string, unknown>, data: GameData, archerNodes?: unknown): { levels: Record<string, number>; refund: number } {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(levels)) out[k] = typeof v === 'number' ? v : 0;
  if (archerNodes !== undefined) return { levels: out, refund: 0 };

  let refund = 0;
  for (const [newId, oldIds] of Object.entries(BUNDLES)) {
    const def = data.nodes.find((n) => n.id === newId);
    if (!def || !oldIds.some((id) => oldLevel(levels, id) !== null)) continue;
    const [baseId, extraId] = oldIds;
    const base = OLD[baseId], extra = OLD[extraId];
    const b = oldLevel(levels, baseId) ?? 0;
    // 나누기 전 저장: 앞 노드 최대치를 넘은 레벨은 뒷 노드 레벨로 본다
    const e = oldLevel(levels, extraId) ?? Math.max(0, b - base.maxLevel);
    let gold = spent(base, Math.min(b, base.maxLevel)) + spent(extra, Math.min(e, extra.maxLevel));
    let level = 0;
    while (level < def.maxLevel && nodeCost(def, level) <= gold + 10) gold -= nodeCost(def, level++);
    gold = Math.max(0, gold);
    for (const id of oldIds) delete out[id];
    if (level > 0) out[newId] = level;
    refund += gold;
  }
  return { levels: out, refund };
}
