import { GAME_DATA } from './data';
import { downBee } from './bees';
import { recordLandmarks } from './landmark-events';
import { applyRegionClears, regionsOf } from './regions';
import type { Rng } from './rng';
import { computeStats } from './stats';
import type { ClassId, FoeId, GameData, NodeDef, Progress, RunResult, WonderId } from './types';
import { relicCostMult } from './relics';

export function newProgress(): Progress {
  return {
    version: 1, gold: 0, levels: {}, bestDistance: 0, runs: 0, raidsCleared: 0, raidPending: false, raidElapsed: 0,
    cleanup: { classes: [], remaining: 0 }, sealSeen: false, demonLordDefeated: false, castleFallen: false, foePending: null, wondersDone: [], landmarksDone: [],
    main: 'sword', cooldowns: { sword: 0, archer: 0, mage: 0, priest: 0 }, unionSeen: false, autoFireOff: false, fog: '', raidLayouts: {}, raidSeen: false, alarmOff: false, raidRest: 0, regionsCleared: [],
  };
}

/** 현재 레벨이 level일 때 다음 레벨을 사는 가격. */
export function nodeCost(def: NodeDef, level: number, pricing = GAME_DATA.balance.nodePricing): number {
  const fixed = def.earlyCosts?.[level];
  if (fixed !== undefined) return fixed;
  const base = Math.floor(def.baseCost * def.costGrowth ** level);
  if (base <= pricing.threshold) return Math.round(base * priceBand(pricing.bands, base));
  // 중반 수입 증가에 맞추되 고레벨 강화까지 같은 배수로 비싸지지 않게 추가 금액을 제한한다.
  const extra = base * ((base / pricing.threshold) ** pricing.exponent - 1);
  const cost = base + Math.min(extra, pricing.maxSurcharge);
  return Math.round(cost * priceBand(pricing.bands, cost));
}

/** 진행 구간마다 곱하는 배율 [값, 배율]. 값 사이는 로그 눈금으로 잇고 양 끝은 그대로 이어진다. */
function priceBand(bands: [number, number][] | undefined, cost: number): number {
  if (!bands?.length || !(cost > 0)) return 1;
  if (cost <= bands[0][0]) return bands[0][1];
  for (let i = 1; i < bands.length; i++) {
    const [a, ka] = bands[i - 1], [b, kb] = bands[i];
    if (cost < b) return ka + (kb - ka) * Math.log(cost / a) / Math.log(b / a);
  }
  return bands[bands.length - 1][1];
}

/** 지금 이 노드 한 레벨을 사는 값(상인의 인장 할인 포함). */
export function nodePrice(p: Progress, def: NodeDef, data: GameData): number {
  const base = nodeCost(def, p.levels[def.id] ?? 0, data.balance.nodePricing);
  const k = relicCostMult(p, data);
  return k === 1 ? base : Math.floor(base * k);
}

/** 선행 조건: requires가 비었거나, 그중 하나라도 레벨 1 이상(OR). 이미 산 노드는 연결이 바뀌어도 다시 잠기지 않는다. */
export function requirementsMet(p: Progress, def: NodeDef): boolean {
  const has = (r: string): boolean => (p.levels[r] ?? 0) >= 1;
  if (has(def.id)) return true;
  if (def.afterRaid && !p.raidSeen) return false;
  return def.requires.length === 0 || def.requires.some(has);
}

export function canBuy(p: Progress, nodeId: string, data: GameData): boolean {
  const def = data.nodes.find((n) => n.id === nodeId);
  if (!def) return false;
  const level = p.levels[nodeId] ?? 0;
  if (level >= def.maxLevel) return false;
  if (!requirementsMet(p, def)) return false;
  return p.gold >= nodePrice(p, def, data);
}

/** 살 수 있으면 골드를 내고 레벨을 1 올린다. 못 사면 p를 건드리지 않고 false. */
export function buyNode(p: Progress, nodeId: string, data: GameData): boolean {
  if (!canBuy(p, nodeId, data)) return false;
  const def = data.nodes.find((n) => n.id === nodeId)!;
  const level = p.levels[nodeId] ?? 0;
  p.gold -= nodePrice(p, def, data);
  p.levels[nodeId] = level + 1;
  return true;
}

/** 한 판의 결과를 진행에 반영한다. 최고 거리를 넘으면 보너스 골드를 준다. 잡은 이벤트 대상은 다시 나오지 않는다. */
export function applyRunResult(
  p: Progress, r: RunResult, data: GameData,
): { bestBonus: number; newBest: boolean; regions: string[]; regionBonus: number } {
  const b = data.balance;
  p.runs += 1;
  // 고양이가 달린 판은 골드만 번다. 기록, 구역, 결계, 볼거리는 영웅의 몫이다
  if (r.dash) { p.gold += r.gold; return { bestBonus: 0, newBest: false, regions: [], regionBonus: 0 }; }
  let bestBonus = 0;
  const distance = Math.min(r.distance, b.roadLength);
  // 막는 몬스터가 없는 왕국 쪽으로 쏜 것은 기록이 아니다
  const newBest = !r.peaceful && distance > p.bestDistance;
  if (newBest) {
    bestBonus = Math.floor(
      (distance - p.bestDistance) * b.bestBonusPerMeter
        * Math.exp(b.hpGrowthPerMeter * b.goldExponent * distance),
    );
    p.bestDistance = distance;
  }
  // 쏜 방위로 구역의 바깥 끝까지 갔으면 처음 깬 구역의 보너스
  const clears = r.bearing === undefined ? { cleared: [], bonus: 0 } : applyRegionClears(p, r.bearing, distance, regionsOf(data), data);
  const regionBonus = Math.floor(clears.bonus);
  p.gold += r.gold + bestBonus + regionBonus;
  if (r.sealBlocked || r.demonLordKilled) p.sealSeen = true;
  if (r.demonLordKilled) p.demonLordDefeated = true;
  recordLandmarks(p, r);
  if (r.castle && !p.castleFallen) p.foePending = r.castle === 'fallen' ? 'allKnights' : 'knights';
  const w = r.wonders ?? {};
  if (r.bee !== undefined) downBee(p, r.bee);
  if (w.dragon === 'fallen') { finishWonder(p, 'dragon'); delete p.dragon; }
  // 몸을 녹인 드워프들이 이사 온다
  if (r.campfire) finishWonder(p, 'dwarf');
  // 뼈를 맞히면 고양이가 깨어 거인의 대검을 물고 바로 따라온다
  if (w.bones) finishWonder(p, 'bones');
  // 한 번에 못 잡은 용은 깨어나 집으로 날아온다. 오는 동안 맞은 상처는 쌓인다
  if (w.dragon === 'hit' && !p.wondersDone.includes('dragon')) {
    p.dragon = { t: p.dragon?.t ?? 0, hp: Math.max(.01, (p.dragon?.hp ?? 1) - (r.dragonLoss ?? 0)) };
  }
  if (r.castle === 'fallen') p.castleFallen = true;
  for (const id of r.landmarksKilled) if (!p.landmarksDone.includes(id)) p.landmarksDone.push(id);
  return { bestBonus, newBest, regions: clears.cleared, regionBonus };
}

/** 마당 동료의 공격이 날아오는 용에게 낸 상처. 쓰러뜨렸으면 용사가 잡은 것과 같다. */
export function woundDragon(p: Progress, loss: number, fell: boolean): void {
  if (!p.dragon || loss <= 0) return;
  if (fell) { finishWonder(p, 'dragon'); delete p.dragon; }
  else p.dragon.hp = Math.max(.01, p.dragon.hp - loss);
}

function finishWonder(p: Progress, id: WonderId): void {
  if (!p.wondersDone.includes(id)) p.wondersDone.push(id);
}

/** 초반에는 같은 간격으로 오고, 방어에 성공할수록 다음 습격까지 더 오래 쉰다. */
export function raidInterval(cleared: number, data: GameData): number {
  const i = data.balance.raid.interval;
  const steps = Math.max(0, cleared + 1 - i.growAfter);
  return Math.min(i.maxSeconds, i.baseSeconds + steps * i.stepSeconds);
}

/** 마당과 일반 공격 중에만 호출한다. 용이 날아오는 동안은 멈춘다. 한 번 예약하면 방어가 끝날 때까지 중복 예약하지 않는다. */
/** 자명종이 시간제 습격을 센다(습격 모드나 마당의 큰 습격) */
export const timedRaids = (data: GameData): boolean => data.balance.raid.enabled || data.balance.visitors.horde.on;

export function tickRaid(p: Progress, dt: number, data: GameData): void {
  if (dt <= 0 || !timedRaids(data)) return;
  p.raidRest = Math.max(0, p.raidRest - dt);
  if (p.raidPending || p.dragon || alarmSilent(p)) return;
  const delay = raidInterval(p.raidsCleared, data);
  p.raidElapsed = Math.min(delay, p.raidElapsed + dt);
  if (p.raidElapsed + 1e-8 >= delay) p.raidPending = true;
}

const cleaningUp = (p: Progress): boolean => p.cleanup.remaining > 0 && p.cleanup.classes.length > 0;

/** 알람을 꺼 두었나. 첫 습격은 미룰 수 없으므로 치르기 전에는 늘 켜져 있다. */
const alarmSilent = (p: Progress): boolean => p.alarmOff && p.raidSeen;

/** 알람을 끄거나 켠다. 켜면 처음부터 다시 센다. 첫 습격 전이거나 이미 울렸으면 false. */
export function flipAlarm(p: Progress): boolean {
  if (!p.raidSeen || (p.raidPending && !cleaningUp(p))) return false;
  p.alarmOff = !p.alarmOff;
  p.raidElapsed = 0;
  p.raidPending = false;
  return true;
}

/** 지금 알람을 당겨 습격을 부를 수 있나(꺼 두었어도 된다). */
export function canPullAlarm(p: Progress): boolean {
  return p.raidSeen && !p.raidPending && !p.dragon && p.foePending === null && p.raidRest <= 0 && !cleaningUp(p);
}

/** 습격을 1분(raid.pull) 앞당긴다. 다 당기면 시간이 다 된 것과 같은 습격이 바로 온다. */
export function pullAlarm(p: Progress, data: GameData): boolean {
  if (!canPullAlarm(p)) return false;
  const delay = raidInterval(p.raidsCleared, data);
  p.raidElapsed = Math.min(delay, p.raidElapsed + data.balance.raid.pull);
  if (p.raidElapsed + 1e-8 >= delay) p.raidPending = true;
  return true;
}

/** 마당의 큰 습격이 끝났다. 집이 버텼으면 막아 낸 것으로 세고, 자명종은 처음부터 다시 간다. */
export function endHorde(p: Progress, held: boolean, data: GameData): void {
  p.raidSeen = true;
  p.raidPending = false;
  p.raidElapsed = 0;
  p.raidRest = data.balance.raid.rest;
  if (held) p.raidsCleared++;
}

export function raidReady(p: Progress): boolean {
  return !p.dragon && (p.foePending !== null || (p.raidPending && !cleaningUp(p)));
}

export type RaidNoticeState = 'calm' | 'soon' | 'now' | 'due' | 'cleaning' | 'off';
/** 마당의 습격 예고: 남은 초와 게이지 0..1. */
export interface RaidNotice { state: RaidNoticeState; left: number; fill: number }

/** 시간제 습격만 예고한다. 용·성·불가사의의 보복(foePending)은 놀라게 두려고 여기에 넣지 않는다. */
export function raidNotice(p: Progress, data: GameData): RaidNotice {
  if (p.raidPending) return { state: cleaningUp(p) ? 'cleaning' : 'due', left: 0, fill: 1 };
  const delay = raidInterval(p.raidsCleared, data);
  const left = Math.max(0, delay - p.raidElapsed);
  if (alarmSilent(p)) return { state: 'off', left, fill: Math.min(1, p.raidElapsed / delay) };
  const { soon, now } = data.balance.raid.notice;
  return { state: left <= now ? 'now' : left <= soon ? 'soon' : 'calm', left, fill: Math.min(1, p.raidElapsed / delay) };
}

/** 습격 결과 반영(foe: 화가 나서 온 무리면 습격 횟수에 세지 않는다. 습격에서 쓰러진 용은 둥지로 돌아가며 유물은 들판에서만 얻는다). 실패하면 동료(주인공이 아닌 해금 직업) 중 일부가 집 정리에 불려가고, 그 직업들을 돌려준다. */
export function applyRaidResult(
  p: Progress, success: boolean, gold: number, unlocked: ClassId[], data: GameData, rng: Rng, foe: FoeId | null = null,
): ClassId[] {
  p.gold += gold;
  p.raidSeen = true;
  if (foe) p.foePending = null;
  else {
    p.raidElapsed = 0;
    p.raidPending = false;
    p.raidRest = data.balance.raid.rest;
    if (success) p.raidsCleared += 1;
  }
  if (success) {
    if (!p.cleanup.classes.length) p.cleanup = { classes: [], remaining: 0 };
    return [];
  }
  return wreckHouse(p, unlocked, data, rng);
}

/** 용의 불길이 집을 태웠다. 습격에서 진 것과 똑같이 집을 치워야 하고, 용은 둥지로 돌아가 상처를 다 고친다. */
export function applyDragonFire(p: Progress, unlocked: ClassId[], data: GameData, rng: Rng): ClassId[] {
  delete p.dragon;
  const crew = wreckHouse(p, unlocked, data, rng);
  p.cleanup.burnt = true;
  return crew;
}

/** 마당에서 집을 지키지 못했다. 동료가 모두 달려들어 치우고, 그동안 마물도 쉰다. */
export function applySiege(p: Progress, unlocked: ClassId[], data: GameData, rng: Rng): ClassId[] {
  wreckHouse(p, unlocked, data, rng);
  return p.cleanup.classes = unlocked.filter((c) => c !== p.main);
}

/** 집이 망가졌다: 주인공이 아닌 동료 몇이 남아 치운다. */
function wreckHouse(p: Progress, unlocked: ClassId[], data: GameData, rng: Rng): ClassId[] {
  const count = unlocked.length >= 4 ? 2 : unlocked.length >= 2 ? 1 : 0;
  const pool = unlocked.filter((c) => c !== p.main);
  const picked: ClassId[] = [];
  for (let i = 0; i < count; i++) picked.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  // 혼자면 주인공이 직접 치운다. 싸울 사람이 없으니 짧다
  const { cleanupSeconds, soloCleanup } = data.balance;
  const duration = (unlocked.length < 2 && soloCleanup ? soloCleanup : cleanupSeconds) * computeStats(p, data).house.tidy;
  p.cleanup = { classes: picked, remaining: duration, duration };
  return picked;
}

export function tickCleanup(p: Progress, dt: number): void {
  if (p.cleanup.remaining <= 0) return;
  p.cleanup.remaining = Math.max(0, p.cleanup.remaining - dt);
  if (p.cleanup.remaining === 0) p.cleanup = { classes: [], remaining: 0 };
}

/** 그 직업이 주인공이 될 수 있나: 고용했고 집을 정리하는 중이 아니다. */
export function canBeMain(p: Progress, cls: ClassId, data: GameData): boolean {
  return computeStats(p, data).active.includes(cls);
}

/** 주인공을 바꾼다. 될 수 없으면 p를 건드리지 않고 false. */
export function setMain(p: Progress, cls: ClassId, data: GameData): boolean {
  if (!canBeMain(p, cls, data)) return false;
  p.main = cls;
  return true;
}
