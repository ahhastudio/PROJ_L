import type { ClassId } from './sim/types';

// 마당·들판 전용. 일시적인 축복, 다른 공격력 노드, 습격 스킬은 단계에 관여하지 않는다.
export const POWER_ART = {
  sword:  { node: 'sword_root',   names: ['Twin crescent', 'Shattering rift'] },
  archer: { node: 'archer_power', names: ['Electric current', 'Forked lightning'] },
  mage:   { node: 'mage_power',   names: ['Orbiting flames', 'White-hot sun'] },
  priest: { node: 'priest_pray',  names: ['Double halo', 'Golden wings and light pillar'] },
} as const satisfies Record<ClassId, { node: string; names: readonly [string, string] }>;

export const ART_LEVELS = [5, 10] as const;
export type ArtStage = 0 | 1 | 2;
export function artStage(cls: ClassId, levels: Record<string, number>): ArtStage {
  const n = levels[POWER_ART[cls].node] ?? 0;
  return n >= ART_LEVELS[1] ? 2 : n >= ART_LEVELS[0] ? 1 : 0;
}
