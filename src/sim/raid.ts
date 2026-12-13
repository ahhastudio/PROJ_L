import { companions } from './companions';
import { toWorld } from './field';
import { Horde } from './horde';
import { raidTerrain, type RaidTerrain } from './raid-terrain';
import { burnDemonic, createProjectile, explodeAt, killMonster, stepProjectile } from './projectiles';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import { CLASS_ORDER } from './types';
import { unionReach } from './union-moves';
import { findUnion } from './unions';
import type { ClassId, FoeId, GameData, Launch, Monster, PartyStats, Projectile, ShotClass, SimEvent, UnionSpec } from './types';

const EPS = 1e-9;
const PROJECTILE_OVERSHOOT = 50;   // 시작 구역 끝을 이만큼 넘으면 기술 소멸(m)

/** 동료를 놓는 다섯 자리: 습격 방위에서 벗어난 각(라디안)과 집에서의 거리(m). 왼쪽에서 오른쪽으로. */
const POSTS: readonly (readonly [number, number])[] = [[-0.75, 30], [-0.3, 42], [0, 24], [0.3, 42], [0.75, 30]];
/** 처음 자리(POSTS 번호) */
const DEFAULT_POST: Record<ClassId, number> = { sword: 2, archer: 1, mage: 3, priest: 0 };

interface Scheduled { cls: ShotClass; launch: Launch; stats: PartyStats; union?: UnionSpec; }

/** index번째(0부터) 습격의 마릿수, 몇 마리 몫인지, 체력 배율, 갈래 수. 네 번 뒤로는 끝없이 세진다. */
export function raidSize(index: number, data: GameData): { tier: number; count: number; budget: number; hpFactor: number; streams: number } {
  const r = data.balance.raid;
  const tier = Math.min(index, r.counts.length - 1);
  const extra = index - tier;
  return {
    tier, budget: r.budget[tier], streams: r.streams[tier],
    count: Math.min(r.countCap, Math.round(r.counts[tier] * r.endlessCount ** extra)),
    hpFactor: r.hpFactors[tier] * r.endlessHp ** extra,
  };
}

/** 습격: 몬스터 떼가 집으로 흘러오는 동안 플레이어가 반복해서 쏘고, 동료는 자기 자리에서 스스로 쏜다. */
export class RaidSim {
  /** 위치의 기준은 wx·wy. step()이 끝나면 살아 있는 몬스터는 d = 집에서의 거리, x = 0. id는 배열 번호. */
  readonly monsters: Monster[] = [];
  /** 나는 기술. 끝난 것은 다음 step에서 빠진다. */
  readonly projectiles: Projectile[] = [];
  /** 몰려오는 중심 방위(라디안, 0 = 정북, 시계 방향). */
  readonly bearing: number;
  /** 습격 규모에 따른 대표 방위(모의 플레이 조준용) */
  readonly streams: number[] = [];
  readonly terrain: RaidTerrain;
  get rocks() { return this.terrain.obstacles; }
  /** 동료를 놓을 수 있는 자리(세계 좌표) */
  readonly posts: readonly { x: number; y: number }[];
  outcome: 'ongoing' | 'success' | 'fail' = 'ongoing';
  time = 0;
  /** 집의 상태: 1 멀쩡 .. 0 엉망(실패) */
  house = 1;
  /** 울타리의 상태: 1 멀쩡 .. 0 무너짐. 울타리를 세우지 않았으면 null */
  fence: number | null = null;
  private readonly horde: Horde;
  private readonly leakLimit: number;
  private readonly schedule: Scheduled[] = [];
  private readonly post: Record<ClassId, number> = { ...DEFAULT_POST };
  /** 동료별 다음 발사까지 남은 초 */
  private readonly wait: Record<ClassId, number>;
  /** 동료 기술의 닿는 거리 */
  private readonly reach = new Map<number, number>();
  private readonly near: Monster[] = [];
  private sanctuaryPending = false;
  private sanctuaryDone = false;
  private nextProjId = 1;
  private leaked = 0;
  /** 울타리가 갉힌 양(마리·초) */
  private gnawed = 0;
  private kills = 0;
  private gold = 0;

  constructor(private readonly data: GameData, raidIndex: number, seed: number, readonly foe: FoeId | null = null) {
    const rng = new Rng(seed);
    const r = data.balance.raid;
    // 화가 나서 온 무리(기사단·용·해골)는 언제나 같은 크기다
    const order = foe ? data.balance.foes[foe] : null;
    const size = order ? { ...order, tier: 0, budget: order.count, hpFactor: order.hp } : raidSize(raidIndex, data);
    const gate = order ? order.r : data.zones.gatekeepers[size.tier];
    const types = order ? [order.type] : data.zones.zones.find((z) => z.from === gate)!.types;
    const share = size.budget / size.count;
    this.bearing = order ? Math.atan2(order.from[0], order.from[1]) : rng.range(0, 2 * Math.PI);
    for (let i = 0; i < size.streams; i++) {
      const k = size.streams === 1 ? 0 : (i / (size.streams - 1)) * 2 - 1;
      const s = this.bearing + k * r.spread;
      this.streams.push(s);
    }
    this.terrain = raidTerrain(data, this.bearing, this.streams, seed);
    // 하나의 넓은 전선. 앞쪽에 더 많이 모이되 선두가 직선으로 잘리지 않게 굴곡을 준다.
    const phase = new Rng(seed ^ 0x11bca4).range(0, Math.PI * 2);
    for (let i = 0; i < size.count; i++) {
      const type = types[rng.int(0, types.length - 1)];
      const def = data.monsters[type];
      const hp = monsterHp(type, gate, data) * size.hpFactor * share;
      const offset = rng.range(-r.frontHalf, r.frontHalf);
      const bearing = this.bearing + offset;
      const edge = .07 + .04 * Math.sin(13 * offset + phase) + .03 * Math.cos(29 * offset - phase);
      const depth = rng.next();
      const dist = r.startMin + (r.startMax - r.startMin) * (edge + (1 - edge) * depth ** 2);
      const w = toWorld(dist, 0, 0, 0, bearing);
      this.monsters.push({
        id: i, key: `raid:${i}`, type, d: dist, x: 0,
        wx: w.wx, wy: w.wy, hp, maxHp: hp, gold: monsterGold(type, gate, data) * share,
        radius: def.radius, height: def.height, demonic: def.demonic, blocksRoad: def.blocksRoad, alive: true, burned: false,
      });
    }
    if (order?.boss) {
      // 우두머리는 떼의 앞쪽 가운데에서 날아온다
      const { type, hp: times, radius, height } = order.boss, hp = monsterHp(type, gate, data) * times;
      const at = r.startMin + (r.startMax - r.startMin) * 0.25, w = toWorld(at, 0, 0, 0, this.bearing);
      this.monsters.push({
        id: this.monsters.length, key: 'raid:boss', type, d: at, x: 0, wx: w.wx, wy: w.wy, hp, maxHp: hp, gold: monsterGold(type, gate, data),
        radius, height, demonic: false, blocksRoad: false, alive: true, burned: false, boss: true,
      });
    }
    this.leakLimit = Math.max(1, size.count * r.leakShare);
    this.horde = new Horde(this.monsters, this.terrain);
    this.posts = POSTS.map(([a, d]) => {
      const w = toWorld(d, 0, 0, 0, this.bearing + a);
      return { x: w.wx, y: w.wy };
    });
    // 어긋나게 시작해 한꺼번에 쏘지 않는다
    const gap = r.companionInterval / CLASS_ORDER.length;
    this.wait = { sword: gap, archer: gap * 2, mage: gap * 3, priest: gap * 4 };
  }

  /** 그 직업이 동료일 때 서는 자리(posts의 번호). */
  postOf(cls: ClassId): number { return this.post[cls]; }

  /** 동료를 그 자리에 놓는다. 누가 있던 자리면 서로 바꾼다. */
  place(cls: ClassId, index: number): void {
    if (!(index >= 0 && index < this.posts.length)) return;
    const other = CLASS_ORDER.find((c) => c !== cls && this.post[c] === index);
    if (other) this.post[other] = this.post[cls];
    this.post[cls] = index;
  }

  /** 주인공이 한 번 쏜다. unionMembers가 둘 이상이면 그들의 합동기. */
  fire(stats: PartyStats, launch: Launch, unionMembers: readonly ClassId[] = []): void {
    const union = findUnion(unionMembers, this.data);
    this.schedule.push(union ? { cls: 'union', launch, stats, union } : { cls: stats.main, launch, stats });
    if (!this.sanctuaryDone && stats.active.includes('priest')) {
      this.sanctuaryDone = true;
      this.sanctuaryPending = true;
    }
  }

  step(stats: PartyStats, dt: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.outcome !== 'ongoing') return out;
    const b = this.data.balance;
    const r = b.raid;
    this.dropFinished();

    if (this.sanctuaryPending) {
      this.sanctuaryPending = false;
      out.push({ type: 'sanctuary', reach: stats.priest.reach });
    }
    for (const s of this.schedule.splice(0)) this.launch(s.cls, { ...s.launch, pitch: 0 }, s.stats, out, s.union);
    this.companionShots(stats, dt, out);

    const slow = companions(stats).includes('priest') ? this.posts[this.post.priest] : null;
    this.horde.step(dt, this.time, (m) => slow && Math.hypot(m.wx - slow.x, m.wy - slow.y) < r.slowRadius ? r.walkSpeed * r.slowFactor : r.walkSpeed);
    // 울타리: 실패하게 될 마릿수가 fenceSeconds × fence초 동안 갉아야 무너진다
    const strength = this.leakLimit * r.fenceSeconds * stats.house.fence;
    const held = this.gnawed < strength;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      m.d = Math.hypot(m.wx, m.wy);
      m.x = 0;
      if (m.d > b.yardRadius + EPS) continue;
      if (held) {
        const k = b.yardRadius / Math.max(m.d, 0.01);
        m.wx *= k; m.wy *= k; m.d = b.yardRadius;
        this.gnawed += m.boss ? dt * this.leakLimit : dt;
        if (!m.boss) m.hp -= m.maxHp * stats.house.spikes * dt;
        if (m.hp <= 0) killMonster(m, stats.main, stats, out);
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
      out.push({ type: 'raidBreach' }, { type: 'finished' });
      return out;
    }

    // 성역은 집을 중심으로 한 원: 거리는 집에서 잰다
    burnDemonic(this.monsters, stats, dt, out);
    for (const p of this.projectiles) this.fly(p, stats, dt, out);
    for (const m of this.monsters) if (m.alive) { m.d = Math.hypot(m.wx, m.wy); m.x = 0; }
    this.time += dt;

    for (const e of out) {
      if (e.type === 'kill') { this.kills++; this.gold += e.gold; }
    }
    if (!this.monsters.some((m) => m.alive)) {
      this.outcome = 'success';
      out.push({ type: 'finished' });
    }
    return out;
  }

  /** 우두머리를 잡았나. */
  get bossKilled(): boolean { return this.monsters.some((m) => m.boss && m.hp <= 0); }

  result(): { kills: number; gold: number } {
    const mult = this.outcome === 'success' && !this.foe ? this.data.balance.raid.rewardMult : 1;
    return { kills: this.kills, gold: this.gold * mult };
  }

  private launch(cls: ShotClass, launch: Launch, stats: PartyStats, out: SimEvent[], union?: UnionSpec): Projectile {
    const p = createProjectile(this.nextProjId++, cls, launch, stats, this.data.balance, 0, union);
    this.projectiles.push(p);
    out.push({ type: 'launch', cls, projId: p.id });
    return p;
  }

  private dropFinished(): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].alive) continue;
      this.reach.delete(this.projectiles[i].id);
      this.projectiles.splice(i, 1);
    }
  }

  private companionShots(stats: PartyStats, dt: number, out: SimEvent[]): void {
    const r = this.data.balance.raid;
    for (const cls of companions(stats)) {
      this.wait[cls] -= dt;
      if (this.wait[cls] > 0) continue;
      const at = this.posts[this.post[cls]];
      const m = this.target(cls, at);
      if (!m) { this.wait[cls] = 0; continue; }
      this.wait[cls] += r.companionInterval * stats.house.tower;
      const p = this.launch(cls, { ox: at.x, oy: at.y, bearing: Math.atan2(m.wx - at.x, m.wy - at.y), chargeRatio: 0, pitch: 0 }, stats, out);
      p.power *= r.companionPower;
      this.reach.set(p.id, r.companionRange[cls]);
    }
  }

  /** 동료의 과녁: 검사·성직자는 가까운 놈, 궁수는 집에 가장 가까운 놈, 마법사는 가장 빽빽한 곳. */
  private target(cls: ClassId, at: { x: number; y: number }): Monster | null {
    const range = this.data.balance.raid.companionRange[cls];
    let best: Monster | null = null;
    let score = -Infinity;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const d = Math.hypot(m.wx - at.x, m.wy - at.y);
      if (d > range) continue;
      const s = cls === 'archer' ? -m.d : cls === 'mage' ? this.horde.density(m.wx, m.wy) * 1000 - d : -d;
      if (s <= score) continue;
      // 장애물에 가린 놈은 노려도 막힌다
      if (this.wallAt({ ox: at.x, oy: at.y, bearing: Math.atan2(m.wx - at.x, m.wy - at.y) }) < d) continue;
      score = s; best = m;
    }
    return best;
  }

  /** 그 자리에서 bearing 쪽으로 쏠 때 처음 장애물에 닿는 거리(안 닿으면 Infinity). */
  private wallAt(p: { ox: number; oy: number; bearing: number }): number {
    const s = Math.sin(p.bearing), c = Math.cos(p.bearing);
    let best = Infinity;
    for (const k of this.rocks) {
      const dx = k.x - p.ox, dy = k.y - p.oy;
      const d = dx * s + dy * c, x = dx * c - dy * s;
      if (Math.abs(x) >= k.r || d <= 0) continue;
      best = Math.min(best, Math.max(0, d - Math.sqrt(k.r * k.r - x * x)));
    }
    return best;
  }

  /** 기술 하나를 나아가게 한다. 닿을 수 있는 몬스터만 기술 좌표로 옮겨 본다. */
  private fly(p: Projectile, party: PartyStats, dt: number, out: SimEvent[]): void {
    if (!p.alive) return;
    const b = this.data.balance;
    // 합동기는 신수가 떼를 뚫고 달리는 것이 보이게 늦춘다
    const stats = p.union ? { ...party, flightSpeed: Math.min(party.flightSpeed, b.raid.unionSpeed) } : party;
    const slack = b.raid.walkSpeed * dt;
    const blast = Math.max(b.fireArrowRadius, stats.mage.radius, p.union ? unionReach(p.union) : 0) + 5;
    const half = (p.union ? p.union.halfWidth : stats[p.cls as ClassId].halfWidth) + blast;
    const from = p.d - slack - blast, to = p.d + stats.flightSpeed * (p.union?.move?.speed ?? 1) * dt + blast;
    const s = Math.sin(p.bearing), c = Math.cos(p.bearing);
    const near = this.near;
    near.length = 0;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const dx = m.wx - p.ox, dy = m.wy - p.oy;
      const d = dx * s + dy * c, x = dx * c - dy * s;
      if (d < from || d > to || Math.abs(x) > half) continue;
      m.d = d;
      m.x = x;
      near.push(m);
    }
    const n = out.length;
    const wall = p.union ? Infinity : this.wallAt(p);
    // 장애물에 닿을 때까지만 나아간다(한 단계에 바위를 지나쳐 뒤의 몬스터를 맞히지 않게)
    const reachable = Math.max(0, wall - p.d) / stats.flightSpeed;
    stepProjectile(p, near, stats, b, Math.min(dt, reachable), slack, out);
    if (p.alive && p.d >= wall - 1e-6) {
      if (p.cls === 'mage') explodeAt(p.d, 0, stats.mage.radius, p.power, 'mage', p.id, near, stats, out);
      p.alive = false;
      out.push({ type: 'projEnd', projId: p.id, d: p.d, x: p.x });
    }
    for (let i = n; i < out.length; i++) {
      const e = out[i];
      if (e.type !== 'explode') continue;
      const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
      this.horde.knock(w.wx, w.wy, e.radius, b.raid.knock);
    }
    if (p.alive && p.d > (this.reach.get(p.id) ?? b.raid.startMax + PROJECTILE_OVERSHOOT)) {
      p.alive = false;
      out.push({ type: 'projEnd', projId: p.id, d: p.d, x: p.x });
    }
  }
}
