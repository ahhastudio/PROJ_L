import { CELL, FloodGrid, FloodHorde, SIDE, pickRaidMap, type FloodSetup } from './flood';
import { RelicCombat, relicReach } from './relic-combat';
import { launchBoost } from './relics';
import { ALL_INSTANCES, classOf, copies, copyOf, hasFacing, instanceKey, itemOf, normalizeKey, ownedInstances } from './instances';
import { toWorld } from './field';
import type { RaidTerrain } from './raid-terrain';
import { shotSpeed, skillReach } from './techniques';
import { raidBlessing } from './blessing';
import { createProjectile, killMonster, projectileHeight, stepProjectile } from './projectiles';
import type { Population } from './population';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import { CLASS_ORDER } from './types';
import { unionReach } from './union-moves';
import { findUnion } from './unions';
import { NO_DEVICE, clockSpec, fanSpec, pillowSpec, sprinklerSpec, type DeviceStats } from './devices';
import type { Balance, ClassId, FoeId, GameData, ItemId, Placeable, RaidLayout, Launch, Monster, PartyStats, Projectile, ShotClass, SimEvent, UnionSpec } from './types';

const EPS = 1e-9;
/** Scorched Ground: the most burning patches kept at once (the view draws this many). */
export const SCORCH_CAPACITY = 64;
const PROJECTILE_OVERSHOOT = 50;   // 시작 구역 끝을 이만큼 넘으면 기술 소멸(m)

/** 기본 자리(balance.raid.slots 번호). 뒷줄 0..4, 앞줄 5..8. 벽에 걸리면 가까운 빈 땅으로 옮긴다. */
/** 처음 놓일 때 복사본끼리 벌리는 거리(m): 배치 화면의 단추가 겹치지 않을 만큼 */
const COPY_SPREAD = 9;
/** at을 집 둘레로 COPY_SPREAD m만큼 옆으로(side: 1이면 시계 방향, -1이면 반대) 옮긴 자리 */
function beside(at: { x: number; y: number }, side: number): { x: number; y: number } {
  const dist = Math.hypot(at.x, at.y), a = Math.atan2(at.x, at.y) + side * COPY_SPREAD / Math.max(COPY_SPREAD, dist);
  return { x: Math.sin(a) * dist, y: Math.cos(a) * dist };
}
const DEFAULT_POST: Record<ClassId | ItemId, number> = { sofa: 0, archer: 1, pillow: 2, mage: 3, sprinkler: 4, clock: 5, priest: 6, sword: 7, fan: 8 };
/** 따로 알려 주지 않았을 때 자리에 있다고 보는 것: 영웅 넷과 예전 물건 셋 하나씩 */
const OLD_PRESENT: readonly Placeable[] = [...CLASS_ORDER, 'pillow', 'clock', 'fan'];
/** 돌려 두지 않은 것이 이만큼(m) 트인 쪽을 찾는다(openFacing) */
const OPEN_REACH = 60;
/** openFacing이 바깥쪽 ±90°를 나눠 보는 수(짝수) */
const OPEN_STEPS = 36;
const NO_ITEMS: Record<ItemId, number> = { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 };
/** 물건 복사본마다의 상태. wait: 다음 베개까지, ring: 자명종이 터지기까지(안 울리면 -1), rest: 자명종이 쉬는 시간 */
interface Gear { wait: number; ring: number; rest: number; }
function known(key: Placeable): string {
  const k = normalizeKey(key);
  if (!k) throw new Error('Unknown raid placeable: ' + key);
  return k;
}
/** 날아가는 베개: (x,y)에서 (tx,ty)로 T초 */
interface Pillow { tx: number; ty: number; t: number; T: number; }

export interface ArcherSegment { ox: number; oy: number; bearing: number; length: number }

interface Scheduled { cls: ShotClass; launch: Launch; stats: PartyStats; union?: UnionSpec; }

/** index번째(0부터) 습격의 마릿수, 몇 마리 몫인지, 체력 배율, 갈래 수. 마지막 난이도 이후에도 물량과 체력이 늘어난다. */
/** 습격 동료의 사거리(m). 궁수는 망루(Watchtower) 노드만큼 더 멀리 본다. */
export function companionRange(cls: ClassId, stats: PartyStats, data: GameData): number {
  return data.balance.raid.companionRange[cls] * (cls === 'archer' ? stats.archer.raidRange ?? 1 : 1);
}

/** 성직자의 유탄 한 발의 피해. 성직자의 위력은 자라지 않으므로 가장 센 동료를 따라간다. */
export function grenadePower(stats: PartyStats, data: GameData): number {
  const r = data.balance.raid;
  const best = Math.max(stats.sword.power, ...stats.active.filter((c) => c !== 'priest').map((c) => stats[c].power));
  return best * r.companionPower * r.aim.power * (r.grenade?.power ?? 0);
}

/** 유탄이 날아가는 동안 표적이 움직일 거리를 두 번 보정한다. */
export function leadGrenade(x: number, y: number, m: Monster, vx: number, vy: number, speed: number) {
  let tx = m.wx, ty = m.wy, T = Math.hypot(tx - x, ty - y) / speed;
  for (let n = 0; n < 2; n++) {
    tx = m.wx + vx * T; ty = m.wy + vy * T;
    T = Math.hypot(tx - x, ty - y) / speed;
  }
  return { tx, ty, T };
}

/** The priest companion's zone: raiders inside walk slower (Heavy Lullaby) and take more damage (Judgment). */
export function priestZone(stats: PartyStats, data: GameData): { radius: number; factor: number } {
  const r = data.balance.raid;
  return { radius: r.slowRadius * (stats.priest.raidSlowRadius ?? 1), factor: r.slowFactor * (stats.priest.raidSlowFactor ?? 1) };
}

export function raidSize(index: number, data: GameData): { tier: number; count: number; budget: number; hpFactor: number; streams: number } {
  const r = data.balance.raid;
  const tier = Math.min(index, r.difficulty.length - 1);
  const extra = index - tier, stage = r.difficulty[tier];
  return {
    tier, budget: stage.budget, streams: stage.streams,
    count: Math.min(r.countCap, Math.round(stage.count * r.countGrowth ** extra)),
    // 반복 습격도 풀 강화로 방어할 수 있게 마지막 단계 이후의 체력 증가를 제한한다.
    hpFactor: Math.min(r.hpFactorCap, stage.hpFactor * r.hpGrowth ** extra),
  };
}

/** 습격: 몬스터 떼가 집으로 흘러오는 동안 배치한 영웅 전원이 자기 자리에서 스스로 쏜다. */
export class RaidSim {
  /** 위치의 기준은 wx·wy. step()이 끝나면 살아 있는 몬스터는 d = 집에서의 거리, x = 0. id는 배열 번호. */
  readonly monsters: Monster[] = [];
  readonly relics = new RelicCombat(this.monsters);
  private shotNo = 0;
  /** 나는 기술. 끝난 것은 다음 step에서 빠진다. */
  readonly projectiles: Projectile[] = [];
  /** 몰려오는 중심 방위(라디안, 0 = 정북, 시계 방향). */
  readonly bearing: number;
  /** 습격 규모에 따른 대표 방위(모의 플레이 조준용) */
  readonly streams: number[] = [];
  readonly terrain: RaidTerrain;
  /** 이번 습격의 미로 */
  readonly grid: FloodGrid;
  readonly mapId: string;
  /** 영웅과 물건을 놓을 수 있는 자리(세계 좌표) */
  readonly posts: readonly { x: number; y: number }[];
  outcome: 'ongoing' | 'success' | 'fail' = 'ongoing';
  time = 0;
  /** 집의 상태: 1 멀쩡 .. 0 엉망(실패) */
  house = 1;
  /** 울타리의 상태: 1 멀쩡 .. 0 무너짐. 울타리를 세우지 않았으면 null */
  fence: number | null = null;
  private readonly horde: FloodHorde;
  private readonly candidates: Monster[] = [];
  private readonly leakLimit: number;
  private readonly schedule: Scheduled[] = [];
  private readonly pos = {} as Record<Placeable, { x: number; y: number }>;
  /** 한 마리 몫의 체력(물건 피해의 기준) */
  private readonly unitHp: number;
  private readonly pillows: Pillow[] = [];
  private readonly grenades: Pillow[] = [];
  /** 유탄에 맞아 느린 초(몬스터 번호별) */
  private hushLeft?: Float32Array;
  private readonly gear = new Map<string, Gear>();
  /** 이번 습격에 실제로 나온 영웅·물건 복사본(equip 전에는 null) */
  private present: readonly string[] | null = null;
  private levels: Record<ItemId, number> = NO_ITEMS;
  /** 불러온 배치(안 나온 것의 자리를 다음 저장에도 남긴다) */
  private saved: RaidLayout = {};
  /** 저장에서 불러왔거나 플레이어가 놓은 것. 자리를 다시 고를 때 먼저 챙긴다. */
  private readonly fixed = new Set<string>();
  /** 플레이어가 돌려 놓은 방위(세계, 라디안). 없으면 집 바깥쪽. */
  private readonly face: Record<string, number | undefined> = {};
  /** 나온 소파마다 막고 있는 칸 */
  private readonly runs = new Map<string, number[]>();
  /** 몬스터마다 젖은 채로 남은 초 */
  /** 스프링클러 감속이 남은 초(몬스터 id별) */
  private chillLeft: Float32Array | null = null;
  /** Raid companion projectiles (ids) of every class. Tracks companion-only effects such as shove. */
  private readonly companionProj = new Set<number>();
  /** 검사 동료가 쏜 횟수(5번째마다 묵직한 일격) */
  private swordShots = 0;
  /** Scorched Ground: burning patches left by mage companion blasts (world coordinates), oldest first. */
  private readonly scorched: { x: number; y: number; radius: number; dps: number; left: number }[] = [];
  /** Burn per raider: damage per second and seconds left. Allocated on the first fire. */
  private burnDps: Float64Array | null = null;
  private burnLeft: Float64Array | null = null;
  /** Wildfire jumps waiting for the next step: where a burning raider died and the dps it carried. */
  private readonly sparks: { x: number; y: number; dps: number }[] = [];
  private readonly burnNear: Monster[] = [];
  /** Judgment marked some raider last step (so the marks get cleared when it stops). */
  private judged = false;
  /** 이번 틱의 장치 공통 강화(HUD 타이머도 읽는다) */
  private device: DeviceStats = NO_DEVICE;
  /** 지난 단계의 몬스터 위치(베개가 앞질러 노리는 데 쓴다) */
  private readonly lastX: Float64Array;
  private readonly lastY: Float64Array;
  /** 동료별 다음 발사까지 남은 초 */
  private readonly wait: Record<ClassId, number>;
  secondsToShot(cls: ClassId): number { return cls === 'priest' && !this.data.balance.raid.grenade ? Infinity : this.wait[cls]; }
  /** 동료 기술의 닿는 거리 */
  private readonly reach = new Map<number, number>();
  private readonly near: Monster[] = [];
  private nextProjId = 1;
  private leaked = 0;
  /** 울타리가 갉힌 양(마리·초) */
  private gnawed = 0;
  private kills = 0;
  private gold = 0;
  /** 습격의 발사에 쓰는 밸런스: 완충 보너스(fullChargeBonus)는 들판에서만 붙는다. */
  private readonly shotBalance: Balance;

  constructor(private readonly data: GameData, raidIndex: number, seed: number, readonly foe: FoeId | null = null,
    layout?: RaidLayout, population?: Population, flood?: Partial<FloodSetup>) {
    this.shotNo = seed;
    this.shotBalance = { ...data.balance, fullChargeBonus: 1 };
    const rng = new Rng(seed);
    const r = data.balance.raid;
    // 화가 나서 온 무리(기사단·용·해골)는 언제나 같은 크기다
    const order = foe ? data.balance.foes[foe] : null;
    const size = order ? { ...order, tier: 0, budget: order.budget ?? order.count, hpFactor: order.hp } : raidSize(raidIndex, data);
    if (flood?.count) size.count = flood.count;
    const stage = r.difficulty[size.tier];
    const gate = order ? order.r : data.zones.gatekeepers[stage.gateIndex];
    const types = order ? [order.type] : data.zones.zones.find((z) => z.from === gate)!.types;
    const share = size.budget / size.count;
    const bearing = flood?.bearing ?? (order ? Math.atan2(order.from[0], order.from[1]) : rng.range(0, 2 * Math.PI));
    const draft = population?.muster(size.count, bearing, !!order, gate);
    this.bearing = draft?.bearing ?? bearing;
    // 인원이 줄어도 한 마리 체력·보상 및 원래 방어선의 허용 누수량은 그대로 둔다.
    const count = draft?.ids.length ?? size.count;
    for (let i = 0; i < size.streams; i++) {
      const k = size.streams === 1 ? 0 : (i / (size.streams - 1)) * 2 - 1;
      const s = this.bearing + k * r.spread;
      this.streams.push(s);
    }
    // 습격 방향의 지역 미로. 무리는 먼 쪽 웅덩이에 모였다가 길로 쏟아진다.
    const fixed = data.raidMaps.find(m => m.id === flood?.map);
    const pick = fixed ? { map: fixed, mirror: !!flood?.mirror } : pickRaidMap(data, this.bearing, foe, seed);
    this.grid = new FloodGrid(pick.map, this.bearing, pick.mirror, data.balance.yardRadius);
    this.mapId = pick.map.id;
    this.terrain = { theme: pick.map.theme, seed, bearing: this.bearing, flood: this.grid };
    for (let i = 0; i < count; i++) {
      const type = draft && population && !order ? population.species(draft.ids[i]) : types[rng.int(0, types.length - 1)];
      const def = data.monsters[type];
      const hp = monsterHp(type, gate, data) * size.hpFactor * share;
      const w = this.grid.spawn(rng);
      this.monsters.push({
        id: i, key: `raid:${i}`, type, d: Math.hypot(w.wx, w.wy), x: 0, worldId: draft?.ids[i], population,
        wx: w.wx, wy: w.wy, hp, maxHp: hp, gold: monsterGold(type, data) * share,
        radius: def.radius, height: def.height, demonic: def.demonic, blocksRoad: def.blocksRoad, alive: true, burned: false,
      });
    }
    if (order?.boss) {
      // 우두머리는 떼의 앞쪽 가운데에서 날아온다
      const { type, hp: times, radius, height } = order.boss, hp = monsterHp(type, gate, data) * times;
      const at = r.startMin + (r.startMax - r.startMin) * 0.25, w = toWorld(at, 0, 0, 0, this.bearing);
      this.monsters.push({
        id: this.monsters.length, key: 'raid:boss', type, d: at, x: 0, wx: w.wx, wy: w.wy, hp, maxHp: hp, gold: monsterGold(type, data),
        radius, height, demonic: false, blocksRoad: false, alive: true, burned: false, boss: true,
      });
    }
    this.leakLimit = Math.max(1, size.count * (order ? r.leakShare : stage.leakShare ?? r.leakShare));
    this.horde = new FloodHorde(this.monsters, this.grid);
    const grunts = this.monsters.filter(m => !m.boss);
    this.unitHp = grunts.reduce((a, m) => a + m.maxHp, 0) / Math.max(1, grunts.length);
    // 기본 자리가 벽에 걸리면 가장 가까운 빈 땅으로 옮긴다.
    this.posts = r.slots.map(([a, d]) => this.openNear(toWorld(d, 0, 0, 0, this.bearing + a)));
    for (const k of ALL_INSTANCES) this.pos[k] = this.posts[DEFAULT_POST[classOf(k) ?? itemOf(k)!]];
    this.lastX = Float64Array.from(this.monsters, m => m.wx);
    this.lastY = Float64Array.from(this.monsters, m => m.wy);
    if (layout) this.applyLayout(layout);
    // 어긋나게 시작해 한꺼번에 쏘지 않는다
    const gap = r.companionInterval / CLASS_ORDER.length;
    this.wait = { sword: gap, archer: gap * 2, mage: gap * 3, priest: gap * 4 };
  }

  /** 영웅이나 물건이 선 자리(세계 좌표). */
  positionOf(key: Placeable): { x: number; y: number } { return this.pos[known(key)]; }

  /** 바라보는 방위(라디안, 0 = 정북, 시계 방향). 돌려 놓지 않았으면 defaultFacing. */
  facingOf(key: Placeable): number {
    const k = known(key), at = this.pos[k];
    return this.face[k] ?? this.defaultFacing(k, at.x, at.y);
  }

  /** (x, y)로 옮겨 놓으면 바라볼 방위: 돌려 둔 방향이 있으면 그대로, 없으면 그 자리의 defaultFacing. */
  facingAt(key: Placeable, x: number, y: number): number {
    const k = known(key);
    return this.face[k] ?? this.defaultFacing(k, x, y);
  }

  /** 돌려 두지 않은 쪽: 영웅은 openFacing, 물건은 집 바깥쪽 */
  private defaultFacing(k: Placeable, x: number, y: number): number {
    return classOf(k) ? this.openFacing(x, y) : Math.atan2(x, y);
  }

  /**
   * 돌려 두지 않은 것이 보는 쪽: 집 바깥쪽. 그쪽이 OPEN_REACH m 안에서 막혔으면 바깥쪽 ±90° 안에서
   * 가장 멀리 트인 쪽(같으면 바깥쪽에 가까운 쪽). 동료는 포탑처럼 보는 쪽으로만 쏘므로 벽을 보고 서 있지 않게.
   */
  private openFacing(x: number, y: number): number {
    const out = Math.atan2(x, y);
    if (this.shotLimit(x, y, out) >= OPEN_REACH) return out;
    let best = out, far = -1;
    for (let i = 0; i <= OPEN_STEPS; i++) {
      // 0, +1, -1, +2, -2 … 순서로 바깥쪽에서 멀어진다
      const k = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      const a = out + k * (Math.PI / 2) / (OPEN_STEPS / 2);
      const reach = Math.min(OPEN_REACH, this.shotLimit(x, y, a));
      if (reach > far + EPS) { far = reach; best = a; }
      if (far >= OPEN_REACH) break;
    }
    return Math.atan2(Math.sin(best), Math.cos(best));
  }

  /** 바라보는 쪽을 돌린다. 방향이 없는 것이면 false. */
  turn(key: Placeable, bearing: number): boolean {
    const k = known(key);
    if (!hasFacing(k) || !Number.isFinite(bearing)) return false;
    const to = Math.atan2(Math.sin(bearing), Math.cos(bearing)), who = this.who();
    if (itemOf(k) === 'sofa' && who.includes(k)) {
      if (!this.sofaFits(k, this.pos[k].x, this.pos[k].y, to, who)) return false;
      this.face[k] = to;
      this.syncFurniture();
    } else this.face[k] = to;
    return true;
  }

  /** 소파가 (x, y)에서 facing을 볼 때 막는 칸: 바라보는 쪽과 직각으로(가로 아니면 세로) 늘어선다. 격자를 벗어나면 null. */
  sofaCells(x: number, y: number, facing: number): number[] | null {
    const g = this.grid, at = g.local(x, y), c = g.index(at.x, at.d);
    if (c < 0) return null;
    const v = g.local(Math.sin(facing), Math.cos(facing));
    const step = Math.abs(v.d) >= Math.abs(v.x) ? 1 : SIDE;
    const S = this.data.balance.raid.items.sofa, n = Math.floor(S.cells + S.cellsLevel * (Math.max(1, this.levels.sofa) - 1));
    const cells: number[] = [];
    // 짝수 칸이면 한쪽이 한 칸 길다. 뒤집힌 맵에서는 가로로 반대쪽이 길어야 맵의 같은 칸을 막는다.
    const lead = step === 1 && g.mirror ? Math.ceil((n - 1) / 2) : Math.floor((n - 1) / 2);
    for (let k = 0; k < n; k++) {
      const i = c + (k - lead) * step;
      if (i < 0 || i >= g.hp.length || (step === 1 && Math.floor(i / SIDE) !== Math.floor(c / SIDE))) return null;
      cells.push(i);
    }
    return cells;
  }

  /** 소파가 (x, y)에서 facing을 볼 때 가로놓이는 모양(그리기용): 가운데(세계 좌표), 늘어선 방위, 길이(m). 격자를 벗어나면 null. */
  sofaSpan(x: number, y: number, facing: number): { x: number; y: number; along: number; length: number } | null {
    const cells = this.sofaCells(x, y, facing), g = this.grid;
    if (!cells) return null;
    const a = cells[0], b = cells[cells.length - 1];
    const mid = g.world((g.x(a) + g.x(b)) / 2, (g.d(a) + g.d(b)) / 2), dir = g.world(g.x(b) - g.x(a), g.d(b) - g.d(a));
    return { x: mid.wx, y: mid.wy, along: cells.length > 1 ? Math.atan2(dir.wx, dir.wy) : facing + Math.PI / 2, length: cells.length * CELL };
  }

  /** 소파를 거기 놓아도 되나: 모든 칸이 집에서 충분히 먼 빈 땅이고, 남이 선 칸을 덮지 않고, 집으로 가는 길을 끊지 않는다. */
  private sofaFits(k: string, x: number, y: number, facing: number, others: readonly string[]): boolean {
    const g = this.grid, r = this.data.balance.raid, cells = this.sofaCells(x, y, facing), own = this.runs.get(k) ?? [];
    if (!cells) return false;
    for (const i of cells) {
      if (!own.includes(i) && (g.hp[i] || g.surface[i])) return false;
      const dist = Math.hypot(g.x(i), g.d(i));
      if (dist < r.items.sofa.minHouse) return false;
      // 소파는 지형을 막으므로 이미 몬스터가 서 있는 칸을 덮지 않는다.
      const w = g.world(g.x(i), g.d(i));
      if (this.horde.density(w.wx, w.wy)) return false;
    }
    for (const o of others) {
      if (o === k) continue;
      const l = g.local(this.pos[o].x, this.pos[o].y);
      if (cells.includes(g.index(l.x, l.d))) return false;
    }
    return !g.sealedBy(cells, own);
  }

  /** 나온 소파들의 칸을 격자에 새로 깐다. */
  private syncFurniture(): void {
    this.runs.clear();
    for (const k of this.who()) {
      if (itemOf(k) !== 'sofa') continue;
      const cells = this.sofaCells(this.pos[k].x, this.pos[k].y, this.facingOf(k));
      if (cells) this.runs.set(k, cells);
    }
    this.grid.setFurniture([...this.runs.values()].flat());
  }

  /** 세계 방위 → 맵 방위(좌우 뒤집기를 되돌린 값) */
  private mapBearing(bearing: number): number {
    const v = this.grid.local(Math.sin(bearing), Math.cos(bearing));
    return Math.atan2((this.grid.mirror ? -1 : 1) * v.x, v.d);
  }
  private worldBearing(map: number): number {
    const w = this.grid.world((this.grid.mirror ? -1 : 1) * Math.sin(map), Math.cos(map));
    return Math.atan2(w.wx, w.wy);
  }

  /** 이번 습격에 나온 것. 따로 알리지 않았으면 영웅 넷과 예전 물건 셋. */
  private who(present?: readonly Placeable[]): readonly string[] {
    return present ? present.map(known) : this.present ?? OLD_PRESENT;
  }

  /** 누가 나왔고 물건이 몇 레벨인지 알린다. 겹치거나 못 서는 자리는 가까운 빈 땅으로 옮긴다. */
  equip(present: readonly Placeable[], items: Record<ItemId, number>): void {
    this.present = present.map(known);
    this.levels = { ...items };
    this.settle();
  }

  /**
   * (x, y)에 놓을 수 있나: 마당 밖 전장의 빈 땅이고, present 중 다른 것과 placeGap 이상 떨어졌다.
   * facing을 주면 그쪽을 보게 돌려 놓는 것으로 따진다(소파는 방향에 따라 막는 칸이 다르다).
   */
  canPlace(key: Placeable, x: number, y: number, present?: readonly Placeable[], facing?: number): boolean {
    const k = known(key);
    const r = this.data.balance.raid, dist = Math.hypot(x, y);
    if (!Number.isFinite(dist) || dist < this.data.balance.yardRadius + 3) return false;
    const at = this.grid.local(x, y), i = this.grid.index(at.x, at.d);
    const sofa = itemOf(k) === 'sofa';
    // 소파는 제 칸 위로 옮겨도 된다(나머지 규칙은 sofaFits)
    if (i < 0 || (!sofa && this.grid.hp[i]) || this.grid.surface[i] === 1) return false;
    const who = this.who(present);
    if (!who.every(o => o === k || Math.hypot(this.pos[o].x - x, this.pos[o].y - y) >= r.placeGap)) return false;
    return !sofa || this.sofaFits(k, x, y, facing ?? this.face[k] ?? Math.atan2(x, y), who);
  }

  /** 영웅이나 물건을 (x, y)에 놓는다(facing을 주면 그쪽을 보게). 놓을 수 없는 곳이면 그대로 두고 false. */
  placeAt(key: Placeable, x: number, y: number, present?: readonly Placeable[], facing?: number): boolean {
    const k = known(key);
    if (facing !== undefined && (!hasFacing(k) || !Number.isFinite(facing))) facing = undefined;
    if (!this.canPlace(k, x, y, present, facing)) return false;
    this.pos[k] = { x, y };
    if (facing !== undefined) this.face[k] = Math.atan2(Math.sin(facing), Math.cos(facing));
    this.fixed.add(k);
    if (itemOf(k) === 'sofa' && this.who().includes(k)) this.syncFurniture();
    return true;
  }

  /** 지금 배치: 맵 좌표 [x, d](좌우 뒤집기를 되돌린 값). 같은 맵의 다음 습격에 다시 쓴다. 안 나온 것은 불러온 자리를 그대로 남긴다. */
  layout(): RaidLayout {
    const out: RaidLayout = {}, flip = this.grid.mirror ? -1 : 1, who = this.who();
    for (const k of ALL_INSTANCES) {
      if (!who.includes(k)) { if (this.saved[k]) out[k] = this.saved[k]; continue; }
      const l = this.grid.local(this.pos[k].x, this.pos[k].y);
      out[k] = [Math.round(flip * l.x * 100) / 100, Math.round(l.d * 100) / 100];
      const f = this.face[k];
      if (f !== undefined) out[k] = [out[k][0], out[k][1], Math.round(this.mapBearing(f) * 1000) / 1000];
    }
    return out;
  }

  /** 저장된 배치를 쓴다. 놓을 수 없는 자리는 기본 자리, 기본 자리가 막혔으면 가장 가까운 놓을 수 있는 곳. */
  applyLayout(layout: RaidLayout, present?: readonly Placeable[]): void {
    const flip = this.grid.mirror ? -1 : 1;
    if (present) this.present = present.map(known);
    this.saved = {};
    // 기본 자리에 놓여 있던 소파의 칸이 저장된 자리를 가리지 않게 먼저 걷는다(settle이 다시 깐다)
    this.runs.clear();
    this.grid.setFurniture([]);
    for (const [key, v] of Object.entries(layout)) {
      const k = normalizeKey(key);
      if (!k || !Array.isArray(v) || v.length < 2 || v.length > 3 || !v.every(Number.isFinite)) continue;
      this.saved[k] = v;
      const w = this.grid.world(flip * v[0], v[1]);
      // 방향을 먼저 읽는다: 소파는 방향에 따라 그 자리에 맞기도 안 맞기도 한다
      if (v.length === 3 && hasFacing(k)) this.face[k] = this.worldBearing(v[2]);
      // 땅만 본다(간격은 settle에서 나온 것끼리 따진다)
      if (this.canPlace(k, w.wx, w.wy, [])) { this.pos[k] = { x: w.wx, y: w.wy }; this.fixed.add(k); }
    }
    this.settle();
  }

  /** 나온 것끼리 겹치지 않게 자리를 고른다: 불러왔거나 직접 놓은 것 먼저, 나머지는 가까운 빈 땅. */
  private settle(): void {
    const who = this.who(), placed: string[] = [];
    // 소파는 자리가 정해지는 대로 칸을 막아, 뒤에 고르는 것들이 피해 서게 한다
    this.runs.clear();
    this.grid.setFurniture([]);
    const seat = (k: string) => {
      placed.push(k);
      if (itemOf(k) !== 'sofa') return;
      // 놓을 자리를 끝내 못 찾은 소파는 칸을 막지 않는다(벽 칸을 가구로 덮어썼다가 지우는 일이 없게)
      const at = this.pos[k], facing = this.facingOf(k);
      const cells = this.sofaFits(k, at.x, at.y, facing, placed) ? this.sofaCells(at.x, at.y, facing) : null;
      if (cells) { this.runs.set(k, cells); this.grid.setFurniture([...this.runs.values()].flat()); }
    };
    for (const k of ALL_INSTANCES) {
      if (!who.includes(k) || !this.fixed.has(k)) continue;
      if (this.canPlace(k, this.pos[k].x, this.pos[k].y, placed)) seat(k);
      else this.fixed.delete(k);
    }
    for (const k of ALL_INSTANCES) {
      const item = itemOf(k);
      if (this.fixed.has(k) && who.includes(k)) continue;
      // 둘째 복사본부터는 첫 복사본의 양옆(집 둘레로 COPY_SPREAD m)에서 자리를 찾는다
      const d = item && copyOf(k) > 0 && !this.fixed.has(k) ? beside(this.pos[item], copyOf(k) === 1 ? 1 : -1) : this.pos[k];
      if (!who.includes(k)) { if (!this.fixed.has(k)) this.pos[k] = { x: d.x, y: d.y }; continue; }
      this.pos[k] = this.canPlace(k, d.x, d.y, placed) ? { x: d.x, y: d.y } : this.freeNear(k, d.x, d.y, placed);
      seat(k);
    }
  }

  /** (x, y)에서 가장 가까운, k를 놓을 수 있는 칸 가운데 */
  private freeNear(k: string, x: number, y: number, present: readonly string[]): { x: number; y: number } {
    const g = this.grid;
    let best = { x, y }, bestD = Infinity;
    for (let i = 0; i < g.hp.length; i++) {
      if (g.hp[i]) continue;
      const w = g.world(g.x(i), g.d(i)), dd = (w.wx - x) ** 2 + (w.wy - y) ** 2;
      if (dd < bestD && this.canPlace(k, w.wx, w.wy, present)) { bestD = dd; best = { x: w.wx, y: w.wy }; }
    }
    return best;
  }

  /** 지정한 한 발 또는 합동기를 예약한다. 배치된 영웅의 평타는 companionShots에서 처리한다. */
  fire(stats: PartyStats, launch: Launch, members: readonly ClassId[]): void {
    const union = findUnion(members, this.data);
    const cls = members[0];
    if (union) this.schedule.push({ cls: 'union', launch, stats: raidBlessing(stats), union });
    else if (members.length === 1 && cls !== 'priest') this.schedule.push({ cls, launch, stats: raidBlessing(stats) });
  }

  step(stats: PartyStats, dt: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.outcome !== 'ongoing') return out;
    const b = this.data.balance;
    const r = b.raid;
    this.dropFinished();
    this.spread(stats.mage.raidWildfire ?? 0);
    const items = stats.items ?? NO_ITEMS;
    if (!this.present) this.equip([...stats.active, ...ownedInstances(items)], items);
    this.device = stats.device ?? NO_DEVICE;
    const chill = this.chill(items.sprinkler, dt);
    const zone = priestZone(stats, this.data);
    this.judge(stats, zone.radius);
    this.relics.tick(dt, this.projectiles, stats, out);

    // 성직자는 싸우는 내내 모든 동료를 축복한다
    stats = raidBlessing(stats);
    for (const s of this.schedule.splice(0)) {
      const shot = this.launch(s.cls, { ...s.launch, pitch: 0, boost: launchBoost(stats.relic, s.launch.chargeRatio, this.shotNo) }, s.stats, out, s.union);
      shot.seed = this.shotNo;
      this.relics.launch(shot, this.shotNo++, stats, () => this.nextProjId++, this.projectiles, out);
    }
    this.relics.knights(stats, dt, this.bearing, b.yardRadius - 2, out);
    this.companionShots(stats, dt, out);
    this.itemShots(items, stats, dt, out);
    this.throwGrenades(stats, dt, out);

    const slow = stats.active.includes('priest') ? this.pos.priest : null;
    if (items.pillow || this.throws(stats)) for (const m of this.monsters) { this.lastX[m.id] = m.wx; this.lastY[m.id] = m.wy; }
    this.horde.step(dt, this.time, (m) => {
      let v = slow && ((this.hushLeft?.[m.id] ?? 0) > 0 || (m.wx-slow.x)**2 + (m.wy-slow.y)**2 < zone.radius**2) ? r.walkSpeed * zone.factor : r.walkSpeed;
      if (chill && this.chillLeft![m.id] > 0) v *= chill;
      return v;
    });
    // 울타리: 실패하게 될 마릿수가 fenceSeconds × fence초 동안 갉아야 무너진다
    const strength = this.leakLimit * r.fenceSeconds * stats.house.fence;
    const held = this.gnawed < strength;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      m.d = Math.sqrt(m.wx*m.wx + m.wy*m.wy);
      m.x = 0;
      if (m.frozen || m.d > b.yardRadius + EPS) continue;
      if (held) {
        const k = b.yardRadius / Math.max(m.d, 0.01);
        m.wx *= k; m.wy *= k; m.d = b.yardRadius;
        this.gnawed += m.boss ? dt * this.leakLimit : dt;
        if (!m.boss) m.hp -= m.maxHp * stats.house.spikes * dt * (m.vulnerable ?? 1);
        if (m.hp <= 0) killMonster(m, 'defense', stats, out);
        continue;
      }
      m.alive = false;
      this.leaked += m.boss ? Infinity : 1;
      out.push({ type: 'raidLeak', monsterId: m.id });
    }
    this.fence = strength > 0 ? Math.max(0, 1 - this.gnawed / strength) : null;
    this.house = Math.max(0, 1 - this.leaked / (this.leakLimit * stats.house.hp));
    if (this.house <= EPS) {
      this.house = 0;
      this.time += dt;
      this.outcome = 'fail';
      for (const e of out) if (e.type === 'kill') { this.kills++; this.gold += e.gold; }
      out.push({ type: 'raidBreach' }, { type: 'finished' });
      return out;
    }

    this.burn(stats, dt, out);
    for (const p of this.projectiles) this.fly(p, stats, dt, out);
    this.relics.streaks(stats, out, this.monsters);
    for (const m of this.monsters) if (m.alive) { m.d = Math.sqrt(m.wx * m.wx + m.wy * m.wy); m.x = 0; }
    this.time += dt;

    const wildfire = (stats.mage.raidWildfire ?? 0) > 0;
    for (const e of out) {
      if (e.type === 'kill') { this.kills++; this.gold += e.gold; this.catchFire(e.monsterId, wildfire); }
    }
    if (!this.monsters.some((m) => m.alive)) {
      this.outcome = 'success';
      out.push({ type: 'finished' });
    }
    return out;
  }

  private throws(stats: PartyStats): boolean { return !!this.data.balance.raid.grenade && stats.active.includes('priest'); }

  /** 성직자의 유탄: 바라보는 쪽과 상관없이 사거리 안에서 가장 빽빽한 무리에 던진다. 높이 떠서 벽도 넘는다. */
  private throwGrenades(stats: PartyStats, dt: number, out: SimEvent[]): void {
    if (!this.throws(stats)) return;
    const g = this.data.balance.raid.grenade!, hush = this.hushLeft ??= new Float32Array(this.monsters.length);
    for (let i = 0; i < hush.length; i++) if (hush[i] > 0) hush[i] -= dt;
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const p = this.grenades[i];
      if ((p.t += dt) < p.T) continue;
      this.grenades.splice(i, 1);
      const damage = grenadePower(stats, this.data);
      for (const m of this.monsters) {
        if (!m.alive || m.queued || Math.hypot(m.wx - p.tx, m.wy - p.ty) > g.radius + m.radius || this.covered(p.tx, p.ty, m)) continue;
        hush[m.id] = g.slowSeconds;
        m.hp -= damage * (m.vulnerable ?? 1);
        if (m.hp <= 0) killMonster(m, 'priest', stats, out);
      }
      out.push({ type: 'grenade', act: 'blast', x: p.tx, y: p.ty, radius: g.radius });
    }
    if ((this.wait.priest -= dt * (stats.haste?.priest ?? 1)) > 0) return;
    const at = this.pos.priest, far = companionRange('priest', stats, this.data);
    let best: Monster | null = null, most = 0, bd = 0;
    for (const m of this.monsters) {
      if (!m.alive || m.queued) continue;
      const d = Math.hypot(m.wx - at.x, m.wy - at.y);
      if (d > far || d < g.minRange) continue;
      const n = this.horde.density(m.wx, m.wy);
      if (best && (n < most || (n === most && d >= bd))) continue;
      best = m; most = n; bd = d;
    }
    if (!best) { this.wait.priest = 0; return; }
    // 떨어질 때 무리가 가 있을 자리를 노린다. 그 자리가 벽 속이면 지금 선 자리로
    const vx = (best.wx - this.lastX[best.id]) / Math.max(dt, 1e-6), vy = (best.wy - this.lastY[best.id]) / Math.max(dt, 1e-6);
    let { tx, ty, T } = leadGrenade(at.x, at.y, best, vx, vy, g.speed);
    const l = this.grid.local(tx, ty), cell = this.grid.index(l.x, l.d);
    if (cell < 0 || this.grid.hp[cell]) { tx = best.wx; ty = best.wy; T = bd / g.speed; }
    this.grenades.push({ tx, ty, t: 0, T });
    out.push({ type: 'grenade', act: 'shot', x: at.x, y: at.y, tx, ty, t: T });
    this.wait.priest += g.interval * stats.house.tower;
  }

  /** 베개 곡사포, 자명종, 선풍기 게틀링. */
  private itemShots(items: Record<ItemId, number>, stats: PartyStats, dt: number, out: SimEvent[]): void {
    const I = this.data.balance.raid.items, d = this.device;
    const P = pillowSpec(I, items.pillow, d);
    for (let n = 0; n < copies(items.pillow); n++) {
      const g = this.gearOf(instanceKey('pillow', n), n), at = this.pos[instanceKey('pillow', n)];
      g.wait -= dt;
      if (g.wait > 0) continue;
      // 곡사포라 바로 앞(minRange 안)은 못 쏜다
      let best: Monster | null = null, bd = P.range;
      for (const m of this.monsters) {
        if (!m.alive || m.queued) continue;
        const dist = Math.hypot(m.wx - at.x, m.wy - at.y);
        if (dist < bd && dist >= P.minRange && !this.covered(at.x, at.y, m)) { bd = dist; best = m; }
      }
      if (!best) { g.wait = 0; continue; }
      // 몬스터가 지난 걸음대로 계속 걸으면 베개가 떨어질 때 설 자리를 노린다
      const vx = (best.wx - this.lastX[best.id]) / Math.max(dt, 1e-6), vy = (best.wy - this.lastY[best.id]) / Math.max(dt, 1e-6);
      let tx = best.wx, ty = best.wy, T = bd / P.speed;
      for (let k = 0; k < 2; k++) {
        tx = best.wx + vx * T;
        ty = best.wy + vy * T;
        T = Math.hypot(tx - at.x, ty - at.y) / P.speed;
      }
      const angle = Math.atan2(tx - at.x, ty - at.y);
      const limit = this.shotLimit(at.x, at.y, angle);
      if (limit < T * P.speed) {
        tx = at.x + Math.sin(angle) * limit;
        ty = at.y + Math.cos(angle) * limit;
        T = limit / P.speed;
      }
      this.pillows.push({ tx, ty, t: 0, T });
      out.push({ type: 'item', item: 'pillow', n, act: 'shot', x: at.x, y: at.y, tx, ty, t: T });
      g.wait += P.interval;
    }
    for (let i = this.pillows.length - 1; i >= 0; i--) {
      const p = this.pillows[i];
      if ((p.t += dt) < p.T) continue;
      this.pillows.splice(i, 1);
      this.blast('pillow', p.tx, p.ty, P.radius, P.share, stats, out);
    }
    const C = clockSpec(I, items.clock, d);
    for (let n = 0; n < copies(items.clock); n++) {
      const g = this.gearOf(instanceKey('clock', n), n), at = this.pos[instanceKey('clock', n)];
      if (g.rest > 0) g.rest -= dt;
      else if (g.ring >= 0) {
        if ((g.ring -= dt) <= 0) {
          g.ring = -1;
          g.rest = C.rest;
          this.blast('clock', at.x, at.y, C.radius, C.share, stats, out, n);
        }
      } else if (this.monsters.some(m => m.alive && Math.hypot(m.wx - at.x, m.wy - at.y) < C.trigger)) {
        g.ring = C.delay;
        out.push({ type: 'item', item: 'clock', n, act: 'ring', x: at.x, y: at.y });
      }
    }
    const F = fanSpec(I, items.fan, d);
    for (let n = 0; n < copies(items.fan); n++) {
      const key = instanceKey('fan', n), g = this.gearOf(key, n), at = this.pos[key];
      g.wait -= dt;
      // 간격이 틱보다 짧으면 한 틱에 여러 발
      while (g.wait <= 0) {
        this.gatling(at, this.facingOf(key), F, stats, out, n);
        g.wait += F.interval;
      }
    }
  }

  /** 게틀링 한 발: 부채꼴 안의 가장 가까운 적을 노리고, 그 방향 직선에서 가까운 순서로 hits마리를 맞힌다. 적이 없으면 정면으로 쏜다. */
  private gatling(at: { x: number; y: number }, facing: number, F: ReturnType<typeof fanSpec>, stats: PartyStats, out: SimEvent[], n: number): void {
    const ux = Math.sin(facing), uy = Math.cos(facing), cos = Math.cos(F.half);
    let best: Monster | null = null, bd = F.range;
    for (const m of this.monsters) {
      if (!m.alive || m.queued) continue;
      const dx = m.wx - at.x, dy = m.wy - at.y, dist = Math.hypot(dx, dy);
      if (dist >= bd || (dist > 1 && (dx * ux + dy * uy) / dist < cos) || this.covered(at.x, at.y, m)) continue;
      bd = dist; best = m;
    }
    if (!best) {
      const end = Math.min(F.range, this.shotLimit(at.x, at.y, facing));
      out.push({ type: 'item', item: 'fan', n, act: 'shot', x: at.x, y: at.y,
        tx: at.x + ux * end, ty: at.y + uy * end, t: 0, miss: true });
      return;
    }
    const dist = Math.max(bd, 1e-6), ax = (best.wx - at.x) / dist, ay = (best.wy - at.y) / dist;
    const line: { m: Monster; along: number }[] = [];
    for (const m of this.monsters) {
      if (!m.alive || m.queued) continue;
      const dx = m.wx - at.x, dy = m.wy - at.y, along = dx * ax + dy * ay;
      if (along <= 0 || along > F.range || Math.abs(dx * ay - dy * ax) > F.width + m.radius || this.covered(at.x, at.y, m)) continue;
      line.push({ m, along });
    }
    line.sort((a, b) => a.along - b.along);
    const hit = line.slice(0, F.hits), damage = this.unitHp * F.share;
    for (const { m } of hit) {
      m.hp -= damage * (m.vulnerable ?? 1);
      if (m.hp <= 0) killMonster(m, 'defense', stats, out);
    }
    const end = hit.length ? hit[hit.length - 1].along : bd;
    out.push({ type: 'item', item: 'fan', n, act: 'shot', x: at.x, y: at.y, tx: at.x + ax * end, ty: at.y + ay * end, t: 0 });
  }

  /** 스프링클러: 둘레 안의 몬스터는 느리게 걷고, 벗어나도 linger초 동안 느리다. 여러 대가 겹쳐도 한 번. 감속 배율(없으면 null)을 돌려준다. */
  private chill(level: number, dt: number): number | null {
    if (level <= 0) return null;
    const S = sprinklerSpec(this.data.balance.raid.items, level, this.device), left = this.chillLeft ??= new Float32Array(this.monsters.length);
    const at = Array.from({ length: copies(level) }, (_, n) => this.pos[instanceKey('sprinkler', n)]);
    for (const m of this.monsters) {
      if (!m.alive) continue;
      if (!m.queued && at.some(p => (m.wx - p.x) ** 2 + (m.wy - p.y) ** 2 <= S.radius * S.radius)) left[m.id] = S.linger;
      else if (left[m.id] > 0) left[m.id] -= dt;
    }
    return S.slow;
  }

  /** 스프링클러 감속 중인가(테스트·연출용). */
  chilled(m: Monster): boolean { return (this.chillLeft?.[m.id] ?? 0) > 0; }

  /** Burning patches on the ground, for the view. */
  get patches(): readonly { x: number; y: number; radius: number; dps: number; left: number }[] { return this.scorched; }

  /** A raider's burn (tests, visuals). left <= 0 means not burning. */
  burnOf(m: Monster): { dps: number; left: number } {
    return { dps: this.burnDps?.[m.id] ?? 0, left: this.burnLeft?.[m.id] ?? 0 };
  }

  /** A mage companion blast leaves a burning patch. At most SCORCH_CAPACITY; the oldest goes first. */
  private scorch(x: number, y: number, radius: number, dps: number, left: number): void {
    if (this.scorched.length >= SCORCH_CAPACITY) this.scorched.shift();
    this.scorched.push({ x, y, radius, dps, left });
  }

  /** Set a raider burning for 2 s. A stronger burn already running is kept. */
  private ignite(m: Monster, dps: number): void {
    const n = this.monsters.length;
    const d = this.burnDps ??= new Float64Array(n), l = this.burnLeft ??= new Float64Array(n);
    d[m.id] = l[m.id] > 0 ? Math.max(d[m.id], dps) : dps;
    l[m.id] = 2;
  }

  /** Judgment: living raiders inside a placed priest's zone take 1 + raidJudgment times damage this step. Nobody else keeps a value. */
  private judge(stats: PartyStats, radius: number): void {
    const j = stats.priest.raidJudgment ?? 0;
    const at = j > 0 && stats.active.includes('priest') ? this.pos.priest : null;
    if (!at && !this.judged) return;
    this.judged = !!at;
    for (const m of this.monsters) {
      if (at && m.alive && !m.queued && (m.wx - at.x) ** 2 + (m.wy - at.y) ** 2 < radius * radius) m.vulnerable = 1 + j;
      else if (m.vulnerable !== undefined) delete m.vulnerable;
    }
  }

  /** Every burn damage goes through here. */
  private burnHit(m: Monster, damage: number, stats: PartyStats, out: SimEvent[]): void {
    m.hp -= damage * (m.vulnerable ?? 1);
    if (m.hp <= 0) killMonster(m, 'mage', stats, out);
  }

  /** Patches set raiders inside them burning and tick down, then every burning raider takes its burn. */
  private burn(stats: PartyStats, dt: number, out: SimEvent[]): void {
    const P = this.scorched;
    for (const q of P) {
      for (const m of this.horde.nearby(q.x, q.y, q.radius, this.burnNear)) {
        if (!m.alive || m.queued) continue;
        const dx = m.wx - q.x, dy = m.wy - q.y, r = Math.hypot(dx, dy);
        // Like the fireball blast, fire does not reach past a wall.
        if (r > q.radius || (r > .01 && this.grid.raycast(q.x, q.y, Math.atan2(dx, dy), r) <= r)) continue;
        this.ignite(m, q.dps);
      }
    }
    let k = 0;
    // Rounding must not keep a patch or a burn one extra step.
    for (const q of P) if ((q.left -= dt) > 1e-6) P[k++] = q;
    P.length = k;
    const dps = this.burnDps, left = this.burnLeft;
    if (!dps || !left) return;
    for (const m of this.monsters) {
      const l = left[m.id];
      if (l <= 0 || !m.alive) continue;
      this.burnHit(m, dps[m.id] * Math.min(dt, l), stats, out);
      // A raider killed by its last tick still counts as burning, so Wildfire can spread it (catchFire clears it).
      left[m.id] = !m.alive ? l : l - dt > 1e-6 ? l - dt : 0;
    }
  }

  /** A raider died: its burn goes out. With Wildfire, a burning raider's fire jumps next step, once. */
  private catchFire(id: number, wildfire: boolean): void {
    const left = this.burnLeft;
    if (!left || left[id] <= 0) return;
    const m = this.monsters[id];
    if (wildfire) this.sparks.push({ x: m.wx, y: m.wy, dps: this.burnDps![id] });
    left[id] = 0;
  }

  /** Wildfire: last step's jumps set raiders within reach burning. */
  private spread(reach: number): void {
    if (!this.sparks.length) return;
    if (reach > 0) for (const s of this.sparks) {
      for (const m of this.horde.nearby(s.x, s.y, reach, this.burnNear)) {
        if (m.alive && !m.queued && (m.wx - s.x) ** 2 + (m.wy - s.y) ** 2 <= reach * reach) this.ignite(m, s.dps);
      }
    }
    this.sparks.length = 0;
  }

  /** A sword companion's hit: shove non-bosses away from its post. */
  private swordHit(m: Monster, p: Projectile, stats: PartyStats): void {
    const shove = stats.sword.raidShove ?? 0;
    if (shove > 0 && m.alive && !m.boss) this.horde.push(m, p.ox, p.oy, shove);
  }

  /** 소파 충돌 연출용. 기존 격자의 밀도만 읽고 무리를 다시 순회하지 않는다. */
  raidersAt(x: number, y: number): number {
    return this.horde.density(x, y);
  }

  /** HUD는 이미 진행 중인 대기 시간만 읽는다. 아직 적이 없으면 준비 상태다. */
  itemTimer(item: 'pillow' | 'clock', n: number) {
    const g = this.gear.get(instanceKey(item, n)), items = this.data.balance.raid.items;
    if (item === 'pillow') { const P = pillowSpec(items, 1, this.device); return { left: g?.wait ?? .5 + n * P.interval / 3, total: P.interval }; }
    const C = clockSpec(items, 1, this.device);
    if (g && g.ring >= 0) return { left: g.ring, total: C.delay, ringing: true };
    return { left: Math.max(0, g?.rest ?? 0), total: C.rest };
  }

  /** 복사본의 상태. 베개 대포는 서로 어긋나게 쏘기 시작한다. */
  private gearOf(key: string, n: number): Gear {
    let g = this.gear.get(key);
    if (!g) this.gear.set(key, g = { wait: 0.5 + n * this.data.balance.raid.items.pillow.interval / 3, ring: -1, rest: 0 });
    return g;
  }

  /** 물건이 터졌다: 둘레의 무리가 한 마리 몫 체력의 share만큼 잃고 밀려난다. */
  private blast(item: ItemId, x: number, y: number, radius: number, share: number, stats: PartyStats, out: SimEvent[], n?: number): void {
    const damage = this.unitHp * share;
    for (const m of this.monsters) {
      if (!m.alive || m.queued || Math.hypot(m.wx - x, m.wy - y) > radius + m.radius || this.covered(x, y, m)) continue;
      m.hp -= damage * (m.vulnerable ?? 1);
      if (m.hp <= 0) killMonster(m, 'defense', stats, out);
    }
    this.horde.shove(x, y, radius + 2, this.data.balance.raid.knock, m => this.covered(x, y, m));
    out.push({ type: 'item', item, n, act: 'blast', x, y, radius });
  }

  /** 우두머리를 잡았나. */
  get bossKilled(): boolean { return this.monsters.some((m) => m.boss && m.hp <= 0); }

  result(): { kills: number; gold: number } {
    const mult = this.outcome === 'success' && !this.foe ? this.data.balance.raid.rewardMult : 1;
    return { kills: this.kills, gold: this.gold * mult };
  }

  private launch(cls: ShotClass, launch: Launch, stats: PartyStats, out: SimEvent[], union?: UnionSpec): Projectile {
    const p = createProjectile(this.nextProjId++, cls, launch, stats, this.shotBalance, 0, union, 'raid');
    this.projectiles.push(p);
    out.push({ type: 'launch', cls, projId: p.id });
    return p;
  }

  private dropFinished(): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].alive) continue;
      this.reach.delete(this.projectiles[i].id);
      this.companionProj.delete(this.projectiles[i].id);
      this.projectiles.splice(i, 1);
    }
  }

  private companionShots(stats: PartyStats, dt: number, out: SimEvent[]): void {
    const r = this.data.balance.raid;
    for (const cls of stats.active) {
      if (cls === 'priest') continue;          // 성직자는 유탄을 던진다(throwGrenades)
      this.wait[cls] -= dt * (stats.haste?.[cls] ?? 1);
      if (this.wait[cls] > 0) continue;
      const at = this.pos[cls];
      this.wait[cls] += r.companionInterval * stats.house.tower;
      const p = this.launch(cls, { ox: at.x, oy: at.y, bearing: this.facingOf(cls), chargeRatio: 0, pitch: 0, boost: stats.relic?.boostAlly ?? 1 }, stats, out);
      p.power *= r.companionPower * r.aim.power;
      p.full = p.power;
      if (cls === 'sword' && ++this.swordShots % 5 === 0) {
        const swing = stats.sword.raidSwing ?? 0;
        if (swing > 0) { p.power *= 1 + swing; p.full *= 1 + swing; p.swing = 1.5; }
      }
      this.reach.set(p.id, companionRange(cls, stats, this.data));
      this.companionProj.add(p.id);
    }
  }

  /** (x, y)에서 가장 가까운 빈 땅 칸의 가운데. 이미 빈 땅이면 그대로. */
  private openNear(w: { wx: number; wy: number }): { x: number; y: number } {
    const g = this.grid, at = g.local(w.wx, w.wy);
    const here = g.index(at.x, at.d);
    if (here >= 0 && !g.hp[here]) return { x: w.wx, y: w.wy };
    let best = -1, bestD = Infinity;
    for (let i = 0; i < g.hp.length; i++) {
      if (g.hp[i]) continue;
      const dd = (g.x(i) - at.x) ** 2 + (g.d(i) - at.d) ** 2;
      if (dd < bestD) { bestD = dd; best = i; }
    }
    const p = g.world(g.x(best), g.d(best));
    return { x: p.wx, y: p.wy };
  }

  shotLimit(x: number, y: number, bearing: number): number {
    return this.grid.raycast(x, y, bearing);
  }

  private covered(x: number, y: number, m: Monster): boolean {
    const dx = m.wx - x, dy = m.wy - y;
    return this.shotLimit(x, y, Math.atan2(dx, dy)) <= Math.hypot(dx, dy);
  }

  /** 배치 시점의 지형에서 동료 궁수가 그릴 경로. 적의 체력이나 전투 중 벽 파괴는 예측하지 않는다. */
  archerPath(ox: number, oy: number, bearing: number, stats: PartyStats): ArcherSegment[] {
    const path: ArcherSegment[] = [];
    let range = companionRange('archer', stats, this.data);
    for (let left = stats.archer.raidBounce ?? 0; ; left--) {
      const length = Math.min(range, this.shotLimit(ox, oy, bearing));
      path.push({ ox, oy, bearing, length });
      const next = this.reflect(ox, oy, bearing, length, range, left);
      if (!next) return path;
      ({ ox, oy, bearing, range } = next);
    }
  }

  /** 벽에서 넘은 격자 축을 뒤집는다. 모서리에서는 양쪽 축을 뒤집고 벽에서 5cm 띄워 이어 간다. */
  private reflect(ox: number, oy: number, bearing: number, length: number, range: number, bounces: number) {
    const remaining = range - length;
    if (bounces <= 0 || length <= EPS || remaining <= 1) return null;
    const g = this.grid, s = Math.sin(bearing), c = Math.cos(bearing);
    const at = g.local(ox + s * length, oy + c * length), dir = g.local(s, c);
    const e = 1e-4;
    const before = g.index(at.x - dir.x * e, at.d - dir.d * e), after = g.index(at.x + dir.x * e, at.d + dir.d * e);
    let flipX = before < 0 || after < 0 || g.x(before) !== g.x(after);
    let flipD = before < 0 || after < 0 || g.d(before) !== g.d(after);
    if (!flipX && !flipD) flipX = flipD = true;
    const nx = flipX ? -dir.x : dir.x, nd = flipD ? -dir.d : dir.d;
    const lx = at.x - (flipX ? Math.sign(dir.x) * .05 : 0), ld = at.d - (flipD ? Math.sign(dir.d) * .05 : 0);
    const o = g.world(lx, ld), v = g.world(nx, nd);
    return { ox: o.wx, oy: o.wy, bearing: Math.atan2(v.wx, v.wy), range: remaining };
  }

  private bounce(p: Projectile, stats: PartyStats, ox: number, oy: number, from: number, out: SimEvent[]): boolean {
    const used = p.bounces ?? 0;
    if (p.power <= 0) return false;
    const next = this.reflect(ox, oy, p.bearing, p.d, this.shotRange(p), (stats.archer.raidBounce ?? 0) - used);
    if (!next) return false;
    let end = -1;
    for (let i = out.length - 1; i >= from; i--) {
      const e = out[i];
      if (e.type === 'projEnd' && e.projId === p.id) { end = i; break; }
    }
    if (end < 0) return false;
    out.splice(end, 1);
    p.h0 = projectileHeight(p, p.d);
    p.ox = next.ox; p.oy = next.oy;
    p.bearing = next.bearing;
    p.d = 0; p.x = 0;
    if (p.lane !== undefined) p.lane = 0;
    p.endD = 0; p.endReason = null;
    p.alive = true;
    this.reach.set(p.id, next.range);
    p.bounces = used + 1;
    return true;
  }

  private shotRange(p: Projectile): number {
    return this.reach.get(p.id) ?? this.data.balance.raid.startMax + PROJECTILE_OVERSHOOT;
  }

  private fly(p: Projectile, party: PartyStats, dt: number, out: SimEvent[]): void {
    if (!p.alive) return;
    const b = this.data.balance;
    // 합동기는 신수가 떼를 뚫고 달리는 것이 보이게 늦춘다
    const stats = p.union ? { ...party, flightSpeed: Math.min(party.flightSpeed, b.raid.unionSpeed) } : party;
    const slack = 1.5 * b.raid.walkSpeed * dt;
    const blast = relicReach(party, p.union ? unionReach(p.union)
      : p.cls === 'mage' ? skillReach('mage', stats) : 0) + 5;
    const half = (p.union ? p.union.halfWidth : skillReach(p.cls as ClassId, stats) * (p.giant ?? 1) * (p.swing ?? 1)) + blast;
    const from = p.d - slack - blast, to = p.d + shotSpeed(p, stats) * dt + blast;
    const s = Math.sin(p.bearing), c = Math.cos(p.bearing);
    // 달빛 검기 등 평행하게 날아가는 유물 탄도 각자 출발선에서 한 번만 잰다.
    const ox = p.ox + (p.lane ?? 0) * c, oy = p.oy - (p.lane ?? 0) * s;
    const grid = this.grid;
    {
      // 깎이는 벽: 날아가는 동안 앞의 벽이 뚫리면 더 나아간다.
      if (p.endReason === 'terrain') { p.endReason = null; p.endD = 0; }
      const limit = this.shotLimit(ox, oy, p.bearing);
      if (Number.isFinite(limit)) { p.endD = limit; p.endReason = 'terrain'; }
    }
    // 궁수가 직접 쏜 화살은 반사한다. 유물의 추가 탄은 제외한다.
    const ricochet = p.cls === 'archer' && !p.extra && (party.archer.raidBounce ?? 0) > 0;
    // Scorched Ground: only a mage placed in the raid leaves burning ground.
    const scorch = p.cls === 'mage' && this.companionProj.has(p.id) ? party.mage.raidScorch ?? 0 : 0;
    const near = this.near;
    near.length = 0;
    const mid = (from+to)/2;
    const candidates = this.horde.nearby(ox+s*mid,oy+c*mid,Math.hypot((to-from)/2,half), this.candidates);
    for (const m of candidates) {
      if (!m.alive || m.queued || (ricochet && p.passed?.has(m.id))) continue;
      const dx = m.wx - p.ox, dy = m.wy - p.oy;
      const d = dx * s + dy * c, x = dx * c - dy * s;
      if (d < from || d > to || Math.abs(x - (p.lane ?? 0)) > half) continue;
      // 넓은 검기와 폭발도 장애물 뒤의 적에게 피해를 주지 않는다.
      if ((p.endReason === 'terrain' && d > p.endD) || this.covered(ox, oy, m)) continue;
      m.d = d;
      m.x = x;
      near.push(m);
    }
    const n = out.length;
    // A Ricochet arrow with bounces left must not trigger end-of-shot relics at a wall it will bounce off.
    const hold = ricochet && (p.bounces ?? 0) < (party.archer.raidBounce ?? 0);
    // 사거리 끝의 한 박자도 남은 거리까지만 진행한다. 밖에 있는 적이나 벽은 맞히지 않는다.
    const flight = Math.min(dt, (this.shotRange(p) - p.d) / shotSpeed(p, stats));
    stepProjectile(p, near, stats, b, flight, slack, out, this.relics, hold);
    for (let i = n; i < out.length; i++) {
      const e = out[i];
      // 튕긴 뒤 같은 화살에 두 번 맞지 않게 맞은 몬스터를 기억한다
      if (e.type === 'hit' && ricochet && e.projId === p.id) (p.passed ??= new Set()).add(e.monsterId);
      if (e.type === 'hit' && p.cls === 'sword' && e.projId === p.id && this.companionProj.has(e.projId)) this.swordHit(this.monsters[e.monsterId], p, stats);
      if (e.type !== 'explode') continue;
      const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
      this.horde.knock(w.wx, w.wy, e.radius, b.raid.knock, m => this.covered(ox, oy, m));
      if (scorch > 0) {
        // A blast on a wall face leaves its fire 0.05 m in front of the wall, so the patch centre is never on the cell edge.
        const f = p.endReason === 'terrain' && e.d >= p.endD - 1e-6 ? toWorld(e.d - .05, e.x, p.ox, p.oy, p.bearing) : w;
        this.scorch(f.wx, f.wy, e.radius, 0.25 * (p.full ?? p.power), scorch);
      }
    }
    // The current shot is spent first. Only later projectiles can use the opening.
    if (!p.alive && p.endReason === 'terrain' && p.d >= p.endD - EPS && !(ricochet && this.bounce(p, party, ox, oy, n, out))) {
      const w = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
      const radius = p.union ? p.union.blastRadius*(1+(p.grown ?? 0)) : p.cls === 'mage' ? stats.mage.radius*(p.giant ?? 1) : p.width ?? stats[p.cls as ClassId].halfWidth;
      grid.carve(w.wx,w.wy,Math.max(4, radius));
    }
    // The held arrow really ended (no bounce): now run its end-of-shot relic work, once.
    if (hold && !p.alive) this.relics.after(p, p.d, p.x, near, stats, out, out.length);
    if (p.alive && p.d >= this.shotRange(p)) {
      p.alive = false;
      out.push({ type: 'projEnd', projId: p.id, d: p.d, x: p.x });
      this.relics.after(p, p.d, p.x, near, stats, out, out.length);
    }
    if (grid) for (const m of near) if (m.alive) { m.d = Math.sqrt(m.wx*m.wx+m.wy*m.wy); m.x = 0; }
  }
}
