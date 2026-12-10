import { toLocal, toWorld } from './field';
import { burnDemonic, createProjectile, stepProjectile } from './projectiles';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import { CLASS_ORDER } from './types';
import { findUnion } from './unions';
import type { ClassId, GameData, Launch, Monster, PartyStats, Projectile, ShotClass, SimEvent, UnionSpec } from './types';

const EPS = 1e-9;
const PROJECTILE_OVERSHOOT = 50;   // 시작 구역 끝을 이만큼 넘으면 기술 소멸(m)

interface Scheduled { at: number; cls: ShotClass; launch: Launch; stats: PartyStats; union?: UnionSpec; }

/** 습격: 몬스터가 집으로 걸어오는 동안 플레이어가 반복해서 쏜다. */
export class RaidSim {
  /** 위치의 기준은 wx·wy. d·x는 step() 중 기술마다 쓰는 임시 값이고, step()이 끝나면 살아 있는 몬스터는 d = 집에서의 거리, x = 0. */
  readonly monsters: Monster[] = [];
  readonly projectiles: Projectile[] = [];
  /** 몰려오는 중심 방위(라디안, 0 = 정북, 시계 방향). */
  readonly bearing: number;
  outcome: 'ongoing' | 'success' | 'fail' = 'ongoing';
  time = 0;
  private readonly schedule: Scheduled[] = [];
  private sanctuaryPending = false;
  private sanctuaryDone = false;
  private nextProjId = 1;
  private kills = 0;
  private gold = 0;

  constructor(private readonly data: GameData, raidIndex: number, seed: number) {
    const rng = new Rng(seed);
    const b = data.balance;
    const r = b.raid;
    const gate = data.zones.gatekeepers[raidIndex];
    const zone = data.zones.zones.find((z) => z.from === gate)!;
    this.bearing = rng.range(0, 2 * Math.PI);
    const count = r.countBase + r.countPerRaid * raidIndex;
    for (let i = 0; i < count; i++) {
      const type = zone.types[rng.int(0, zone.types.length - 1)];
      const def = data.monsters[type];
      const hp = monsterHp(type, gate, data) * r.hpFactors[raidIndex];
      const bearing = this.bearing + rng.range(-r.spread, r.spread);
      const dist = rng.range(r.startMin, r.startMax);
      const w = toWorld(dist, 0, 0, 0, bearing);
      this.monsters.push({
        id: i, key: `raid:${i}`, type, d: dist, x: 0,
        wx: w.wx, wy: w.wy, hp, maxHp: hp, gold: monsterGold(type, gate, data),
        radius: def.radius, height: def.height, demonic: def.demonic, blocksRoad: def.blocksRoad, alive: true, burned: false,
      });
    }
  }

  /** 지금 시각부터 launchGap 간격으로 기술을 발사하도록 예약한다. unionMembers가 둘 이상이면 그들의 합동기 하나만 바로. */
  fire(stats: PartyStats, launch: Launch, unionMembers: readonly ClassId[] = []): void {
    let n = 0;
    const union = findUnion(unionMembers, this.data);
    if (union) this.schedule.push({ at: this.time, cls: 'union', launch, stats, union });
    else for (const cls of CLASS_ORDER) {
      // 성직자는 주인공일 때만 빛의 물결을 쏜다
      if (!stats.active.includes(cls) || (cls === 'priest' && stats.main !== 'priest')) continue;
      this.schedule.push({ at: this.time + n * this.data.balance.launchGap, cls, launch, stats });
      n++;
    }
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

    if (this.sanctuaryPending) {
      this.sanctuaryPending = false;
      out.push({ type: 'sanctuary', reach: stats.priest.reach });
    }
    for (let i = 0; i < this.schedule.length;) {
      const s = this.schedule[i];
      if (s.at > this.time + EPS) { i++; continue; }
      this.schedule.splice(i, 1);
      const p = createProjectile(this.nextProjId++, s.cls, { ...s.launch, pitch: 0 }, s.stats, b, 0, s.union);
      this.projectiles.push(p);
      out.push({ type: 'launch', cls: s.cls, projId: p.id });
    }

    for (const m of this.monsters) {
      if (!m.alive) continue;
      const dist = Math.hypot(m.wx, m.wy);
      const k = Math.max(0, dist - r.walkSpeed * dt) / dist;
      m.wx *= k;
      m.wy *= k;
    }
    if (this.monsters.some((m) => m.alive && Math.hypot(m.wx, m.wy) <= b.yardRadius)) {
      this.resetRange();
      this.time += dt;
      this.outcome = 'fail';
      out.push({ type: 'raidBreach' });
      out.push({ type: 'finished' });
      return out;
    }

    // 결계는 집을 중심으로 한 원: 거리는 집에서 잰다
    for (const m of this.monsters) if (m.alive) m.d = Math.hypot(m.wx, m.wy);
    burnDemonic(this.monsters, stats, dt, out);
    for (const p of this.projectiles) {
      for (const m of this.monsters) {
        if (!m.alive) continue;
        const l = toLocal(m.wx, m.wy, p.ox, p.oy, p.bearing);
        m.d = l.d;
        m.x = l.x;
      }
      stepProjectile(p, this.monsters, stats, b, dt, r.walkSpeed * dt, out);
      if (p.alive && p.d > r.startMax + PROJECTILE_OVERSHOOT) {
        p.alive = false;
        out.push({ type: 'projEnd', projId: p.id, d: p.d, x: p.x });
      }
    }
    this.resetRange();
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

  /** 살아 있는 몬스터의 d를 집에서의 거리로, x를 0으로 되돌린다. */
  private resetRange(): void {
    for (const m of this.monsters) {
      if (!m.alive) continue;
      m.d = Math.hypot(m.wx, m.wy);
      m.x = 0;
    }
  }

  result(): { kills: number; gold: number } {
    const mult = this.outcome === 'success' ? this.data.balance.raid.rewardMult : 1;
    return { kills: this.kills, gold: this.gold * mult };
  }
}
