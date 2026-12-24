import { skillReach } from './techniques';
import { relicFrom } from './relics';
import { RelicCombat, relicReach } from './relic-combat';
import { azureReach, createProjectile, HUMAN_WARD, killMonster, shotLife, stepProjectile } from './projectiles';
import { WONDER_PREFIX, peacefulAt, isSpecial, toLocal, toWorld } from './field';
import { sizedUnion, unionReach } from './union-moves';
import { findUnion } from './unions';
import { beeGold } from './bees';
import { wakesCat } from './giant-cat';
import { CatRunner, CAT_HOP_POUNCE, CAT_POUNCE, CAT_WIDTH } from './cat-dash';
import { bringsFire, campGold } from './dwarf-camp';
import type { ClassId, GameData, Launch, Monster, PartyStats, Projectile, RunResult, ShotClass, SimEvent, UnionSpec, WardHold, WonderId } from './types';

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
    return Math.max(b.corridorHalf, b.steer.limit + relicReach(stats, moons + reach) + azureReach(stats) + fieldBody(data));
  }
  const spec = findUnion(members, data);
  if (!spec) return b.corridorHalf;
  const reach = relicReach(stats, unionReach(sizedUnion(spec, stats.union.size)));
  return Math.max(b.corridorHalf, b.steer.limit + reach + fieldBody(data));
}

const EPS = 1e-9;
const LANDMARK_PREFIX = 'landmark:';

// 발사 시점의 조작만 본다. 카메라를 마당에 돌려도 직접 쏜 풀차지의 자격은 유지된다.
function protectedTarget(m: Monster, data: GameData): boolean {
  if (m.awake) return false;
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
  private ward?: WardHold;
  /** 기술이 한 간격에 닿을 수 있는 d 범위 밖 여유: 가장 큰 폭발 반지름 + 가장 큰 몬스터 반지름. */
  private readonly margin: number;
  /** 이 순번보다 앞의 몬스터는 죽었거나 모든 기술 뒤로 margin보다 멀다. */
  private start = 0;
  private ordered: Monster[];
  private loaded = 0;
  private more?: (from: number, until: number) => Monster[];
  onMore?: (ms: Monster[]) => void;
  private readonly view: Monster[] = [];
  /** 불을 가져온 판이면 드워프 야영지, 그리고 모닥불을 붙였는지 */
  readonly camp: Monster | undefined;
  campfire: RunResult['campfire'];
  /** 용과, 이 판이 시작할 때의 체력(날아오는 용은 이미 다쳐 있을 수 있다) */
  readonly dragon: Monster | undefined;
  private dragonHp: number = 0;
  /** 화살이 닿아 떨어진 왕벌 */
  private bee?: number;
  /** 기술 대신 달리는 집고양이 */
  readonly cat: CatRunner | undefined;

  constructor(
    private readonly data: GameData,
    private readonly stats: PartyStats,
    readonly monsters: Monster[],
    private readonly launch: Launch,
    unionMembers: readonly ClassId[] = [],
  ) {
    this.union = findUnion(unionMembers, data);
    // 원본은 화면·이벤트 ID용으로 보존한다. 폭발·연쇄·잔상도 같은 충돌 대상만 본다.
    const canClaim = !launch.auto && (launch.chargeRatio >= 1 || !!this.union);
    // 드워프 야영지는 불에만 반응한다. 다른 공격은 닿지 않은 듯 지나간다
    this.camp = bringsFire(launch, stats.main, this.union?.members) ? monsters.find((m) => m.key === `${WONDER_PREFIX}dwarf`) : undefined;
    const reachable = (m: Monster): boolean => (canClaim || !protectedTarget(m, data)) && (m === this.camp || m.key !== `${WONDER_PREFIX}dwarf`);
    this.ordered = monsters.every(reachable) ? monsters : monsters.filter(reachable);
    this.dragon = monsters.find((m) => m.key === `${WONDER_PREFIX}dragon`);
    this.dragonHp = this.dragon?.hp ?? 0;
    this.braceDragon();
    this.cat = launch.dash && new CatRunner(launch.dash, launch, data);
    this.flying = this.cat ? [] : [this.union ? 'union' : stats.main];
    let maxRadius = fieldBody(data);
    // 인간 성은 몸보다 결계가 먼저 닿는다
    for (const m of monsters) maxRadius = Math.max(maxRadius, m.type === 'humanCastle' ? HUMAN_WARD.radius : m.radius);
    const radius = this.union ? unionReach(sizedUnion(this.union, stats.union.size))
      : stats.main === 'mage' ? skillReach('mage', stats) : 0;
    const chain = !this.union && launch.chargeRatio >= 1 ? azureReach(stats) : 0;
    this.margin = Math.max(relicReach(stats, radius), chain) + maxRadius;
  }

  /**
   * 이번 간격에 기술이 건드릴 수 있는 살아 있는 몬스터. 기술은 d0 < m.d <= d0 + 비행 거리인 몬스터에만
   * 닿고, 폭발은 그 몬스터 위치에서 반지름 + 몬스터 반지름까지만 퍼지므로 이 범위 밖은 규칙상 그대로다.
   */
  private window(dt: number): Monster[] {
    // 왕벌을 겨눈 화살은 가는 길의 무리에 막히지 않고 곧장 솟는다
    if (this.launch.sky?.bee !== undefined) return [];
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      lo = Math.min(lo, p.d);
      hi = Math.max(hi, p.d);
    }
    if (this.launched < this.flying.length || this.relics.waitingEcho) lo = Math.min(lo, 0);   // 아직 발사 전인 기술은 집에서 출발
    lo -= this.margin;
    hi += this.stats.flightSpeed * (this.union?.move?.speed ?? 1) * dt + this.margin;
    return this.between(lo, hi);
  }

  /** d가 lo..hi인 살아 있는 몬스터. 아직 안 불러온 들판이면 이어 붙인다. */
  private between(lo: number, hi: number): Monster[] {
    const ms = this.ordered;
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

  stream(loaded: number, more: (from: number, until: number) => Monster[]): void {
    this.loaded = loaded;
    if (this.ordered === this.monsters) this.ordered = this.monsters.slice();
    this.more = more;
  }

  /** 각성한 단독 완충기만 화면을 휩쓴다. 화면을 떠난 공격과 동료 자동 공격은 제외한다. */
  private sweep(p: Projectile, visible: () => readonly Monster[], out: SimEvent[]): void {
    const cls = p.cls;
    if (cls !== 'sword' && cls !== 'archer' && cls !== 'mage') return;
    if (cls === 'mage' && !out.some(e => e.type === 'explode' && e.projId === p.id)) return;
    if (cls === 'archer' && !out.some(e => e.type === 'hit' && e.projId === p.id)) return;

    const victims = this.crush(visible(), cls, out);
    if (!victims.length) return;
    // 연출은 최대 여덟 곳에 분산한다. 처치 수와 골드는 제한하지 않는다.
    const targets = [], count = Math.min(8, victims.length);
    for (let i = 0; i < count; i++) {
      const { wx, wy } = victims[Math.floor(i * victims.length / count)];
      targets.push({ wx, wy });
    }
    out.push({ type: 'sweep', cls, ...toWorld(p.d, p.x, p.ox, p.oy, p.bearing), targets });
  }

  /** 거인의 고양이가 내려앉은 자리의 무리를 밟는다. 골드는 이 판에 들어간다. */
  trample(near: readonly Monster[], wx: number, wy: number, radius: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (!this.launch.cat) return out;
    this.crush(near.filter(m => Math.hypot(m.wx - wx, m.wy - wy) < radius + m.radius), this.stats.main, out);
    for (const e of out) if (e.type === 'kill') { this.kills++; this.gold += e.gold; }
    return out;
  }

  /** 보이는 일반 몬스터를 한꺼번에 쓰러뜨린다. 발사선 밖의 개체는 이 판의 번호를 새로 받는다. */
  private crush(targets: readonly Monster[], cls: ClassId | 'cat', out: SimEvent[]): Monster[] {
    const victims: Monster[] = [], added: Monster[] = [];
    for (const m of targets) {
      if (!m.alive || m.queued || isSpecial(m) || m.type === 'portal' || m.type === 'chest' || m.type === 'miniboss') continue;
      if (m.population && m.worldId !== undefined && !m.visitor && !m.population.inField(m.worldId)) continue;
      // 발사선 밖의 적도 고유한 판 번호로 정산한다. 들판·손님이 원래 쓰던 번호는 유지한다.
      const target = this.monsters[m.id] === m ? m : { ...m, id: this.monsters.length };
      killMonster(target, cls, this.stats, out);
      if (target.alive) continue;
      if (target !== m) {
        m.hp = 0;
        m.alive = false;
        if (this.ordered === this.monsters) this.ordered = this.ordered.slice();
        this.monsters.push(target);
        added.push(target);
      }
      victims.push(target);
    }
    if (added.length) this.onMore?.(added);
    return victims;
  }

  /** 고양이가 한 간격 달린다. 지나간 길의 무리를 밟고, 멈춘 자리에서는 둥글게 덮친다. */
  private stepCat(cat: CatRunner, dt: number, out: SimEvent[]): SimEvent[] {
    const from = cat.d;
    cat.step(dt, this.steer);
    const near = this.between(from - CAT_POUNCE - this.margin, cat.d + CAT_POUNCE + this.margin);
    // 폴짝 뛸 때는 내려앉은 자리만 밟는다
    const under = near.filter(m => {
      const dx = Math.abs(m.x - cat.x), ahead = m.d - cat.d;
      if (cat.done && Math.hypot(ahead, dx) <= (cat.hop ? CAT_HOP_POUNCE : CAT_POUNCE) + m.radius) return true;
      return !cat.hop && ahead <= 0 && m.d > from && dx <= CAT_WIDTH + m.radius;
    });
    this.crush(under, 'cat', out);
    for (const e of out) if (e.type === 'kill') { this.kills++; this.gold += e.gold; }
    this.maxD = Math.max(this.maxD, cat.d);
    this.time += dt;
    if (cat.done) { this.finished = true; out.push({ type: 'finished' }); }
    return out;
  }

  step(dt: number, visible?: () => readonly Monster[]): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.finished) return out;
    if (this.cat) return this.stepCat(this.cat, dt, out);
    const b = this.data.balance;

    this.relics.tick(dt, this.projectiles, this.stats, out);
    while (this.launched < this.flying.length && this.time + EPS >= this.launched * b.launchGap) {
      const cls = this.flying[this.launched];
      const p = createProjectile(this.nextProjId++, cls, this.launch, this.stats, b, 0, this.union ?? undefined);
      this.projectiles.push(p);
      this.launched++;
      out.push({ type: 'launch', cls, projId: p.id });
      this.relics.launch(p, this.launch.shotNo ?? 0, this.stats, () => this.nextProjId++, this.projectiles, out);
    }

    const near = this.window(dt);
    for (const p of this.projectiles) {
      p.steer = this.steer;
      const awake = visible && dt > 0 && p.alive && !p.extra && !this.union && !this.launch.auto
        && this.launch.chargeRatio >= 1 && this.stats.union.beasts?.includes(this.stats.main);
      stepProjectile(p, near, this.stats, b, dt, 0, out, this.relics);
      if (awake && visible) this.sweep(p, visible, out);
      this.maxD = Math.max(this.maxD, Math.min(p.d, b.roadLength));
    }
    this.time += dt;
    if (this.camp?.struck && !this.campfire) {
      this.campfire = true;
      const gold = campGold(this.camp.gold, this.stats, this.data);
      this.gold += gold;
      this.specialGold += gold;
      out.push({ type: 'gems', monsterId: this.camp.id, gold });
    }

    const { sky } = this.launch;
    if (sky?.bee !== undefined && this.bee === undefined && this.projectiles[0].d >= sky.end - EPS) {
      this.bee = sky.bee;
      const gold = beeGold(this.bee, this.stats, this.data);
      this.gold += gold;
      this.specialGold += gold;
      out.push({ type: 'gems', monsterId: -1, gold });
    }

    this.relics.streaks(this.stats, out, this.monsters);
    for (const e of out) {
      if (e.type === 'sealBlocked') this.blocked = true;
      if (e.type === 'wardBlocked') this.ward = { hold: e.hold, ratio: e.ratio };
      if (e.type === 'kill') {
        this.kills++;
        this.gold += e.gold;
        if (isSpecial(this.monsters[e.monsterId])) this.specialGold += e.gold;
      }
    }
    const spent = !this.relics.pending && this.launched >= this.flying.length && !this.projectiles.some((p) => p.alive);
    if (spent || this.time >= b.maxRunSimSeconds) {
      this.finished = true;
      out.push({ type: 'finished' });
    }
    return out;
  }

  /** 이번 판에 맞았나. 용은 상처가 나지 않아도 맞으면 깬다. */
  wounded(m: Monster): boolean { return m.floor !== undefined ? !!m.struck : m.hp < m.maxHp; }

  /** 이번 판이 용에게 준 피해(최대 체력의 몫) */
  get dragonDamage(): number { return this.dragon ? Math.max(0, this.dragonHp - Math.max(0, this.dragon.hp)) / this.dragon.maxHp : 0; }
  /** 마당 동료의 공격: 용에게는 제 피해의 몫만 들어간다. */
  softenOnDragon(share: number): void {
    const m = this.dragon;
    if (!m) return;
    m.maxHp /= share; m.hp /= share; this.dragonHp /= share;
    this.braceDragon();
  }
  /** 자는 용은 맞아도 깨기만 한다. 깨어난 용은 합동기 한 방의 toughness배를 버틴다. */
  private braceDragon(): void {
    const m = this.dragon;
    if (m) m.floor = Math.max(0, this.dragonHp - (m.awake ? m.maxHp / this.data.balance.dragon.toughness : 0));
  }
  /** 이번 판이 용을 쓰러뜨렸다. */
  get dragonFell(): boolean { return !!this.dragon && !this.dragon.alive && this.dragonDamage > 0; }

  /**
   * 판이 도는 동안에도 용은 날아온다(다른 공격이 먼저 잡았으면 null). 다가오다 기술을 뛰어넘어 엇갈리지는 않는다.
   * hp: 함께 날고 있는 공격들의 피해까지 뺀, 지금 남은 체력의 몫
   */
  carryDragon(to: { wx: number; wy: number; radius: number } | null, hp?: number): void {
    const m = this.dragon;
    if (!m?.alive) return;
    if (!to) { m.alive = false; this.dragonHp = m.hp; delete m.struck; return; }
    if (hp !== undefined) {
      const own = this.dragonHp - m.hp;
      m.hp = Math.max(.001, hp) * m.maxHp;
      this.dragonHp = m.hp + own;
      this.braceDragon();
    }
    const { ox, oy, bearing } = this.launch, l = toLocal(to.wx, to.wy, ox, oy, bearing);
    let d = l.d;
    for (const p of this.projectiles) if (p.alive && p.d < m.d) d = Math.max(d, p.d + .01);
    m.wx = to.wx; m.wy = to.wy; m.radius = to.radius; m.d = d; m.x = l.x;
    if (this.ordered === this.monsters) this.ordered = this.monsters.slice();
    const ms = this.ordered;
    let i = ms.indexOf(m);
    if (i < 0) return;
    for (; i > 0 && ms[i - 1].d > m.d; i--) ms[i] = ms[i - 1];
    ms[i] = m;
    this.start = Math.min(this.start, i);
  }

  /** 살아 있는 기술 중 가장 큰 d, 없으면 지금까지의 최대 d. */
  leadDistance(): number {
    let lead = -1;
    for (const p of this.projectiles) if (p.alive) lead = Math.max(lead, p.d);
    return lead < 0 ? this.maxD : Math.min(lead, this.data.balance.roadLength);
  }

  /** 날아가는 기술의 남은 힘 1..0(아직 쏘기 전이면 1). */
  life(): number {
    if (this.cat) return 1 - this.cat.share;
    let p: Projectile | undefined;
    for (const candidate of this.projectiles) if (candidate.alive && (!p || candidate.d > p.d)) p = candidate;
    if (!p && this.projectiles.length) return 0;
    return p ? shotLife(p, this.stats) : 1;
  }

  result(): RunResult {
    const wonders: RunResult['wonders'] = {};
    for (const m of this.monsters) {
      if (m.type === 'giantBones' && !wakesCat(this.launch, this.stats.main, !!this.union)) continue;
      if (m.key.startsWith(WONDER_PREFIX) && this.wounded(m)) wonders[m.key.slice(WONDER_PREFIX.length) as WonderId] = m.alive ? 'hit' : 'fallen';
    }
    const castle = this.monsters.find((m) => m.type === 'humanCastle');
    return {
      dash: this.cat && true,
      distance: this.maxD,
      // 하늘로 쏜 공격은 땅의 기록과 구역에 넣지 않는다
      bearing: this.launch.sky ? undefined : this.launch.bearing, peaceful: peacefulAt(this.launch.bearing, this.data) || !!this.launch.sky || undefined, kills: this.kills, gold: this.gold, specialGold: this.specialGold,
      sealBlocked: this.blocked || undefined,
      demonLordKilled: this.monsters.some((m) => m.type === 'demonLord' && !m.alive),
      landmarksKilled: this.monsters
        .filter((m) => !m.alive && m.key.startsWith(LANDMARK_PREFIX))
        .map((m) => m.key.slice(LANDMARK_PREFIX.length)),
      wonders,
      campfire: this.campfire,
      chased: this.launch.cat,
      bee: this.bee,
      dragonLoss: this.dragonDamage || undefined,
      castle: castle && !castle.alive ? 'fallen' : this.ward && 'hit',
      ward: this.ward,
    };
  }
}
