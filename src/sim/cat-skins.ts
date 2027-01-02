import type { GameData, Progress } from './types';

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

/** 함께 산 뒤 고양이로 한 일. had: 발사 수로 열리던 때에 이미 얻은 털옷 */
export interface CatHome { since: number; skin: CatSkin; /** 달린 거리(m) */ ran: number; kills: number; seen: CatPlace[]; had?: CatSkin[] }

/** 고양이로 찾아가는 곳과, 거기 닿았다고 보는 거리(m). 고양이가 들어가지 못하는 땅(cat-dash.ts KEEP) 바로 밖까지다 */
const PLACES = { dwarf: 480, dragon: 470, tree: 430, human: 450, demon: 400 } as const;
export type CatPlace = keyof typeof PLACES;
const PLACE_IDS = Object.keys(PLACES) as CatPlace[];

type Goal = { ran: number } | { kills: number } | { place: CatPlace; label: string } | null;
const GOALS: Record<CatSkin, Goal> = {
  ginger: null,
  siamese: { ran: 1000 },
  fold: { kills: 5000 },
  american: { place: 'dwarf', label: 'Visit the Dwarf Camp with your cat' },
  russianBlue: { ran: 20000 },
  britishGolden: { place: 'dragon', label: "Visit the dragon's nest with your cat" },
  calico: { place: 'tree', label: 'Visit the World Tree with your cat' },
  tuxedo: { place: 'human', label: 'Visit the Human Castle with your cat' },
  snow: { kills: 50000 },
  bengal: { place: 'demon', label: 'Visit the Demon Castle with your cat' },
};
/** 예전에 털옷을 열던 발사 수. 이미 얻은 털옷을 지키는 데만 쓴다 */
const OLD_SHOTS: Record<CatSkin, number> = {
  ginger: 0, siamese: 1, fold: 3, american: 5, russianBlue: 8, britishGolden: 10, calico: 12, tuxedo: 16, snow: 20, bengal: 25,
};

export function newCat(since = 0, skin: CatSkin = 'ginger'): CatHome { return { since, skin, ran: 0, kills: 0, seen: [] }; }

export function welcomeCat(p: Progress): boolean {
  if (p.cat || !p.wondersDone.includes('bones')) return false;
  p.cat = newCat(p.runs);
  return true;
}

function goalOf(cat: CatHome, id: CatSkin) {
  const g = GOALS[id];
  const [label, done, target] = !g ? ['', 1, 1] as const
    : 'ran' in g ? ['Dash {0} m with your cat', Math.floor(cat.ran), g.ran] as const
      : 'kills' in g ? ['Defeat {0} monsters with your cat', cat.kills, g.kills] as const
        : [g.label, Number(cat.seen.includes(g.place)), 1] as const;
  return { id, label, value: Math.min(done, target), target, unlocked: done >= target || !!cat.had?.includes(id) };
}
const ownedCats = (cat: CatHome): CatSkin[] => CAT_IDS.filter(id => goalOf(cat, id).unlocked);

export function catCollection(p: Progress) {
  if (!p.cat) return;
  const cat = p.cat;
  return { goals: CAT_IDS.map(id => goalOf(cat, id)), equipped: cat.skin };
}
export type CatCollection = NonNullable<ReturnType<typeof catCollection>>;

/** 고양이가 한 번 달리고 멈췄다. 새로 열린 털옷을 돌려준다. */
export function catRan(p: Progress, metres: number, kills: number): CatSkin[] {
  const { cat } = p;
  if (!cat) return [];
  const had = ownedCats(cat);
  cat.ran += Math.max(0, metres);
  cat.kills += kills;
  return ownedCats(cat).filter(id => !had.includes(id));
}

/** 고양이가 지금 선 자리가 찾아갈 곳이면 기억한다. 새로 열린 털옷을 돌려준다. */
export function catVisited(p: Progress, wx: number, wy: number, data: GameData): CatSkin[] {
  const { cat } = p;
  if (!cat || cat.seen.length === PLACE_IDS.length) return [];
  const at = (id: CatPlace): { x: number; y: number } => id === 'human' ? { x: 0, y: -data.zones.humanCastleAt }
    : id === 'demon' ? { x: 0, y: data.zones.demonLordAt } : data.wonders.find(w => w.id === id)!;
  const place = PLACE_IDS.find(id => { const c = at(id); return !cat.seen.includes(id) && Math.hypot(wx - c.x, wy - c.y) < PLACES[id]; });
  if (!place) return [];
  const had = ownedCats(cat);
  cat.seen.push(place);
  return ownedCats(cat).filter(id => !had.includes(id));
}

export function equipCat(p: Progress, skin: CatSkin): boolean {
  if (!p.cat || !isCatSkin(skin) || !goalOf(p.cat, skin).unlocked) return false;
  p.cat.skin = skin;
  return true;
}

export function readCat(value: unknown, runs: number): CatHome | undefined {
  if (!value || typeof value !== 'object') return;
  const { since, skin, ran, kills, seen, had } = value as Record<string, unknown>;
  if (typeof since !== 'number' || !Number.isSafeInteger(since) || since < 0 || since > runs) return;
  const amount = (v: unknown): number => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  const cat = newCat(since);
  cat.ran = amount(ran);
  cat.kills = Math.floor(amount(kills));
  if (Array.isArray(seen)) cat.seen = PLACE_IDS.filter(id => seen.includes(id));
  // 고양이로 한 일이 없는 저장은 발사 수로 열리던 때의 것이다. 그때 얻은 털옷은 그대로 둔다
  const kept = Array.isArray(seen) ? CAT_IDS.filter(id => Array.isArray(had) && had.includes(id))
    : CAT_IDS.filter(id => id !== 'ginger' && runs - since >= OLD_SHOTS[id]);
  if (kept.length) cat.had = kept;
  // 이전 세이브의 british는 청회색 단색 털을 가리켰다.
  const id = skin === 'british' ? 'russianBlue' : skin;
  if (isCatSkin(id) && goalOf(cat, id).unlocked) cat.skin = id;
  return cat;
}
