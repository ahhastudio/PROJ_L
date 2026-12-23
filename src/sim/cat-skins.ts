import type { Progress } from './types';

export const CAT_SKINS = {
  ginger: 'Ginger Tabby', siamese: 'Siamese', fold: 'Scottish Fold',
  american: 'American Shorthair', russianBlue: 'Russian Blue', britishGolden: 'British Shorthair', calico: 'Calico',
  tuxedo: 'Tuxedo', snow: 'Snow White', bengal: 'Bengal',
} as const;
export type CatSkin = keyof typeof CAT_SKINS;
export const CAT_IDS = Object.keys(CAT_SKINS) as CatSkin[];
export function isCatSkin(value: unknown): value is CatSkin {
  return typeof value === 'string' && Object.hasOwn(CAT_SKINS, value);
}

/** 첫 마중이 끝난 시점부터 정산된 발사 수만 센다. */
export interface CatHome { since: number; skin: CatSkin }
const targets: Record<CatSkin, number> = {
  ginger: 0, siamese: 1, fold: 3, american: 5, russianBlue: 8, britishGolden: 10, calico: 12, tuxedo: 16, snow: 20, bengal: 25,
};

export function welcomeCat(p: Progress): boolean {
  if (p.cat || !p.wondersDone.includes('bones')) return false;
  p.cat = { since: p.runs, skin: 'ginger' };
  return true;
}

export function catCollection(p: Progress) {
  if (!p.cat) return;
  const runs = Math.max(0, p.runs - p.cat.since);
  const goals = CAT_IDS.map(id => ({ id, target: targets[id], unlocked: runs >= targets[id] }));
  return { runs, goals, equipped: p.cat.skin };
}
export type CatCollection = NonNullable<ReturnType<typeof catCollection>>;

export function unlockedCat(p: Progress): CatSkin | undefined {
  if (!p.cat) return;
  const runs = p.runs - p.cat.since;
  return CAT_IDS.find(id => runs === targets[id]);
}

export function equipCat(p: Progress, skin: CatSkin): boolean {
  if (!p.cat || !isCatSkin(skin) || p.runs - p.cat.since < targets[skin]) return false;
  p.cat.skin = skin;
  return true;
}

export function readCat(value: unknown, runs: number): CatHome | undefined {
  if (!value || typeof value !== 'object') return;
  const { since, skin } = value as { since?: unknown; skin?: unknown };
  if (typeof since !== 'number' || !Number.isSafeInteger(since) || since < 0 || since > runs) return;
  // 이전 세이브의 british는 청회색 단색 털을 가리켰다.
  const id = skin === 'british' ? 'russianBlue' : skin;
  return { since, skin: isCatSkin(id) && runs - since >= targets[id] ? id : 'ginger' };
}
