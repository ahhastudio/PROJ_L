import { burnDemonic, createProjectile, shotLife, stepProjectile } from './projectiles';
import { WONDER_PREFIX, peacefulAt } from './field';
import { unionReach } from './union-moves';
import { findUnion } from './unions';
import type { ClassId, GameData, Launch, Monster, PartyStats, Projectile, RunResult, ShotClass, SimEvent, UnionSpec, WonderId } from './types';

const EPS = 1e-9;
const LANDMARK_PREFIX = 'landmark:';

/**
 * 한 판: 주인공의 기술 하나를(unionMembers가 둘 이상이면 그들의 합동기를) 발사하고, 모두 끝날 때까지 규칙 간격으로 진행한다.
 * monsters는 발사선 몬스터(d 오름차순, d·x가 채워짐)이고, 판 도중 배열 자체는 바뀌지 않는다.
 */
export class RunSim {
  readonly projectiles: Projectile[] = [];
  time = 0;
  /** 기술을 좌우로 꺾는 기울기(오른쪽 +, 앞으로 1m에 옆으로 몇 m) */
  steer = 0;
  finished = false;
  /** 합동기 판이면 그 조합 */
  readonly union: UnionSpec | null;
  private readonly flying: ShotClass[];
  private launched = 0;
  private nextProjId = 1;
  private maxD = 0;
  private kills = 0;
  private gold = 0;
  private blocked = false;
  /** 성역 사거리 안의 악마속성(배열 순서 유지). 사거리는 판 도중 바뀌지 않는다. */
  private readonly sanctified: Monster[];
  /** 기술이 한 간격에 닿을 수 있는 d 범위 밖 여유: 가장 큰 폭발 반지름 + 가장 큰 몬스터 반지름. */
  private readonly margin: number;
  /** 이 순번보다 앞의 몬스터는 죽었거나 모든 기술 뒤로 margin보다 멀다. */
  private start = 0;
  private readonly view: Monster[] = [];
  /** 깎은 만큼 보석이 나오는 드워프 굴과, 지난 간격의 체력 */
  private readonly mine: Monster | undefined;
  private mineHp = 0;

  constructor(
    private readonly data: GameData,
    private readonly stats: PartyStats,
    readonly monsters: Monster[],
    private readonly launch: Launch,
    unionMembers: readonly ClassId[] = [],
  ) {
    this.union = findUnion(unionMembers, data);
    this.mine = monsters.find((m) => m.key === `${WONDER_PREFIX}dwarf`);
    this.mineHp = this.mine?.hp ?? 0;
    this.flying = [this.union ? 'union' : stats.main];
    this.sanctified = stats.active.includes('priest')
      ? monsters.filter((m) => m.demonic && !m.blocksRoad && m.d <= stats.priest.reach) : [];
    let maxRadius = 0;
    for (const m of monsters) maxRadius = Math.max(maxRadius, m.radius);
    this.margin = Math.max(stats.mage.radius, data.balance.fireArrowRadius, this.union ? unionReach(this.union) : 0) + maxRadius;
  }

  /**
   * 이번 간격에 기술이 건드릴 수 있는 살아 있는 몬스터. 기술은 d0 < m.d <= d0 + 비행 거리인 몬스터에만
   * 닿고, 폭발은 그 몬스터 위치에서 반지름 + 몬스터 반지름까지만 퍼지므로 이 범위 밖은 규칙상 그대로다.
   */
  private window(dt: number): Monster[] {
    const ms = this.monsters;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      lo = Math.min(lo, p.d);
      hi = Math.max(hi, p.d);
    }
    if (this.launched < this.flying.length) lo = Math.min(lo, 0);   // 아직 발사 전인 기술은 집에서 출발
    lo -= this.margin;
    hi += this.stats.flightSpeed * (this.union?.move?.speed ?? 1) * dt + this.margin;
    while (this.start < ms.length && (!ms[this.start].alive || ms[this.start].d < lo)) this.start++;
    this.view.length = 0;
    for (let i = this.start; i < ms.length && ms[i].d <= hi; i++) if (ms[i].alive) this.view.push(ms[i]);
    return this.view;
  }

  step(dt: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.finished) return out;
    const b = this.data.balance;

    if (this.time === 0 && this.stats.active.includes('priest')) {
      out.push({ type: 'sanctuary', reach: this.stats.priest.reach });
    }
    while (this.launched < this.flying.length && this.time + EPS >= this.launched * b.launchGap) {
      const cls = this.flying[this.launched];
      const p = createProjectile(this.nextProjId++, cls, this.launch, this.stats, b, 0, this.union ?? undefined);
      this.projectiles.push(p);
      this.launched++;
      out.push({ type: 'launch', cls, projId: p.id });
    }

    burnDemonic(this.sanctified, this.stats, dt, out);
    const near = this.window(dt);
    for (const p of this.projectiles) {
      p.steer = this.steer;
      stepProjectile(p, near, this.stats, b, dt, 0, out);
      this.maxD = Math.max(this.maxD, Math.min(p.d, b.roadLength));
    }
    this.time += dt;
    if (this.mine && this.mine.hp < this.mineHp) {
      const m = this.mine;
      const gold = m.gold * this.stats.goldMult * b.gemShare * (this.mineHp - m.hp) / m.maxHp;
      this.mineHp = m.hp;
      this.gold += gold;
      out.push({ type: 'gems', monsterId: m.id, gold });
    }

    for (const e of out) {
      if (e.type === 'sealBlocked') this.blocked = true;
      if (e.type === 'kill') { this.kills++; this.gold += e.gold; }
    }
    const spent = this.launched >= this.flying.length && !this.projectiles.some((p) => p.alive);
    if (spent || this.time >= b.maxRunSimSeconds) {
      this.finished = true;
      out.push({ type: 'finished' });
    }
    return out;
  }

  /** 살아 있는 기술 중 가장 큰 d, 없으면 지금까지의 최대 d. */
  leadDistance(): number {
    let lead = -1;
    for (const p of this.projectiles) if (p.alive) lead = Math.max(lead, p.d);
    return lead < 0 ? this.maxD : Math.min(lead, this.data.balance.roadLength);
  }

  /** 날아가는 기술의 남은 힘 1..0(아직 쏘기 전이면 1). */
  life(): number {
    const p = this.projectiles[this.projectiles.length - 1];
    return p ? shotLife(p, this.stats) : 1;
  }

  result(): RunResult {
    const wonders: RunResult['wonders'] = {};
    for (const m of this.monsters) {
      if (m.key.startsWith(WONDER_PREFIX) && m.hp < m.maxHp) wonders[m.key.slice(WONDER_PREFIX.length) as WonderId] = m.alive ? 'hit' : 'fallen';
    }
    const castle = this.monsters.find((m) => m.type === 'humanCastle');
    return {
      distance: this.maxD, bearing: this.launch.bearing, peaceful: peacefulAt(this.launch.bearing, this.data) || undefined, kills: this.kills, gold: this.gold,
      sealBlocked: this.blocked || undefined,
      demonLordKilled: this.monsters.some((m) => m.type === 'demonLord' && !m.alive),
      landmarksKilled: this.monsters
        .filter((m) => !m.alive && m.key.startsWith(LANDMARK_PREFIX))
        .map((m) => m.key.slice(LANDMARK_PREFIX.length)),
      wonders,
      castle: !castle || castle.hp >= castle.maxHp ? undefined : castle.alive ? 'hit' : 'fallen',
    };
  }
}
