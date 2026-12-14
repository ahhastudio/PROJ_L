// 도감 유물: 얻는 곳(상자·중간보스·볼거리·인간 성)을 해낸 기록에서 가진 유물을 고른다(저장할 것이 따로 없다).
// 효과는 computeStats가 노드와 같은 방식으로 붙인다.
import type { GameData, Progress, RelicDef } from './types';

/** 이 유물을 가졌는가: 얻는 곳을 이미 해냈다. */
export function relicOwned(def: RelicDef, p: Progress): boolean {
  switch (def.source.kind) {
    case 'landmark': return p.landmarksDone.includes(def.source.id);
    case 'wonder': return (p.wondersDone as string[]).includes(def.source.id);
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
