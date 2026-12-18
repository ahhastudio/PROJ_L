// 지역 레벨: 북·동·서 × 들판·숲·황무지 아홉 구역(남쪽 왕국, 앞마당, 마왕성 고리는 빠진다).
// 구역마다 권장 레벨(balance.regions.levels)이 있고, 내 레벨(산 노드 레벨의 합)과 견줘 색을 정한다.
// 한 판에서 구역의 바깥 끝까지 날아가면 그 구역을 깨고, 처음 깬 구역은 골드 보너스를 준다(순수 계산).
import { GAME_DATA } from './data';
import { sectorAt, sectorScale } from './field';
import type { GameData, Progress, SectorDef, ZoneDef } from './types';

export const REGION_ZONES = ['meadow', 'forest', 'waste'] as const;

export interface Region {
  id: string;
  sector: SectorDef;
  zone: ZoneDef;
  level: number;
}

const SIDE: Record<string, string> = { north: 'North', east: 'East', west: 'West' };

/** 화면에 쓰는 이름(예: East Forest). */
export function regionName(region: Region): string {
  return `${SIDE[region.sector.id] ?? region.sector.name} ${region.zone.name}`;
}

export type RegionColor = 'red' | 'yellow' | 'green';

export function regionsOf(data: GameData): Region[] {
  const out: Region[] = [];
  for (const sector of data.sectors) {
    if (sector.densityMult === 0) continue;
    for (const zid of REGION_ZONES) {
      const zone = data.zones.zones.find((z) => z.id === zid)!;
      const id = `${sector.id}-${zid}`;
      out.push({ id, sector, zone, level: data.balance.regions.levels[id] ?? 0 });
    }
  }
  return out;
}

export const REGIONS: readonly Region[] = regionsOf(GAME_DATA);

/** 세계 좌표(집이 원점)의 구역. 구역이 아니면 null. */
export function regionAt(wx: number, wy: number, regions: readonly Region[] = REGIONS, data: GameData = GAME_DATA): Region | null {
  const r = Math.hypot(wx, wy);
  const sector = sectorAt(Math.atan2(wx, wy), data);
  return regions.find((g) => g.sector.id === sector.id && r >= g.zone.from && r < g.zone.to) ?? null;
}

/** 내 레벨: 산 노드 레벨의 합. */
export function playerLevel(p: Progress): number {
  let sum = 0;
  for (const v of Object.values(p.levels)) sum += v;
  return sum;
}

/** 권장보다 낮으면 빨강, 넉넉히(권장 + max(10, 권장의 절반)) 위면 초록, 그 사이는 노랑. */
export function regionColor(player: number, level: number): RegionColor {
  if (player < level) return 'red';
  return player >= level + Math.max(10, level * 0.5) ? 'green' : 'yellow';
}

/** 그 구역 적의 골드 배율: 초록이면 balance.regions.greenGold. */
export function regionGoldFactor(region: Region, p: Progress, data: GameData = GAME_DATA, level = playerLevel(p)): number {
  return regionColor(level, region.level) === 'green' ? data.balance.regions.greenGold : 1;
}

/** 방위 bearing으로 distance까지 날아가면 깨는 구역들(안쪽부터). */
export function regionsClearedBy(bearing: number, distance: number, regions: readonly Region[] = REGIONS, data: GameData = GAME_DATA): string[] {
  const sector = sectorAt(bearing, data);
  return regions.filter((g) => g.sector.id === sector.id && distance >= g.zone.to).map((g) => g.id);
}

/** 구역을 처음 깼을 때의 골드: 바깥 끝 적 한 마리 골드 × clearBonus. */
export function clearBonus(region: Region, data: GameData = GAME_DATA): number {
  const b = data.balance;
  return b.regions.clearBonus * b.baseGold * (b.regions.clearGold ?? b.field.gold) * sectorScale(region.sector.goldMult, region.zone.to, b)
    * Math.exp(b.hpGrowthPerMeter * b.goldExponent * region.zone.to);
}

/** 처음 깬 구역을 기록하고 보너스 합을 돌려준다(골드는 더하지 않는다). */
export function applyRegionClears(p: Progress, bearing: number, distance: number, regions: readonly Region[] = REGIONS, data: GameData = GAME_DATA): { cleared: string[]; bonus: number } {
  const cleared = regionsClearedBy(bearing, distance, regions, data).filter((id) => !p.regionsCleared.includes(id));
  let bonus = 0;
  for (const id of cleared) { p.regionsCleared.push(id); bonus += clearBonus(regions.find((g) => g.id === id)!, data); }
  return { cleared, bonus };
}
