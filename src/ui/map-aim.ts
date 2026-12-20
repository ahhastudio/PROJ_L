import type { ClassId } from '../sim/types';

/** What a world-map click on a lockable target (monster pin or chest) does for the active hero. */
export type MapClickAction = 'lock' | 'turn';

/** Only the archer locks on; every other hero just turns toward the target once (no toast). */
export function mapClickAction(hero: ClassId): MapClickAction {
  return hero === 'archer' ? 'lock' : 'turn';
}
