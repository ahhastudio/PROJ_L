import { skillReach } from './techniques';
import { relicFrom } from './relics';
import { RelicCombat, relicReach } from './relic-combat';
import { createProjectile, killMonster, shotLife, stepProjectile } from './projectiles';
import { WONDER_PREFIX, peacefulAt, isSpecial } from './field';
import { sizedUnion, unionReach } from './union-moves';
import { findUnion } from './unions';
import { ArcherRun, VOLLEY_MAX_OFFSET, homedSpread, multishot, ricochetReach, spawnVolley } from './archer';
import type { ClassId, GameData, Launch, Monster, PartyStats, Projectile, RunResult, ShotClass, SimEvent, UnionSpec, WonderId } from './types';

// 첫 구간을 읽은 뒤에도 더 큰 종류가 이어서 들어올 수 있다.
function fieldBody(data: GameData): number {
  let radius = 0;
  for (const zone of data.zones.zones) {
    for (const type of zone.types) radius = Math.max(radius, data.monsters[type].radius);
  }
  return radius;
}

/** 조향 한계까지 꺾어도 합동기와 그 폭발이 닿는 몬스터를 불러온다. 조향·축복·분열을 포함한 단독기의 최대 폭도 반영한다. */
export function shotCorridorHalf(data: GameData, stats: PartyStats, members: readonly ClassId[]): number {
  const b = data.balance;
  if (members.length < 2) {
    const reach = skillReach(stats.main, stats);
    const moons = stats.main === 'sword' && stats.relic?.moons ? 1.85 * stats.sword.halfWidth : 0;
    // Multishot 바깥 화살은 VOLLEY_MAX_OFFSET까지 벌어지고, 튕긴 화살은 그 옆으로 ricochetReach만큼 더 간다(반폭은 reach에 이미 있다)
    const fan = stats.main === 'archer' ? (multishot(stats) ? VOLLEY_MAX_OFFSET : 0) + ricochetReach(stats.archer.ricochet) : 0;
    return Math.max(b.corridorHalf, b.steer.limit + fan + relicReach(stats, moons + reach) + fieldBody(data));
  }
  const spec = findUnion(members, data);
  if (!spec) return b.corridorHalf;
  const reach = relicReach(stats, unionReach(sizedUnion(spec, stats.union.size)));
  return Math.max(b.corridorHalf, b.steer.limit + reach + fieldBody(data));
}

const EPS = 1e-9;
const LANDMARK_PREFIX = 'landmark:';

// 발사 시점의 조작만 본다. 카메라를 마당에 돌려도 직접 쏜 풀차지의 자격은 유지된다.
/** 포털·성·유물 지점: 보조 화살·튕긴 화살은 맞히지 않는다. */
export function protectedTarget(m: Monster, data: GameData): boolean {
  if (m.type === 'portal') return true;
  if (m.type === 'humanCastle') return data.relics.some(r => r.source.kind === 'castle');
  if (m.key.startsWith(LANDMARK_PREFIX)) return !!relicFrom('landmark', m.key.slice(LANDMARK_PREFIX.length), data);
  if (m.key.startsWith(WONDER_PREFIX)) return !!relicFrom('wonder', m.key.slice(WONDER_PREFIX.length), data);
  return false;
}

/**
 * 한 판: 주인공의 기술 하나를(unionMembers가 둘 이상이면 그들의 합동기를) 발사하고, 모두 끝날 때까지 규칙 간격으로 진행한다.
 * monsters는 이벤트 id로 조회한다. 긴 들판은 비행한 만큼 이어 붙이고 거리순 목록을 따로 유지한다.
 */
export class RunSim {
  readonly relics = new RelicCombat();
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
  /** 상자·보스·결계·볼거리·마왕·광산처럼 일반 몬스터가 아닌 대상에서 번 골드. */
  private specialGold = 0;
  private blocked = false;
  /** 기술이 한 간격에 닿을 수 있는 d 범위 밖 여유: 가장 큰 폭발 반지름 + 가장 큰 몬스터 반지름. */
  private readonly margin: number;
  /** 이 순번보다 앞의 몬스터는 죽었거나 모든 기술 뒤로 margin보다 멀다. */
  private start = 0;
  private ordered: Monster[];
  /** ordered에 보호 대상(포털·성·유물 지점)이 들어 있다: 보조 화살은 그것들을 건너뛴다. */
  private readonly claims: boolean;
  /** Multishot 판이면 몬스터별로 맞은 궁수 화살 수(Focus Fire) */
  private readonly archerHits?: Map<number, number>;
  /** 단독 궁수 판이면 잔상·박힌 화살·연속 치명타 등 보너스 효과 상태 */
  private readonly archer?: ArcherRun;
  private loaded = 0;
  private more?: (from: number, until: number) => Monster[];
  onMore?: (ms: Monster[]) => void;
  private readonly view: Monster[] = [];
  /** 깎은 만큼 보석이 나오는 드워프 굴과, 지난 간격의 체력 */
  private readonly mine: Monster | undefined;
  private mineHp = 0;

  private readonly stats: PartyStats;

  constructor(
    private readonly data: GameData,
    stats: PartyStats,
    readonly monsters: Monster[],
    private readonly launch: Launch,
    unionMembers: readonly ClassId[] = [],
  ) {
    // 동료 궁수는 주인공의 궁수 유형·보너스 없이 평범한 관통 화살을 쏜다(New String 5의 빠른 화살도 주인공 것)
    if (launch.companion && stats.main === 'archer') stats = { ...stats, archer: { ...stats.archer, mode: 'pierce', merged: false, speed: 1 } };
    this.stats = stats;
    this.union = findUnion(unionMembers, data);
    // 원본은 화면·이벤트 ID용으로 보존한다. 폭발·연쇄·잔상도 같은 충돌 대상만 본다.
    const canClaim = !launch.auto && (launch.chargeRatio >= 1 || !!this.union);
    this.claims = canClaim;
    this.ordered = canClaim ? monsters : monsters.filter(m => !protectedTarget(m, data));
    this.mine = monsters.find((m) => m.key === `${WONDER_PREFIX}dwarf`);
    this.mineHp = this.mine?.hp ?? 0;
    this.flying = [this.union ? 'union' : stats.main];
    if (this.volleys()) this.archerHits = new Map();
    if (!this.union && !launch.companion && stats.main === 'archer') this.archer = new ArcherRun(() => this.nextProjId++);
    let maxRadius = fieldBody(data);
    for (const m of monsters) maxRadius = Math.max(maxRadius, m.radius);
    // 튕긴 화살은 ricochetReach 안의 몬스터를 찾는다
    const radius = this.union ? unionReach(sizedUnion(this.union, stats.union.size))
      : stats.main === 'mage' ? skillReach('mage', stats) : this.archer ? ricochetReach(stats.archer.ricochet) : 0;
    this.margin = relicReach(stats, radius) + maxRadius;
  }

  /**
   * 이번 간격에 기술이 건드릴 수 있는 살아 있는 몬스터. 기술은 d0 < m.d <= d0 + 비행 거리인 몬스터에만
   * 닿고, 폭발은 그 몬스터 위치에서 반지름 + 몬스터 반지름까지만 퍼지므로 이 범위 밖은 규칙상 그대로다.
   */
  private window(dt: number): Monster[] {
    const ms = this.ordered;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      lo = Math.min(lo, p.d);
      hi = Math.max(hi, p.d);
    }
    if (this.launched < this.flying.length || this.relics.waitingEcho) lo = Math.min(lo, 0);   // 아직 발사 전인 기술은 집에서 출발
    lo -= this.margin;
    hi += this.stats.flightSpeed * (this.union?.move?.speed ?? (this.archer ? this.stats.archer.speed ?? 1 : 1)) * dt + this.margin;
    if (this.more && hi > this.loaded && this.loaded < this.data.balance.roadLength + this.data.balance.yardRadius) {
      const end = Math.max(hi, this.loaded + 180);
      const next = this.more(this.loaded, end);
      this.loaded = end;
      // 먼 결계와 랜드마크는 처음부터 등록돼 있다. 아직 지나지 않은 부분에만 새 무리를 끼운다.
      let at = this.start;
      for (const m of next) {
        m.id = this.monsters.length;
        this.monsters.push(m);
        while (at < ms.length && ms[at].d <= m.d) at++;
        ms.splice(at++, 0, m);
      }
      this.onMore?.(next);
    }
    while (this.start < ms.length && (!ms[this.start].alive || ms[this.start].d < lo)) this.start++;
    this.view.length = 0;
    for (let i = this.start; i < ms.length && ms[i].d <= hi; i++) {
      const m = ms[i];
      // 다른 창의 공격이 먼저 처치했거나 마당으로 자리를 옮긴 개체는 이전 위치에서 맞지 않는다.
      if (m.population && m.worldId !== undefined && !m.visitor && !m.population.inField(m.worldId)) m.alive = false;
      if (m.alive) this.view.push(m);
    }
    return this.view;
  }

  /** 이 판의 단독 궁수 화살이 Multishot으로 나가는가(합동기·다른 직업은 아니다). */
  private volleys(): boolean {
    return !this.union && this.flying[0] === 'archer' && multishot(this.stats);
  }

  stream(loaded: number, more: (from: number, until: number) => Monster[]): void {
    this.loaded = loaded;
    if (this.ordered === this.monsters) this.ordered = this.monsters.slice();
    this.more = more;
  }

  step(dt: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.finished) return out;
    const b = this.data.balance;

    this.relics.tick(dt, this.projectiles, this.stats, out);
    // 잔상·박힌 화살: 시계를 이번 간격 끝으로 돌리고 때가 된 피해를 넣는다(이번 간격에 맞힌 것은 그 끝에서부터 잰다)
    this.archer?.tick(dt, this.byId, this.hurt(out));
    while (this.launched < this.flying.length && this.time + EPS >= this.launched * b.launchGap) {
      const cls = this.flying[this.launched];
      const p = createProjectile(this.nextProjId++, cls, this.launch, this.stats, b, 0, this.union ?? undefined);
      this.projectiles.push(p);
      // 보조 화살은 유물 launch 전에 만든다: 거인화·메아리 등은 가운데 화살에만
      if (cls === 'archer' && this.volleys()) this.projectiles.push(...spawnVolley(p, this.stats, () => this.nextProjId++, this.launch.chargeRatio));
      this.launched++;
      out.push({ type: 'launch', cls, projId: p.id });
      this.relics.launch(p, this.launch.shotNo ?? 0, this.stats, () => this.nextProjId++, this.projectiles, out);
    }

    const near = this.window(dt);
    let open: Monster[] | undefined;
    // 튕긴 화살은 보조 화살과 같은 목록(보호 대상 빼고)으로 날므로 표적도 거기서 고른다
    if (this.archer) this.archer.targets = () => (open ??= this.claims ? near.filter(m => !protectedTarget(m, this.data)) : near);
    const bounced: Projectile[] = [];
    for (const p of this.projectiles) {
      let bounce: Projectile | null;
      if (p.extra === 'volley' || p.extra === 'ricochet') {
        if (!p.alive) continue;
        // 튕긴 화살은 표적 쪽으로 곧게 난다(조향을 따르지 않는다)
        if (p.extra === 'volley') p.steer = this.steer;
        open ??= this.claims ? near.filter(m => !protectedTarget(m, this.data)) : near;
        if (p.extra === 'volley' && this.stats.archer.homing) p.spread = homedSpread(p, open, this.stats);
        bounce = stepProjectile(p, open, this.stats, b, dt, 0, out, this.relics, this.archerHits, this.archer);
        // 카메라·거리 기록은 가운데 화살만 따라간다
      } else {
        p.steer = this.steer;
        bounce = stepProjectile(p, near, this.stats, b, dt, 0, out, this.relics, this.archerHits, this.archer);
        this.maxD = Math.max(this.maxD, Math.min(p.d, b.roadLength));
      }
      if (bounce) {
        bounced.push(bounce);
        const toD = bounce.until ?? bounce.d;
        out.push({ type: 'ricochet', projId: bounce.id, fromD: p.d, fromX: p.x, toD, toX: p.x + (bounce.spread ?? 0) * (toD - p.d) });
      }
    }
    this.projectiles.push(...bounced);
    if (this.archer && this.launched >= this.flying.length && !this.projectiles.some((p) => p.alive)) this.archer.settle(this.byId, this.hurt(out));
    this.time += dt;
    if (this.mine && this.mine.hp < this.mineHp) {
      const m = this.mine;
      const gold = m.gold * this.stats.goldMult * b.gemShare * (this.mineHp - m.hp) / m.maxHp;
      this.mineHp = m.hp;
      this.gold += gold;
      this.specialGold += gold;
      out.push({ type: 'gems', monsterId: m.id, gold });
    }

    this.relics.streaks(this.stats, out, this.monsters);
    for (const e of out) {
      if (e.type === 'sealBlocked') this.blocked = true;
      if (e.type === 'kill') {
        this.kills++;
        this.gold += e.gold;
        if (isSpecial(this.monsters[e.monsterId])) this.specialGold += e.gold;
      }
    }
    const spent = !this.relics.pending && !this.archer?.pending && this.launched >= this.flying.length && !this.projectiles.some((p) => p.alive);
    if (spent || this.time >= b.maxRunSimSeconds) {
      this.finished = true;
      out.push({ type: 'finished' });
    }
    return out;
  }

  private readonly byId = (id: number): Monster | undefined => this.monsters[id];

  /** 잔상·박힌 화살 피해(hit 이벤트는 잔상만) */
  private hurt(out: SimEvent[]): (m: Monster, damage: number, projId?: number) => void {
    return (m, damage, projId) => {
      const dealt = Math.min(damage, m.hp);
      m.hp -= dealt;
      if (projId !== undefined) out.push({ type: 'hit', projId, monsterId: m.id, damage: dealt });
      if (m.hp <= 0) killMonster(m, 'archer', this.stats, out);
    };
  }

  /** 살아 있는 기술 중 가장 큰 d, 없으면 지금까지의 최대 d. */
  leadDistance(): number {
    let lead = -1;
    for (const p of this.projectiles) if (p.alive && p.extra !== 'volley' && p.extra !== 'ricochet') lead = Math.max(lead, p.d);
    return lead < 0 ? this.maxD : Math.min(lead, this.data.balance.roadLength);
  }

  /** 날아가는 기술의 남은 힘 1..0(아직 쏘기 전이면 1). */
  life(): number {
    let p: Projectile | undefined;
    for (const candidate of this.projectiles) if (candidate.alive && candidate.extra !== 'volley' && candidate.extra !== 'ricochet' && (!p || candidate.d > p.d)) p = candidate;
    if (!p && this.projectiles.length) return 0;
    return p ? shotLife(p, this.stats) : 1;
  }

  result(): RunResult {
    const wonders: RunResult['wonders'] = {};
    for (const m of this.monsters) {
      if (m.key.startsWith(WONDER_PREFIX) && m.hp < m.maxHp) wonders[m.key.slice(WONDER_PREFIX.length) as WonderId] = m.alive ? 'hit' : 'fallen';
    }
    const castle = this.monsters.find((m) => m.type === 'humanCastle');
    return {
      distance: this.maxD, bearing: this.launch.bearing, peaceful: peacefulAt(this.launch.bearing, this.data) || undefined, kills: this.kills, gold: this.gold, specialGold: this.specialGold,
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
