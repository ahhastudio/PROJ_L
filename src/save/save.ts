import { readCat } from '../sim/cat-skins';
import { readBees } from '../sim/bees';
import { readGiantCat } from '../sim/giant-cat';
import { RETIRED_NODES } from '../sim/retired-nodes';
import { normalizeKey } from '../sim/instances';
import { cleanLandmarkLog } from '../sim/landmark-events';
import { regionsOf } from '../sim/regions';
import { newProgress } from '../sim/progress';
import { CLASS_ORDER } from '../sim/types';
import type { ClassId, GameData, Progress, FoeId, RaidLayout } from '../sim/types';

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** 읽은 시점의 값만 복사한다. 저장·초기화는 이 페이지의 메모리에만 반영한다. */
export function temporaryStorage(source?: KV): KV {
  const items = new Map<string, string | null>();
  return {
    getItem(key) {
      if (!items.has(key)) items.set(key, source?.getItem(key) ?? null);
      return items.get(key) ?? null;
    },
    setItem(key, value) { items.set(key, value); },
    removeItem(key) { items.set(key, null); },
  };
}

function cleanRelicIds(value: unknown[], data: GameData): string[] {
  const valid = new Set(data.relics.map(r => r.id));
  return [...new Set(value.filter((s): s is string => typeof s === 'string' && valid.has(s)))];
}

export const SAVE_KEY = 'lazyhero.save.v1';

/** 저장소가 막혀 있어도 게임은 계속된다. */
/** 저장소를 감싸 마지막으로 읽거나 쓴 값을 기억한다. 다른 탭·도구가 그 뒤에 바꿨는지 알 수 있다. */
export class OwnedKV implements KV {
  private readonly last = new Map<string, string | null>();
  constructor(private readonly raw: KV) {}
  getItem(k: string): string | null {
    const v = this.raw.getItem(k);
    this.last.set(k, v);
    return v;
  }
  /** 그사이 남이 바꿨으면(다른 탭·도구) 덮어쓰지 않는다. 다시 읽은 뒤에는 쓴다. */
  setItem(k: string, v: string): void {
    if (this.changedElsewhere(k)) return;
    this.raw.setItem(k, v);
    this.last.set(k, v);
  }
  removeItem(k: string): void {
    this.raw.removeItem(k);
    this.last.set(k, null);
  }
  /** 이 저장소를 거치지 않고 값이 바뀌었다(한 번도 읽거나 쓰지 않았으면 false). */
  changedElsewhere(k: string): boolean {
    if (!this.last.has(k)) return false;
    try { return this.raw.getItem(k) !== this.last.get(k); } catch { return false; }
  }
}

export function saveProgress(kv: KV, p: Progress): void {
  try {
    kv.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {
    // 저장 실패는 무시한다.
  }
}

export function resetProgress(kv: KV): void {
  try {
    kv.removeItem(SAVE_KEY);
  } catch {
    // 지우기 실패는 무시한다.
  }
}

class BadSave extends Error {}

/** 지도 안개 글자: base64 글자만, 너무 길면 버린다(망가졌으면 처음 상태). */
function cleanFog(v: unknown): string {
  return typeof v === 'string' && v.length <= 20000 && /^[A-Za-z0-9+/]*$/.test(v) ? v : '';
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 숫자(또는 JSON이 NaN/Infinity 대신 쓰는 null)만 허용한다. 유한한 0 이상으로 맞추고, 상한이 있으면 자른다. */
function cleanNumber(v: unknown, max = Infinity): number {
  if (v !== null && typeof v !== 'number') throw new BadSave();
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return Math.min(v, max);
}

function cleanInt(v: unknown, max = Infinity): number {
  return Math.floor(cleanNumber(v, max));
}

function cleanBool(v: unknown): boolean {
  return v === true;
}

function cleanCleanup(v: unknown, cap: number): Progress['cleanup'] {
  if (!isPlainObject(v) || !Array.isArray(v.classes)) return { classes: [], remaining: 0 };
  const remaining = typeof v.remaining === 'number' && Number.isFinite(v.remaining)
    ? Math.min(Math.max(v.remaining, 0), cap) : 0;
  if (remaining <= 0) return { classes: [], remaining: 0 };
  const classes: ClassId[] = [];
  for (const c of v.classes as unknown[]) {
    if (CLASS_ORDER.includes(c as ClassId) && !classes.includes(c as ClassId)) classes.push(c as ClassId);
  }
  const burnt = v.burnt === true ? { burnt: true } : undefined;
  if (typeof v.duration === 'number' && Number.isFinite(v.duration)) {
    return { classes, remaining, duration: Math.min(cap, Math.max(remaining, v.duration)), ...burnt };
  }
  return { classes, remaining, ...burnt };
}

/** 직업별 남은 합동 쿨타임: 0..cooldown으로 자르고 없거나 이상하면 0(저장 전체를 버리지 않는다). */
function cleanCooldowns(v: unknown, cap: number): Progress['cooldowns'] {
  const out: Progress['cooldowns'] = { sword: 0, archer: 0, mage: 0, priest: 0 };
  if (!isPlainObject(v)) return out;
  for (const c of CLASS_ORDER) {
    const n = v[c];
    if (typeof n === 'number' && Number.isFinite(n)) out[c] = Math.min(cap, Math.max(0, n));
  }
  return out;
}

/** 실제 이벤트 대상 id만, 중복 없이. 배열이 아니면 빈 목록. */
function cleanLandmarks(v: unknown, data: GameData): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const id of v as unknown[]) {
    if (typeof id === 'string' && data.landmarks.some((l) => l.id === id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function parse(raw: string, data: GameData): Progress {
  const o: unknown = JSON.parse(raw);
  if (!isPlainObject(o) || o.version !== 1) throw new BadSave();
  if (!isPlainObject(o.levels)) throw new BadSave();

  const levels: Record<string, number> = {};
  for (const def of data.nodes) {
    if (!Object.prototype.hasOwnProperty.call(o.levels, def.id)) continue;
    const value = (o.levels as Record<string, unknown>)[def.id];
    levels[def.id] = typeof value === 'number' ? cleanInt(value, def.maxLevel) : 0;
  }
  // 10레벨이 넘던 노드는 둘로 나눴다(id_ii가 뒷부분). 예전 저장의 넘친 레벨은 뒷부분으로 옮긴다.
  for (const def of data.nodes) {
    if (!def.id.endsWith('_ii') || Object.prototype.hasOwnProperty.call(o.levels, def.id)) continue;
    const first = data.nodes.find(n => n.id === def.id.slice(0, -3));
    const old = first && (o.levels as Record<string, unknown>)[first.id];
    if (!first || typeof old !== 'number') continue;
    const over = cleanInt(Math.max(0, cleanNumber(old) - first.maxLevel));
    if (over > 0) levels[def.id] = Math.min(def.maxLevel, over);
  }
  // 없앤 노드에 쓴 골드는 돌려준다(돌려준 뒤 저장하면 그 노드는 사라지므로 한 번만)
  let refund = 0;
  for (const r of RETIRED_NODES) {
    const value = (o.levels as Record<string, unknown>)[r.id];
    if (typeof value !== 'number' || !Object.prototype.hasOwnProperty.call(o.levels, r.id)) continue;
    for (let l = 0; l < cleanInt(value, r.maxLevel); l++) refund += Math.floor(r.baseCost * r.costGrowth ** l);
  }

  // 없는 필드는 기본값을 쓴다(나중에 필드가 늘어도 예전 저장이 살아남는다). 있는데 형식이 틀리면 저장 전체를 버린다.
  const num = (v: unknown, max = Infinity): number => (v === undefined ? 0 : cleanNumber(v, max));
  const int = (v: unknown, max = Infinity): number => Math.floor(num(v, max));

  return {
    version: 1,
    gold: num(o.gold) + refund,
    ...(isPlainObject(o.population) && o.population.version === 1
      ? { population: o.population as unknown as Progress['population'] } : {}),
    levels,
    bestDistance: num(o.bestDistance, data.balance.roadLength),
    ...(Array.isArray(o.codexRead) ? { codexRead: cleanRelicIds(o.codexRead, data) } : {}),
    ...(Array.isArray(o.codexOrder) ? { codexOrder: cleanRelicIds(o.codexOrder, data) } : {}),
    ...(typeof o.codexSeen === 'number' && o.codexSeen > 0 && Number.isInteger(o.codexSeen) ? { codexSeen: o.codexSeen } : {}),
    ...(typeof o.bestGoldRate === 'number' && o.bestGoldRate > 0 && Number.isFinite(o.bestGoldRate) ? { bestGoldRate: o.bestGoldRate } : {}),
    runs: int(o.runs),
    cat: readCat(o.cat, int(o.runs)),
    raidsCleared: int(o.raidsCleared),
    // 이전 저장의 거리·발사 횟수 예약은 폐기하고 플레이 시간만 이어받는다.
    raidElapsed: num(o.raidElapsed, data.balance.raid.interval.maxSeconds),
    raidPending: o.raidElapsed !== undefined && cleanBool(o.raidPending),
    cleanup: cleanCleanup(o.cleanup, data.balance.cleanupSeconds),
    sealSeen: cleanBool(o.sealSeen) || cleanBool(o.demonLordDefeated),
    demonLordDefeated: cleanBool(o.demonLordDefeated),
    castleFallen: cleanBool(o.castleFallen),
    landmarkEvents: cleanLandmarkLog(o.landmarkEvents),
    // 예전에 열매를 얻은 세계수는 끝난 것으로 본다
    wondersDone: data.wonders.map((w) => w.id).filter((id) => (Array.isArray(o.wondersDone) && o.wondersDone.includes(id)) || (id === 'tree' && !!cleanLandmarkLog(o.landmarkEvents)?.tree)),
    bees: readBees(o.bees),
    foePending: typeof o.foePending === 'string' && o.foePending !== 'dragon' && o.foePending !== 'bones' && o.foePending in data.balance.foes ? (o.foePending as FoeId) : null,
    ...cleanDragon(o, data),
    // 예전 저장에서 해골 대군을 기다리던 판은 고양이가 막 깨어난 것으로 본다
    giantCat: Array.isArray(o.wondersDone) && o.wondersDone.includes('bones') ? undefined : readGiantCat(o.foePending === 'bones' ? {} : o.giantCat),
    ...(o.miner === true ? { miner: true as const } : {}),
    landmarksDone: cleanLandmarks(o.landmarksDone, data),
    main: CLASS_ORDER.includes(o.main as ClassId) ? (o.main as ClassId) : 'sword',
    cooldowns: cleanCooldowns(o.cooldowns, data.balance.union.cooldown),
    unionSeen: cleanBool(o.unionSeen),
    // 예전 저장: 습격을 이긴 적이 있으면 치른 것으로 본다
    raidSeen: cleanBool(o.raidSeen) || (typeof o.raidsCleared === 'number' && o.raidsCleared > 0),
    autoFireOff: cleanBool(o.autoFireOff),
    guardiansRest: cleanBool(o.guardiansRest) && !cleanBool(o.castleFallen),
    fog: cleanFog(o.fog),
    raidLayouts: cleanLayouts(o.raidLayouts),
    regionsCleared: Array.isArray(o.regionsCleared) ? regionsOf(data).map((r) => r.id).filter((id) => (o.regionsCleared as unknown[]).includes(id)) : [],
  };
}

/** 날아오는 용. 예전 저장에서 습격을 기다리던 용은 이제 막 깨어난 것으로 본다. */
function cleanDragon(o: Record<string, unknown>, data: GameData): Pick<Progress, 'dragon'> {
  if (Array.isArray(o.wondersDone) && o.wondersDone.includes('dragon')) return {};
  if (o.foePending === 'dragon') return { dragon: { t: 0, hp: 1 } };
  if (!isPlainObject(o.dragon)) return {};
  const { t, hp } = o.dragon;
  if (typeof t !== 'number' || typeof hp !== 'number' || !Number.isFinite(t) || !(hp > 0)) return {};
  return { dragon: { t: Math.max(0, Math.min(data.balance.dragon.seconds, t)), hp: Math.min(1, hp) } };
}

/** 맵마다의 습격 배치: 아는 영웅·물건 복사본의 유한한 [x, d] 또는 [x, d, 방위]만 남긴다. 예전의 자리 번호 배치(raidLayout)는 버린다. */
function cleanLayouts(v: unknown): Progress['raidLayouts'] {
  const out: Progress['raidLayouts'] = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [id, layout] of Object.entries(v as Record<string, unknown>)) {
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) continue;
    const one: RaidLayout = {};
    for (const [key, p] of Object.entries(layout as Record<string, unknown>)) {
      const k = normalizeKey(key);
      if (!k || !Array.isArray(p) || (p.length !== 2 && p.length !== 3) || !p.every(n => typeof n === 'number' && Number.isFinite(n))) continue;
      one[k] = p.length === 3 ? [p[0], p[1], p[2]] : [p[0], p[1]];
    }
    out[id] = one;
  }
  return out;
}

/** 저장이 없거나 망가졌으면 새 진행 상태. 값만 이상하면 필드별로 고쳐서 돌려준다. */
export function loadProgress(kv: KV, data: GameData): Progress {
  try {
    const raw = kv.getItem(SAVE_KEY);
    if (raw === null) return newProgress();
    return parse(raw, data);
  } catch {
    return newProgress();
  }
}
