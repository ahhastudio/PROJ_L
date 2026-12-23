// 도감 유물: 얻는 곳(상자·중간보스·볼거리·인간 성)을 해낸 기록에서 가진 유물을 고른다(저장할 것이 따로 없다).
// 효과는 computeStats가 노드와 같은 방식으로 붙인다.
import { tickCooldowns } from './unions';
import type { GameData, Monster, Progress, RelicDef, RelicStats, SimEvent } from './types';

/** 발동 당시 판의 수치를 쓰고, 실제 공유 중인 합동기 대기 시간에 한 번만 반영한다. */
export function applyRelicCooldown(e: SimEvent, progress: Progress, r?: RelicStats): void {
  if (e.type !== 'relic') return;
  if (e.kind === 'reset') tickCooldowns(progress, Number.MAX_VALUE);
  if (e.kind === 'time' && r) tickCooldowns(progress, r.haste);
}

/** 이 유물을 가졌는가: 얻는 곳을 이미 해냈다. */
export function relicOwned(def: RelicDef, p: Progress): boolean {
  switch (def.source.kind) {
    case 'landmark': return p.landmarksDone.includes(def.source.id);
    case 'wonder': return (def.source.id === 'tree' && !!p.landmarkEvents?.tree)
      || (p.wondersDone as string[]).includes(def.source.id);
    case 'castle': return p.castleFallen;
  }
}

/** 가진 유물(도감 순서). */
export function ownedRelics(p: Progress, data: GameData): RelicDef[] {
  return data.relics.filter((r) => relicOwned(r, p));
}

/** 얻는 곳 id에 걸린 유물(없으면 undefined). */
export function relicFrom(kind: RelicDef['source']['kind'], id: string, data: GameData): RelicDef | undefined {
  return data.relics.find((r) => r.source.kind === kind && r.source.id === id);
}

/** 흑기사의 투구가 더 세게 치는 대상(벽·결계 말고): 중간보스, 볼거리, 인간 성 */
const BIG_TYPES = new Set(['miniboss', 'humanCastle', 'worldTree', 'dwarfHall', 'dragon', 'giantBones']);

/** 0..1 결정적 난수(같은 a·b면 같은 값). 시뮬레이션이 매번 같게 나온다. */
export function roll(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** 발사 위력 배율: 풀차지(투구), 자동 발사(수정구), 다섯 번째마다(펜던트). shotNo는 0부터 센 발사 순번. */
export function launchBoost(r: RelicStats | undefined, chargeRatio: number, auto: boolean, shotNo: number): number {
  if (!r) return 1;
  return (chargeRatio >= 1 ? r.boostFull : 1) * (auto ? r.boostAuto : 1) * (shotNo % 5 === 4 ? r.boostSun : 1);
}

/** 한 번 맞힐 때의 유물 피해 배율: 치명타, 보스·벽·결계, 날아간 거리. */
export function relicHitMult(r: RelicStats | undefined, projId: number, m: Monster): number {
  const v = m.vulnerable ?? 1;     // Judgment (raid only)
  if (!r) return v;
  let k = roll(projId, m.id) < r.critChance ? r.critDamage : 1;
  if (m.boss || m.blocksRoad || BIG_TYPES.has(m.type)) k *= r.bossMult;
  if (r.reachPower > 0) k *= 1 + r.reachPower * Math.max(0, m.d) / 1000;
  return k * v;
}

/** 치명타의 운을 뺀 유물 피해 배율. 힘이 모자란지 넉넉한지를 가를 때 쓴다. */
export const steadyMult = (r: RelicStats | undefined, m: Monster): number => relicHitMult(r && { ...r, critChance: 0 }, 0, m);

/** 처치 골드 배율: 탐욕의 왕관이면 일부가 두 배. */
export function greedMult(r: RelicStats | undefined, m: Monster): number {
  return r && r.greed > 0 && roll(m.id, 7) < r.greed ? 2 : 1;
}

/** 가진 유물의 노드 값 배율(상인의 인장). 능력치 전체를 계산하지 않고 바로 곱한다. */
export function relicCostMult(p: Progress, data: GameData): number {
  let k = 1;
  for (const r of ownedRelics(p, data)) for (const e of r.effects) if (e.stat === 'cost.mult' && e.op === 'mul') k *= e.value;
  return k;
}
