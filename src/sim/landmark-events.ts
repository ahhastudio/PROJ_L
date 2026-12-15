import type { Progress, RunResult } from './types';

export const LANDMARK_EVENTS = ['kingdom', 'dragon', 'tree', 'bones'] as const;
export type LandmarkEvent = typeof LANDMARK_EVENTS[number];
export type LandmarkLog = Partial<Record<LandmarkEvent, 'pending' | 'seen'>>;

export function cleanLandmarkLog(value: unknown): LandmarkLog | undefined {
  if (!value || typeof value !== 'object') return;
  const log: LandmarkLog = {};
  for (const id of LANDMARK_EVENTS) {
    const state = (value as Record<string, unknown>)[id];
    if (state === 'pending' || state === 'seen') log[id] = state;
  }
  return Object.keys(log).length ? log : undefined;
}

// The first hit counts even if it destroys the target. Fruit requires a full harvest.
// Never put the tree in wondersDone: the field must keep spawning it.
export function recordLandmarks(p: Progress, r: RunResult): void {
  function record(id: LandmarkEvent) { (p.landmarkEvents ??= {})[id] ??= 'pending'; }
  if (r.castle) record('kingdom');
  if (r.wonders?.dragon) record('dragon');
  if (r.wonders?.tree === 'fallen') record('tree');
  if (r.wonders?.bones) record('bones');
}

export function nextLandmark(p: Progress): LandmarkEvent | undefined {
  return LANDMARK_EVENTS.find(id => p.landmarkEvents?.[id] === 'pending');
}

// Stable platform keys. Reconcile from progress, including pre-comic saves,
// without starting cutscenes or awarding anything in the replay gallery.
export function landmarkAchievements(p: Progress): string[] {
  const log = p.landmarkEvents;
  const ids: string[] = [];
  if (log?.kingdom || p.castleFallen || p.foePending === 'knights' || p.foePending === 'allKnights') ids.push('ACH_ROYAL_RETALIATION');
  if (log?.dragon || p.wondersDone.includes('dragon') || p.foePending === 'dragon') ids.push('ACH_WAKE_DRAGON');
  if (log?.tree || p.wondersDone.includes('tree')) ids.push('ACH_WORLD_TREE');
  if (log?.bones || p.wondersDone.includes('bones') || p.foePending === 'bones') ids.push('ACH_WAKE_GIANT');
  if (p.castleFallen) ids.push('ACH_CASTLE_FALL');
  if (p.wondersDone.includes('dragon')) ids.push('ACH_DRAGON_SLAIN');
  if (p.wondersDone.includes('bones')) ids.push('ACH_GIANT_FALL');
  return ids;
}
