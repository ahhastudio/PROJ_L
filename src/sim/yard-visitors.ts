import { fencePosts, pickSeat, ROW, type Seat, SEATS, toSeat } from './house-ring';
import type { Road } from './yard-siege';
import { peacefulAt, toLocal, zoneAt } from './field';
import type { Population, PopulationSave, WorldPoint } from './population';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import type { GameData, Monster, VisitorTuning } from './types';
import { bearingOff, RAILS, railAt, type YardRails } from './yard-rails';
import { board, BRACE_SECONDS, carry, freshMarch, gait, saddle, soften, stack, stillMarch, type March } from './yard-march';
import { around, noWoes, slides, sofaBlocks, type SofaLine, type Woes } from './yard-hazards';

export type VisitorPose = 'walk' | 'wait' | 'sit' | 'chat' | 'taunt' | 'sleep' | 'startle' | 'flee' | 'bash';
export interface Visitor {
  monster: Monster;
  pose: VisitorPose;
  /** 집 쪽을 바라보며 전진하거나 앞줄을 기다리는 중 */
  marching?: boolean;
  phase: number;
  yaw: number;
  speed: number;
  hop: number;
  alertTime: number;
  /** 몸짓(라디안): 코를 드는 각, 옆으로 기우는 각, 앞으로 구른 각. squash는 웅크린 정도, kick은 발을 디딘 횟수 */
  pitch: number; roll: number; tumble: number; squash: number;
  /** 자세 대신 보일 달리기 동작과 그 안의 자리 0..1 */
  run: string | null; runAt: number;
  kick: number;
}
/** 들이받는 한 번의 길이(초)와, 그 가운데 부딪히는 때 0..1 */
export const SWING_SECONDS = .95, SWING_HIT = .58;

export interface Guest extends Visitor, March, Woes {
  /** 자리 방위와 그 방위를 따라 잰 거리: range는 지금, home은 자리. lateral은 그 선에서 옆으로 벗어난 거리. */
  angle: number;
  home: number;
  range: number;
  lateral: number;
  pace: number;
  march: number;
  mood: number;
  escapeSpeed: number;
  alert: boolean;
  napDelay: number;
  wander: number;
  /** 저마다의 걸음: 갈지자 위상·폭, 멀리서 옆으로 벌어진 정도, 출발 늦음(초) */
  weave: number;
  weaveWidth: number;
  spread: number;
  delay: number;
  /** 자리 앞의 걸음(m/s) */
  stride: number;
  /** 집을 때리러 온 마물 / 들판으로 돌아가는 중 */
  raider: boolean; leaving: boolean;
  /** 기사단의 후속 대열에서 앞사람을 따라 멈출 거리. 울타리 앞에서 자리를 맡으면 해제한다. */
  royalStop?: number;
  /** 길 위 행렬에서 차례를 기다리는 중 */
  queued: boolean;
  /** 집을 둘러싼 자리 번호(없으면 -1), 넘어온 울타리 칸과 그때 방위 */
  seat: number; gate: number; from: number;
  /** 울타리 둘레에서 맡은 자리 번호(없으면 -1). from은 덤비러 나설 때의 방위 */
  post: number;
  /** 물을 맞아 느린 정도와 남은 시간(초) */
  slow: number; wet: number;
  /** 유탄의 이동 감속은 살수기의 감속과 별도로 끝난다. */
  hush?: { left: number; factor: number };
}

function walkFactor(g: Guest): number {
  return g.hush ? Math.min(g.slow, g.hush.factor) : g.slow;
}

interface Obstacle { wx: number; wy: number; radius: number }
interface Spot { angle: number; r: number }

const MOODS = ['taunt', 'sleep', 'wait', 'sit', 'walk', 'wait'] as const;
/** 저장과 렌더링에서 방문자 자리를 묶는 단위. */
export const MEMBERS = 30;
const ROYAL_FILES = 10;
export const ROYAL_COMPANY = 3 + 30 * ROYAL_FILES;

/** 성문을 나온 앞줄과 후속 대열의 순서를 마당에서도 유지한다. */
export function royalRank(index: number, ruins: boolean) {
  const files = ruins ? 2 * ROYAL_FILES : ROYAL_FILES, leaders = ruins ? 6 : 3;
  const row = index < leaders ? 0 : 1 + Math.floor((index - leaders) / files);
  const lane = row ? (index - leaders) % files - (files - 1) / 2 : index - (leaders - 1) / 2;
  return { row, lane, fan: ruins ? lane * .5 : lane };
}

const ROYAL_FRONT = 64;
// 울타리 바깥을 도는 앞줄의 등 뒤에서 합류한다.
const stagingLine = (x: number) => Math.max(17, 24 - .024 * x * x);
const JUMP = .28;
const ESCAPE_END = JUMP + 1.25;
/** 놀라 달아나는 한계 거리이자 자리를 잡는 가장 먼 거리. */
export const ARRIVAL_RANGE = 78;
/** 손님 자리끼리 떨어진 거리 */
const SPACING = 1.05;
const MAX_GUESTS = 2200;
/** 길에 늘어선 행렬의 앞과 뒤(m): 가장 높은 탑뷰의 화면 끝까지 이어진다. */
const COLUMN_FROM = 17;
export const COLUMN_TO = 165;
const COLUMN_GAP = 1.35;
/** 길목은 좁고 들판에서는 대열이 조금씩 넓어졌다 좁아진다. */
export function columnHalf(along: number): number {
  return Math.min(along * .2, 8.5 + 1.6 * Math.sin(along * .16) + .9 * Math.cos(along * .32));
}
/** 길의 폭 절반(m), 길에서 울타리의 제자리로 흩어지기 시작하는 거리, 한 길이 차지하는 각의 절반, 구경꾼이 울타리에서 떨어지는 거리, 들판으로 사라지는 거리 */
const ROAD_HALF = 7, ROAD_END = 36, FRONT_HALF = .45, ALOOF = 9, LEAVE_AT = 105;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * 마당 손님: 들판의 개체가 한 마리씩 제각각 집 둘레의 빈자리를 골라 걸어온다. 정면 쪽에 더 많이 모이고,
 * 앞이 비면 뒤에서 쉬던 손님이 당겨 선다. 앞에서는 놀고 자다가 조준하면 놀라 달아난다.
 * 마당 손님은 들판 개체 번호를 그대로 쓴다. 습격과 일시정지 동안에는 움직이지 않는다.
 * 새 손님은 들판에 실제로 있던 자리에서 걸어오므로 집 앞에서 갑자기 생기지 않는다.
 */
export class YardVisitors {
  /** 자리 i는 묶음 ⌊i / MEMBERS⌋의 (i mod MEMBERS)번째 자리다. 빈 자리는 죽은 몬스터로 둔다. */
  readonly guests: Guest[] = [];
  private readonly inner: number;
  private napTime = 0;
  private time = 0;
  private nextArrival: number;
  private nextShuffle = 0;
  private readonly rng = new Rng(827);
  private readonly point: WorldPoint = { id: 0, wx: 0, wy: 0 };
  private readonly tune: VisitorTuning;
  /** 쳐들어오는 방면들과 그쪽에서 공격이 닿은 거리(m). 맨 뒤가 마지막에 공격한 길이다 */
  roads: readonly Road[] = [];
  /** 마지막에 공격한 길 말고 다른 길들이 나눠 갖는 몫 0..1 */
  others = 0;
  /** 한꺼번에 모이는 손님의 한도 */
  limit = MAX_GUESTS;
  /** 마지막에 공격한 길에 늘어서는 행렬의 수. 다른 길도 행렬이 끊기지 않을 만큼 채운다 */
  columnSize = 0;
  /** 아직 열린 길이 없다: 들판에 흩어져 놀 뿐 집 앞으로 모이지 않는다 */
  calm = false;
  /** 들판에 놀러 와 있는 수의 한도 */
  watch: number;
  /** 집을 치우는 동안의 휴전: 덤비지 않고 둘레에서 쉬고 잔다 */
  truce = false;
  /** 방금 한꺼번에 나선 수. 그만큼 다음 차례가 늦게 온다 */
  sent = 1;
  /** 집을 갉는 힘, 지금 때리는 마물, 이번에 무너진 울타리 칸 */
  gnaw = 0;
  readonly biters: Monster[] = [];
  readonly broken: number[] = [];
  /** 유탄에 느려진 마물이 더 받는 피해 몫(심판) */
  judgment = 0;
  /** 피해 걸을 것: 큰 소품(props)과 그 위에 더한 소파 */
  private obstacles: readonly Obstacle[];
  private sofas: readonly SofaLine[] = [];
  private room = 0;
  private watching = false;
  private nextWatcher = 0;
  private nextColumn = 0;
  private nextStep = 0;
  private leaveIn = 0;

  constructor(private readonly data: GameData, private readonly props: Obstacle[] = [],
    private readonly population?: Population, saved?: PopulationSave) {
    this.obstacles = props;
    this.tune = data.balance.visitors;
    this.inner = data.balance.yardRadius + 2.6;
    this.watch = this.tune.home.watch;
    this.nextArrival = this.rng.range(.5, 1.5);
    if (saved?.yard?.length) this.restore(saved);
    else this.opening();
  }

  private grow(): void {
    for (let i = 0; i < MEMBERS; i++) this.guests.push(this.empty(this.guests.length));
  }

  private empty(slot: number): Guest {
    return {
      monster: this.placeholder(slot), angle: 0, home: 0, range: 0, lateral: 0,
      pace: 1, march: 3, pose: 'wait', phase: 0, yaw: 0, hop: 0, speed: 0, mood: 0, napDelay: 0,
      escapeSpeed: 5, alert: false, alertTime: 0, wander: 0, weave: 0, weaveWidth: 0, spread: 0, delay: 0,
      stride: 1, raider: false, leaving: false, queued: false, seat: -1, gate: 0, from: 0, post: -1, slow: 1, wet: 0, ...noWoes(), ...freshMarch(this.rng),
    };
  }

  private placeholder(slot: number): Monster {
    const def = this.data.monsters.goblin;
    return {
      key: 'visitor:' + slot, id: 0, type: 'goblin', visitor: true, wx: 0, wy: 0, x: 0, d: 0, hp: 0, maxHp: 1, gold: 0,
      height: def.height, radius: def.radius, demonic: def.demonic, blocksRoad: false, alive: false, burned: false,
    };
  }

  private freeSlot(): number {
    const slot = this.guests.findIndex(g => !g.monster.alive);
    if (slot >= 0) return slot;
    this.grow();
    return this.guests.length - MEMBERS;
  }

  get count(): number { return this.guests.reduce((n, g) => n + (g.monster.alive ? 1 : 0), 0); }

  private inFront(angle: number): boolean { return this.roads.some((f) => Math.abs(bearingOff(angle, f.bearing)) < FRONT_HALF); }
  private onMain(angle: number): boolean { return !this.roads.length || Math.abs(bearingOff(angle, this.roads[this.roads.length - 1].bearing)) < FRONT_HALF; }

  private bearing(): number {
    const f = this.roads;
    if (f.length && !this.watching) {
      for (let k = 0; k < 8; k++) {
        const road = f.length > 1 && this.rng.next() < this.others ? f[this.rng.int(0, f.length - 2)] : f[f.length - 1];
        const to = wrap(road.bearing + this.rng.range(-FRONT_HALF, FRONT_HALF));
        if (!peacefulAt(to, this.data)) return to;
      }
    }
    // 정한 길이 없으면 사방에서 몇 곳을 떠보고 손님이 가장 적은 쪽
    let best = 0, least = Infinity;
    for (let k = 0, tries = 0; k < 3 && tries < 24; tries++) {
      const angle = this.rng.range(-Math.PI, Math.PI);
      if (peacefulAt(angle, this.data) || (this.watching && this.inFront(angle))) continue;
      k++;
      let n = 0;
      for (const g of this.guests) if (g.monster.alive && g.home <= this.tune.near && Math.abs(wrap(g.angle - angle)) < .35) n++;
      if (n < least) { best = angle; least = n; }
    }
    return best;
  }
  /** 그 자리에 설 수 있나: 평화 지대·큰 소품·다른 손님의 자리와 겹치지 않는다. */
  private fits(angle: number, r: number, self?: Guest, gap = SPACING): boolean {
    if (peacefulAt(wrap(angle), this.data)) return false;
    // 쳐들어오지 않는 쪽의 구경꾼은 울타리에서 떨어져 논다
    if (this.roads.length && r < this.inner + ALOOF && !this.inFront(angle)) return false;
    const x = r * Math.sin(angle), y = r * Math.cos(angle);
    for (const o of this.obstacles) if ((x - o.wx) ** 2 + (y - o.wy) ** 2 < (o.radius + .7) ** 2) return false;
    for (const g of this.guests) {
      if (g === self || !g.monster.alive || g.raider || Math.abs(r - g.home) >= gap) continue;
      const hx = g.home * Math.sin(g.angle) - x, hy = g.home * Math.cos(g.angle) - y;
      if (hx * hx + hy * hy < gap * gap) return false;
    }
    return true;
  }

  /** 지금 선 곳에서 그 자리까지 곧게 걸어가도 큰 소품을 지나지 않는다. */
  private clear(g: Guest, angle: number, r: number): boolean {
    const x = r * Math.sin(angle), y = r * Math.cos(angle);
    for (let k = 1; k < 6; k++) {
      const t = k / 6, px = g.monster.wx + (x - g.monster.wx) * t, py = g.monster.wy + (y - g.monster.wy) * t;
      for (const o of this.obstacles) if ((px - o.wx) ** 2 + (py - o.wy) ** 2 < (o.radius + .7) ** 2) return false;
    }
    return true;
  }

  /** 빈자리 하나: 몇 곳을 떠보고 집에서 가장 가까운 곳. near를 주면 같이 온 손님 곁(2m 안팎)에서 찾는다. */
  private spot(near?: Spot, around = false): Spot | undefined {
    let best: Spot | undefined;
    for (let k = 0; k < 14; k++) {
      const r = near && !around ? Math.max(this.inner, near.r + this.rng.range(-1.6, 1.6))
        : this.inner + this.rng.range(0, 1.4) + this.rng.range(0, ARRIVAL_RANGE - 2 - this.inner);
      const angle = near ? near.angle + (around ? this.rng.range(-.2, .2) : this.rng.range(-2, 2) / r) : this.bearing();
      if ((best && r >= best.r) || !this.fits(angle, r)) continue;
      best = { angle, r };
      if (this.watching) break;      // 구경꾼은 앞으로 몰리지 않고 들판에 고르게 흩어진다
    }
    return best;
  }

  /** 집 앞(near m 안)이 비어 있는 정도 0(꽉 참)..1(텅 빔). 걸어오는 중인 손님도 자리로 친다. */
  private get emptiness(): number {
    let near = 0;
    for (const g of this.guests) if (g.monster.alive && g.home <= this.tune.near && (!this.roads.length || this.inFront(g.angle))) near++;
    return 1 - Math.min(1, near / this.tune.crowd);
  }

  /** 쳐들어오는 쪽에 모인 수 */
  private get gathered(): number {
    let n = 0;
    for (const g of this.guests) if (g.monster.alive && !g.queued && (!this.roads.length || this.inFront(g.angle))) n++;
    return n;
  }

  /** 다음에 부를 종(visitors.mix) */
  private kind(): string | undefined {
    const mix = Object.entries(this.tune.mix);
    let left = this.rng.next() * mix.reduce((n, [, share]) => n + share, 0);
    return mix.find(([, share]) => (left -= share) <= 0)?.[0];
  }

  /** 평시 손님과 구경꾼만 가까운 들판에서 부른다. 길 위의 행렬은 따로 모은다. */
  private called(angle: number, want: number, kind?: string): number[] {
    const most = this.tune.reach;
    let near = most, wide = Math.PI;
    const road = this.roads[this.roadOf(angle)];
    if (road && Math.abs(bearingOff(angle, road.bearing)) <= FRONT_HALF + .05) {
      near = Math.max(250, Math.min(most, road.reach));
      wide = .35;
    }
    for (const reach of [near, Math.min(most, near * 1.5 + 150), most]) {
      const some = kind ? this.population!.recruit(angle, want, reach, kind, wide) : [];
      if (some.length) return some;
      const any = this.population!.recruit(angle, want, reach, undefined, wide);
      if (any.length) return any;
    }
    return [];
  }

  /** 길이 열린 뒤 적이 불어난 정도 0..1 */
  surge(r: Road): number { const { ramp } = this.tune.home; return r.age === undefined || !(ramp > 0) ? 1 : clamp01(r.age / ramp); }

  /** 건드리지 않은 쪽도 집 앞 들판까지는 온다. 거기서 놀 뿐 울타리에는 덤비지 않는다. */
  private watchers(dt: number): void {
    if (!this.roads.length) return;
    const line = this.inner + ALOOF;
    for (const g of this.guests) {
      if (!g.monster.alive || g.raider || g.home >= line || g.range < line || this.inFront(g.angle)) continue;
      let home = line;
      for (let k = 0; k < 6; k++) { home = line + this.rng.range(0, 6 + 4 * k); if (this.fits(g.angle, home, g)) break; }
      g.home = home;
    }
    if ((this.nextWatcher -= dt) > 0) return;
    this.nextWatcher = this.rng.range(.15, .45);
    const count = this.count;
    if (count - this.gathered - this.waiting >= this.watch || count >= MAX_GUESTS - 100) return;
    this.watching = true;
    if (!this.recruit(false)) this.nextWatcher = 1;
    this.watching = false;
  }

  /** 행렬에 선 수 */
  get waiting(): number {
    let n = 0;
    for (const g of this.guests) if (g.monster.alive && g.queued) n++;
    return n;
  }

  /** 그 방위에서 가장 가까운 길 번호 */
  private roadOf(angle: number): number {
    let best = -1, least = Infinity;
    this.roads.forEach((f, i) => { const off = Math.abs(bearingOff(angle, f.bearing)); if (off < least) { least = off; best = i; } });
    return best;
  }

  /** 길을 따라 along(m), 옆으로 x(m)인 자리가 비었으면 그 자리 */
  private slotOn(road: number, x: number, along: number, self?: Guest): Spot | undefined {
    const angle = wrap(road + Math.atan2(x, along)), r = Math.hypot(x, along);
    return this.fits(angle, r, self, COLUMN_GAP) ? { angle, r } : undefined;
  }

  /** 이미 찬 길에 발목을 잡히지 않도록, 목표에 비해 가장 빈 길에 한 무리씩 보낸다. */
  private reinforce(): number {
    const counts = this.roads.map(() => 0);
    const tails: (Guest | undefined)[] = [];
    const zones = this.roads.map(r => zoneAt(r.reach, this.data));
    const outdated = this.roads.map((): Guest[] => []);
    let total = 0;
    for (const g of this.guests) if (g.monster.alive && g.queued && !g.leaving) {
      const i = this.roadOf(g.angle);
      counts[i]++;
      if (!g.alert && g.monster.waveZone !== zones[i].id && g.home > this.tune.near) outdated[i].push(g);
      if (!tails[i] || g.range > tails[i]!.range) tails[i] = g;
      total++;
    }
    const room = Math.min(Math.floor(this.columnSize * 2.5) - total, MAX_GUESTS - 100 - this.count);
    let road = -1, need = 0, fill = 1, fullest = -1, high = 0;
    for (let i = counts.length - 1; i >= 0; i--) {
      const want = Math.max(1, Math.round((i === counts.length - 1 ? 1 : .7) * this.columnSize * this.surge(this.roads[i])));
      if (counts[i] > want * high) { fullest = i; high = counts[i] / want; }
      // 길이 다음 구역까지 뚫렸다면, 이전 구역 후미가 조금씩 들판에 돌아가 다음 무리의 자리를 낸다.
      if (outdated[i].length && counts[i] >= want - this.tune.wave.size) {
        outdated[i].sort((a, b) => b.range - a.range);
        for (const g of outdated[i].slice(0, 4)) this.retire(g);
        continue;
      }
      if ((this.roads[i].waveIn ?? 0) <= 0 && counts[i] < want * fill) {
        road = i;
        need = want - counts[i];
        fill = counts[i] / want;
      }
    }
    if (road < 0) return 0;
    if (room <= 0) {
      // 여러 길이 이미 가득 찼어도 새 길이 굶지 않도록 가장 긴 행렬의 맨 뒤부터 들판으로 돌려보낸다.
      const tail = tails[fullest];
      if (tail && high > fill + .08 && !tail.alert) this.retire(tail);
      return 0;
    }
    const route = this.roads[road], bearing = route.bearing, zone = zones[road];
    const n = Math.min(this.tune.wave.size, need, room);
    route.waveIn = this.tune.wave.every;
    const ids: (number | undefined)[] = this.population
      ? this.population.recruitWave(bearing, route.reach, zone, n) : new Array(n).fill(undefined);
    let added = 0;
    for (const id of ids) {
      const p = id === undefined ? undefined : this.population!.position(id, this.point);
      const start = p ? p.wx * Math.sin(bearing) + p.wy * Math.cos(bearing) : COLUMN_TO;
      // 집 쪽에 있던 개체를 행렬 끝으로 거꾸로 보내지 않는다.
      const end = Math.min(COLUMN_TO, start);
      let at: Spot | undefined;
      for (let k = 0; k < 12 && end > COLUMN_FROM; k++) {
        const along = this.rng.range(COLUMN_FROM, end), half = columnHalf(along);
        const s = this.slotOn(bearing, this.rng.range(-half, half), along);
        if (s && (!at || s.r < at.r)) at = s;
        if (at && k >= 2) break;
      }
      if (!at) {
        if (id !== undefined) this.population?.putBack(id);
        continue;
      }
      const slot = this.freeSlot();
      this.add(slot, id, at, id === undefined ? at.r : undefined);
      const g = this.guests[slot];
      g.queued = true;
      this.armWave(g.monster, zone.id);
      added++;
    }
    return added;
  }

  private retire(g: Guest): void {
    g.leaving = true;
    g.home = LEAVE_AT + 20;
    g.delay = 0;
  }

  /** 같은 구역의 무리는 마당에서도 같은 내구도다. 먼 들판의 지수 체력은 가져오지 않는다. */
  private armWave(m: Monster, zone: string): void {
    m.waveZone = zone;
    m.maxHp *= this.tune.wave.armor[zone] ?? 1;
    m.hp = m.maxHp;
  }

  /** 앞이 비면 여러 줄에서 동시에 몇 걸음씩 전진한다. */
  private column(dt: number): void {
    if (!this.roads.length || !this.columnSize || this.truce) return;
    for (const r of this.roads) r.waveIn = Math.max(0, (r.waveIn ?? 0) - dt);
    if ((this.nextColumn -= dt) <= 0) this.nextColumn = this.reinforce() ? .055 : .2;
    if ((this.nextStep -= dt) > 0 || !this.guests.length) return;
    this.nextStep = .08;
    for (let tries = 0; tries < 18; tries++) {
      const g = this.guests[this.rng.int(0, this.guests.length - 1)];
      if (!g.monster.alive || !g.queued || g.leaving || g.mount || g.alert || g.pose !== 'wait' || g.delay > 0) continue;
      const road = this.roads[this.roadOf(g.angle)].bearing, off = bearingOff(g.angle, road);
      const along = g.home * Math.cos(off) - this.rng.range(1.6, 4.5);
      if (along < COLUMN_FROM) continue;
      const half = columnHalf(along), x = g.home * Math.sin(off) + this.rng.range(-1.2, 1.2);
      const to = this.slotOn(road, Math.max(-half, Math.min(half, x)), along, g);
      if (to && this.clear(g, to.angle, to.r)) { this.reframe(g, to.angle, to.r); g.delay = 0; }
    }
  }

  /** 행렬에서 맨 앞쪽 하나가 집 앞 빈자리로 들어온다. */
  private admit(): number {
    let lead: Guest | null = null;
    const last = this.roads.length - 1, road = last > 0 && this.rng.next() < this.others ? this.rng.int(0, last - 1) : last;
    for (const g of this.guests) if (g.monster.alive && g.queued && !g.leaving && !g.alert && g.pose !== 'startle' && g.pose !== 'flee'
      && g.range <= COLUMN_TO && this.roadOf(g.angle) === road && (!lead || g.range < lead.range)) lead = g;
    const at = lead && this.spot({ angle: lead.angle, r: 0 }, true);
    if (!lead || !at || at.r > lead.range) return 0;
    lead.queued = false;
    this.reframe(lead, at.angle, at.r);
    return 1;
  }

  /** 자리가 다 찼을 때만, 건드리지 않은 쪽의 손님이 하나둘 들판으로 돌아가 자리를 낸다. */
  private sendHome(dt: number): void {
    if (!this.roads.length) return;
    if ((this.leaveIn -= dt) <= 0 && this.count >= MAX_GUESTS - 60) {
      this.leaveIn = .12;
      for (let k = 0; k < 12; k++) {
        const g = this.guests[this.rng.int(0, this.guests.length - 1)];
        if (!g.monster.alive || g.raider || g.alert || g.leaving || g.mount || g.pose === 'startle' || g.pose === 'flee' || this.inFront(g.angle)) continue;
        g.leaving = true;
        g.home = LEAVE_AT + 20;
        g.wander = g.delay = 0;
        break;
      }
    }
    for (const g of this.guests) {
      if (!g.leaving) continue;
      if (!g.monster.alive) g.leaving = false;
      else if (!g.queued && this.inFront(g.angle) && this.fits(g.angle, Math.max(this.inner, g.range), g)) { g.leaving = false; g.home = Math.max(this.inner, g.range); }
      else if (g.range > LEAVE_AT) {
        g.leaving = g.monster.alive = false;
        if (g.monster.worldId !== undefined) this.population?.putBack(g.monster.worldId);
      }
    }
  }

  /** 길을 따라 오는 마물이 제 선에서 비켜서야 할 거리. 길로 올 마물이 아니거나 다 왔으면 null */
  private lane(g: Guest): number | null {
    if (g.range <= ROAD_END || g.range - g.home < 8 || g.leaving) return null;
    if (g.queued) {
      // 행렬의 제 줄을 따라 곧게 온다. 자리 앞에서는 그냥 들어선다
      const road = this.roads[this.roadOf(g.angle)], off = road ? bearingOff(g.angle, road.bearing) : 0;
      return (g.range - g.home) * Math.tan(off);
    }
    for (const f of this.roads) {
      const off = bearingOff(g.angle, f.bearing);
      if (Math.abs(off) < FRONT_HALF) return (g.range * Math.sin(off) - off / FRONT_HALF * ROAD_HALF) / Math.cos(off);
    }
    return null;
  }

  // ── 집을 때리는 마물(yard-siege.ts) ──

  /** 남쪽 성에서 나온 대열을 이어 받고 울타리 앞에서 각자 자리를 잡는다. */
  royalCharge(ruins: boolean): number {
    // 일반 행렬이 가득 찬 날에도 성에서 오는 두 부대까지는 자리를 남겨 둔다.
    const count = Math.min(ROYAL_COMPANY * (ruins ? 2 : 1), MAX_GUESTS + 2 * ROYAL_COMPANY - this.count);
    if (count <= 0) return 0;
    const ids = this.population?.recruitKnights(count) ?? Array<number | undefined>(count).fill(undefined);
    const behind = this.guests.reduce((far, g) => g.raider && g.monster.alive && g.monster.type === 'knight'
      ? Math.max(far, g.range + 3) : far, 52);
    ids.forEach((id, i) => {
      const { row, lane, fan } = royalRank(i, ruins);
      const along = behind + (row ? 1.45 : 0) + row * 2.52 + Math.abs(fan) * .79 + this.rng.range(-.14, .14);
      const spacing = row ? (ruins ? 2 : 2.45) : (ruins ? 4 : 6);
      const side = Math.round(lane * spacing) + .24 * Math.sin(row * 2.3);
      this.knight(this.freeSlot(), id, Math.atan2(side, -along), Math.hypot(along, side), 1);
    });
    return ids.length;
  }

  private knight(slot: number, id: number | undefined, angle: number, range: number, health: number): void {
    this.add(slot, id, { angle, r: this.data.balance.yardRadius + .9 }, range);
    const g = this.guests[slot], m = g.monster, type = 'knight';
    const { height, radius, demonic } = this.data.monsters[type];
    const maxHp = monsterHp(type, this.data.zones.humanCastleAt, this.data) * this.data.balance.field.hp;
    Object.assign(m, { type, height, radius, demonic, maxHp, hp: maxHp * health, gold: monsterGold(type, this.data) });
    g.from = angle;
    const stop = stagingLine(m.wx);
    if (m.wy <= -stop + .01) g.royalStop = stop;
    g.yaw = g.royalStop === undefined ? angle : Math.PI;
    g.raider = g.marching = true;
    g.march = this.rng.range(14.6, 15.6);
    g.weaveWidth = .17;
    g.spread = g.brace = 0;
  }

  private readonly columns = new Map<number, number>();
  private readonly reserves: Guest[] = [];

  /** 울타리 자리보다 병력이 많을 때는 앞줄 손실만큼만 빈자리를 채운다. */
  private lineUpKnights(): void {
    let front = 0;
    const line = this.reserves;
    line.length = 0;
    for (const g of this.guests) {
      if (!g.raider || !g.monster.alive || g.monster.type !== 'knight') continue;
      if (g.royalStop === undefined) front++;
      else line.push(g);
    }
    if (!line.length) return;
    line.sort((a, b) => b.monster.wy - a.monster.wy);
    this.columns.clear();
    for (const g of line) {
      const m = g.monster;
      const stop = stagingLine(m.wx);
      if (m.wy >= -stop - .01 && front < ROYAL_FRONT) {
        g.royalStop = undefined;
        front++;
        continue;
      }
      const lane = Math.round(m.wx);
      g.royalStop = this.columns.get(lane) ?? stop;
      this.columns.set(lane, Math.max(g.royalStop, -m.wy) + 2.17);
    }
  }

  private advanceKnight(g: Guest, stop: number, dt: number): void {
    const m = g.monster, room = -m.wy - stop;
    const step = Math.min(Math.max(0, room), dt * g.march * walkFactor(g));
    g.speed = step / dt;
    g.pose = step > 0 ? 'walk' : 'wait';
    g.yaw = Math.PI;
    m.wy += step;
    g.range = Math.hypot(m.wx, m.wy);
    g.angle = Math.atan2(m.wx, m.wy);
    g.phase += dt * Math.min(3.5, g.speed * .24);
  }

  get royalAttack(): boolean {
    return this.guests.some(g => g.raider && g.monster.alive && g.monster.type === 'knight');
  }

  get raiders(): number { return this.guests.reduce((n, g) => n + (g.raider && g.monster.alive ? 1 : 0), 0); }

  /** 집에 가장 가까이 온 공격자 */
  get foremost(): Monster | null {
    let best: Guest | null = null;
    for (const g of this.guests) if (g.raider && g.monster.alive && g.range < this.inner + 6 && (!best || g.range < best.range)) best = g;
    return best?.monster ?? null;
  }

  /** (x, y)에서 가장 가까운 손님. facing을 주면 그쪽 ±half 안에서만 */
  nearest(x: number, y: number, range: number, min = 0, facing = 0, half = Math.PI): Monster | null {
    let best: Monster | null = null, bd = range;
    for (const { monster: m } of this.guests) {
      if (!m.alive) continue;
      const d = Math.hypot(m.wx - x, m.wy - y);
      if (d >= bd || d < min || (half < Math.PI && d > 1 && Math.abs(bearingOff(Math.atan2(m.wx - x, m.wy - y), facing)) > half)) continue;
      best = m;
      bd = d;
    }
    return best;
  }

  /** 고정한 사선에서 폭발이 닿는 가장 가까운 착탄점. */
  along(x: number, y: number, facing: number, range: number, min: number, radius: number) {
    const u = Math.sin(facing), v = Math.cos(facing);
    let best = Infinity;
    for (const { monster: m } of this.guests) {
      if (!m.alive) continue;
      const dx = m.wx - x, dy = m.wy - y, d = dx * u + dy * v;
      if (d >= min && d <= range && d < best && Math.abs(dx * v - dy * u) <= radius + m.radius) best = d;
    }
    return best < Infinity ? { wx: x + u * best, wy: y + v * best } : null;
  }

  /** 물줄기 안의 손님은 느려지고, 벗어나도 linger초 동안 느리다. */
  chill(x: number, y: number, radius: number, slow: number, linger: number): void {
    for (const g of this.guests) if (g.monster.alive && (g.monster.wx - x) ** 2 + (g.monster.wy - y) ** 2 <= radius * radius) { g.slow = slow; g.wet = linger; }
  }

  /** 집 앞에 모인 손님 하나를 집으로 보낸다. 마지막에 공격한 길과 나머지 길들이 몫을 나눈다. */
  enlist(most: number): boolean {
    let main = 0, side = 0;
    for (const g of this.guests) if (g.raider && g.monster.alive) { if (this.onMain(g.from)) main++; else side++; }
    const share = this.roads.length > 1 ? this.others : 0, room = share * most;
    this.room = most - main - side;
    // 길을 새로 뚫으면 먼저 와 있던 마물이 자리를 다 차지했어도 새 길의 몫은 따로 온다
    if (main + side >= most) return main < most - room && this.send(true);
    const aside = side < room && side * (1 - share) <= main * share;
    return this.send(!aside) || ((aside || side < room) && this.send(aside));
  }

  private send(main: boolean): boolean {
    let best: Guest | null = null, score = Infinity;
    const show = this.rng.next() < .65;      // 몇은 무리 뒤쪽에서 나서서 머리 위로 뛰어넘어 온다
    for (const g of this.guests) {
      if (!g.monster.alive || g.raider || g.leaving || g.mount || g.pose === 'startle' || g.pose === 'flee' || g.range > g.home + 1 || g.home > this.tune.near
        || !this.inFront(g.angle) || this.onMain(g.angle) !== main) continue;
      const k = (show ? Math.abs(g.range - 32) : g.range) + this.rng.range(0, 8);
      if (k >= score || !this.clear(g, g.angle, this.data.balance.houseRadius)) continue;
      best = g;
      score = k;
    }
    if (!best) return false;
    best.from = best.angle;
    best.queued = false;
    best.raider = true;
    best.delay = best.wander = 0;
    best.brace = BRACE_SECONDS;
    this.squad(best);
    return true;
  }

  /** 나서는 마물에게 곁의 고블린이 올라탄다: 고블린끼리는 목말 탑, 늑대에게는 기수 하나. 올라탄 몸도 함께 덤빈다. */
  private squad(lead: Guest): void {
    this.sent = 1;
    const wolf = lead.monster.type === 'wolf';
    if ((!wolf && lead.monster.type !== 'goblin') || lead.range - lead.home > 1 || lead.range < this.inner + 4
      || this.rng.next() > (wolf ? this.tune.riders : this.tune.tower) * 1.5) return;
    const most = Math.min(this.room - 1, wolf ? 1 : this.rng.int(2, 3)), reach = wolf ? 8 : 6;
    let under = lead, n = 0;
    for (const g of this.guests) {
      if (n >= most) break;
      if (g === lead || !g.monster.alive || g.raider || g.queued || g.mount || g.leaving || g.monster.type !== 'goblin' || g.pose === 'startle' || g.pose === 'flee'
        || g.range > g.home + 1 || !this.inFront(g.angle)) continue;
      if ((g.monster.wx - lead.monster.wx) ** 2 + (g.monster.wy - lead.monster.wy) ** 2 > reach * reach) continue;
      board(g, under);
      under = g;
      n++;
      g.from = g.angle;
      g.raider = true;
      g.wander = g.climb = 0;
      g.wait = .3 * n - .2;
      g.fromX = g.monster.wx;
      g.fromY = g.monster.wy;
    }
    this.sent += n;
    if (n) lead.brace = BRACE_SECONDS + .3 * n + .35;
  }

  /** 공격자를 제 앞의 울타리 칸까지 보내 때리게 하고, 무너진 칸이 있으면 그리로 집까지 들여보낸다. 때리는 마릿수를 돌려준다. */
  bite(rails: YardRails, dt: number, fence: number, house: number): number {
    this.biters.length = this.broken.length = this.gnaw = 0;
    this.muster(fence);
    for (const g of this.guests) {
      if (!g.raider) continue;
      if (!g.monster.alive) { g.raider = false; g.seat = -1; continue; }
      if (g.royalStop !== undefined) continue;
      const at = railAt(g.angle);
      if (g.range >= fence - 1) g.seat = -1;
      if (g.range < fence - 1) {
        g.post = -1;
        g.home = house;
        this.surround(g, at);
        rails.busy(g.seat >= 0 ? g.gate : at);
      }
      else if (rails.down(at) && (g.post < 0 || g.range < fence + 5)) { g.post = -1; rails.busy(at); g.home = Math.abs(g.lateral) < .8 ? house : fence; }
      else {
        g.home = fence;
        const gap = g.range < fence + 5 ? rails.gapNear(g.angle) : -1;
        if (gap >= 0) { g.post = -1; this.reframe(g, RAILS[gap] + this.rng.range(-.06, .06), fence); rails.busy(gap); }
        else if (g.monster.type !== 'knight' || g.range < fence + 9) { this.station(g); if (g.post >= 0) g.home = this.posts[g.post].r; }
      }
      if (g.pose !== 'bash') continue;
      this.biters.push(g.monster);
      const force = (this.data.monsters[g.monster.type].attack ?? 1) * g.slow * (this.tune.wave.damage[g.monster.waveZone ?? ''] ?? 1);
      if (g.range < fence - 1) this.gnaw += force;
      else if (rails.hit(at, force * dt)) this.broken.push(at);
    }
    return this.biters.length;
  }

  /** 울타리를 넘었다: 집 둘레의 빈자리를 맡는다. 뒷줄은 앞줄이 비면 나선다. */
  private fenceLine = 0;
  private posts: Seat[] = [];
  private royalPosts: boolean[] = [];
  private frontPosts = 0;
  private backRow = 0;
  private readonly held = new Set<number>();

  /** 이번 걸음에 누가 울타리의 어느 자리를 맡고 있는지 센다. */
  private muster(fence: number): void {
    if (this.fenceLine !== fence) {
      this.fenceLine = fence;
      this.posts = fencePosts(fence, (a, r) => this.obstacles.some((o) => (r * Math.sin(a) - o.wx) ** 2 + (r * Math.cos(a) - o.wy) ** 2 < (o.radius + .5) ** 2));
      // 평소에는 비워 두는 남쪽도 기사단은 공격할 수 있다.
      this.royalPosts = this.posts.map(s => peacefulAt(s.angle, this.data));
      this.frontPosts = this.posts.filter((s) => !s.row).length;
    }
    this.held.clear();
    this.backRow = 0;
    for (const g of this.guests) {
      if (!g.raider || !g.monster.alive) g.post = -1;
      if (g.post < 0) continue;
      this.held.add(g.post);
      this.backRow = Math.max(this.backRow, this.posts[g.post].row);
    }
  }

  /** 울타리의 빈자리를 맡는다. 제 앞부터 양옆으로 번지며, 길 앞 둘레의 3분의 1에서 시작해 마물이 많을수록 뒤쪽까지 감싼다. */
  private station(g: Guest): void {
    if (g.mount) return;
    const was = g.post;
    if (was >= 0 && !this.posts[was].row) return;
    if (was < 0) g.from = g.angle;
    const at = Math.atan2(g.monster.wx, g.monster.wy), knight = g.monster.type === 'knight';
    const road = knight ? Math.PI : this.roads[this.roadOf(g.from)]?.bearing ?? g.from;
    let mates = 0;
    if (!knight) for (const o of this.guests) {
      if (o.raider && o.monster.alive && Math.abs(bearingOff(o.from, road)) < FRONT_HALF) mates++;
    }
    const wide = knight ? Math.PI : Math.PI / 3 * Math.max(1, mates / 15);
    let best = -1, least = Infinity;
    for (let i = 0; i < (was >= 0 ? this.frontPosts : this.posts.length); i++) {
      const s = this.posts[i];
      if (!knight && this.royalPosts[i]) continue;
      if (this.held.has(i) || Math.abs(bearingOff(s.angle, road)) > wide) continue;
      const cost = s.row * 100 + Math.abs(bearingOff(s.angle, at)) + (this.held.has(i - 1) ? .12 : 0) + (this.held.has(i + 1) ? .12 : 0);
      if (cost >= least || (s.row && this.stood(s))) continue;
      least = cost;
      best = i;
    }
    if (best < 0) return;
    if (was >= 0) this.held.delete(was);
    this.held.add(best);
    g.post = best;
    this.backRow = Math.max(this.backRow, this.posts[best].row);
    this.reframe(g, at, this.posts[best].r);
  }

  /** 구경하거나 차례를 기다리는 마물이 이미 선 자리인가 */
  private stood(s: Seat): boolean {
    const x = s.r * Math.sin(s.angle), y = s.r * Math.cos(s.angle);
    return this.guests.some((o) => o.monster.alive && !o.raider && Math.abs(o.home - s.r) <= 1
      && (o.home * Math.sin(o.angle) - x) ** 2 + (o.home * Math.cos(o.angle) - y) ** 2 < 1);
  }

  /** 서 있는 마물들의 등 뒤로 울타리를 돌아 제자리로 간다. 다 왔으면 false */
  private skirt(g: Guest, dt: number): boolean {
    const post = this.posts[g.post], a = Math.atan2(g.monster.wx, g.monster.wy), r = Math.hypot(g.monster.wx, g.monster.wy);
    const side = bearingOff(post.angle, a) * r;
    let lane = post.r;
    if (Math.abs(side) >= 1.2) {
      const back = this.fenceLine + (this.backRow + 1) * ROW;
      lane = Math.max(back, Math.min(r, back + 2 * ROW));
      // 가는 쪽에 선 나무는 바깥으로 돌아간다
      for (const o of this.obstacles) {
        const far = Math.hypot(o.wx, o.wy), ahead = bearingOff(Math.atan2(o.wx, o.wy), a) * Math.sign(side) * r;
        if (far > this.fenceLine - o.radius && far < lane + o.radius + .7 && ahead > -o.radius - .7 && ahead < o.radius + 3) lane = Math.max(lane, far + o.radius + .8);
      }
    }
    const out = lane - r, left = Math.hypot(post.r - r, side), d = Math.hypot(out, side);
    if (left < .03) { g.angle = post.angle; g.home = g.range = post.r; g.lateral = 0; return false; }
    g.pose = 'walk';
    g.speed = (left > 12 ? Math.max(g.march, left / 6) : Math.max(g.stride, 8)) * walkFactor(g) * gait(g, left, dt, this.time, this.tune.clumsy);
    g.phase += dt * Math.max(0, Math.min(3.5, g.speed / 2 - 1));
    const k = Math.min(1, g.speed * dt / Math.max(d, 1e-6));
    g.angle = wrap(a + side * k / r);
    g.range = r + out * k;
    g.home = post.r;
    g.lateral = 0;
    const yaw = g.angle + Math.atan2(-side, -out);
    g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * (1 - Math.exp(-dt * 11));
    this.locate(g);
    return true;
  }

  private surround(g: Guest, rail: number): void {
    if (g.mount) return;
    const was = g.seat;
    if (was < 0) g.gate = rail;
    else { g.home = SEATS[was].r; if (!SEATS[was].row) return; }
    this.taken.clear();
    for (const o of this.guests) if (o !== g && o.raider && o.monster.alive && o.seat >= 0) this.taken.add(o.seat);
    const seat = pickSeat(Math.atan2(g.monster.wx, g.monster.wy), this.taken, was >= 0);
    if (seat < 0) return;
    g.seat = seat;
    this.reframe(g, Math.atan2(g.monster.wx, g.monster.wy), SEATS[seat].r);
  }
  private readonly taken = new Set<number>();

  /** 집을 돌아 제자리로 걸어간다. 다 왔으면 false */
  private circle(g: Guest, dt: number): boolean {
    const seat = SEATS[g.seat], a = Math.atan2(g.monster.wx, g.monster.wy), r = Math.hypot(g.monster.wx, g.monster.wy);
    let crowded = false;
    if (!seat.row) for (const o of this.guests) if (o.raider && o.monster.alive && o.seat >= 0 && SEATS[o.seat].row) { crowded = true; break; }
    const { out, side, left } = toSeat(a, r, seat, crowded || seat.row > 0), d = Math.hypot(out, side);
    if (left < .03) { g.angle = seat.angle; g.home = g.range = seat.r; g.lateral = 0; return false; }
    g.pose = 'walk';
    g.speed = Math.max(g.stride, 5) * (left < 2 ? .6 : 1) * walkFactor(g) * gait(g, d, dt, this.time, 0);
    g.phase += dt * Math.max(0, Math.min(3.5, g.speed / 2 - 1));
    const k = Math.min(1, g.speed * dt / Math.max(d, 1e-6));
    g.angle = a + side * k / r;
    g.range = r + out * k;
    g.home = seat.r;
    g.lateral = 0;
    const yaw = g.angle + Math.atan2(-side, -out);
    g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * (1 - Math.exp(-dt * 11));
    this.locate(g);
    return true;
  }

  /** 집이 무너졌거나 치우는 중이다: 공격자들이 놀라지 않고 어슬렁어슬렁 물러나 빈자리에 눕는다. */
  callOff(): void {
    for (const g of this.guests) {
      if (!g.raider) continue;
      g.raider = false;
      g.seat = g.post = -1;
      if (!g.monster.alive) continue;
      if (g.monster.type === 'knight') {
        g.monster.alive = false;
        if (g.monster.worldId !== undefined) this.population?.putBack(g.monster.worldId);
        g.monster.worldId = undefined;
        continue;
      }
      let home = this.inner + this.rng.range(0, 14), angle = g.angle;
      for (let k = 0; k < 10 && !this.fits(angle, home, g); k++) { angle = g.angle + this.rng.range(-.5, .5); home = this.inner + this.rng.range(0, 14 + 2 * k); }
      this.reframe(g, angle, home);
      g.delay = 0;
      g.phase = this.rng.range(0, 5);
    }
  }

  /** 새 게임의 첫 자리: 가까운 곳을 고르지 않고 openingFrom 바깥에 넓이대로 고르게 흩는다. */
  private openingSpot(): Spot | undefined {
    const far = ARRIVAL_RANGE - 2;
    for (let k = 0; k < 14; k++) {
      const r = Math.sqrt(this.rng.range(this.tune.openingFrom ** 2, far ** 2)), angle = this.bearing();
      if (this.fits(angle, r)) return { angle, r };
    }
    return undefined;
  }

  /** 새 게임: 집에서 떨어진 바깥쪽에 드문드문 와 있다. */
  private opening(): void {
    for (let miss = 0; this.count < this.tune.first && miss < 20;) if (this.recruit(true) === 0) miss++;
  }

  /** 자리 하나를 고르고, 그 방위의 들판 무리에서 한두 마리가 나와 저마다 그 둘레로 온다. 데려온 수를 돌려준다. */
  private recruit(arrived: boolean): number {
    const first = arrived || this.calm ? this.openingSpot() : this.spot();
    if (!first) return 0;
    if (!arrived && !this.watching && this.roads.length) {
      const road = this.roads[this.roadOf(first.angle)];
      // 숲부터는 근처 고블린이 행렬을 앞질러 집 앞 자리를 차지하지 않는다.
      if (road.reach >= this.data.zones.gatekeepers[1]) return this.admit();
    }
    const roll = this.rng.next(), kind = this.kind();
    const tower = !arrived && kind === 'goblin' && this.rng.next() < this.tune.tower, riders = !arrived && kind === 'wolf' && this.rng.next() < this.tune.riders;
    const want = tower ? this.rng.int(3, 4) : roll < .55 ? 1 : roll < .85 ? 2 : 3;
    const ids: (number | undefined)[] = this.population ? this.called(first.angle, want, kind) : new Array(want).fill(undefined);
    if (riders && this.population) ids.push(...this.called(first.angle, ids.length, 'goblin'));
    const band: Guest[] = [];
    let came = 0, lead = -1;
    for (const id of ids) {
      const place = came === 0 ? first : this.spot(first);
      if (!place) {
        if (id !== undefined) this.population?.putBack(id);
        continue;
      }
      // 같이 온 둘은 짝 자리(i, i^1)에 둔다: 도착하면 서로 수다를 떤다
      const slot = lead >= 0 && !this.guests[lead ^ 1].monster.alive ? lead ^ 1 : this.freeSlot();
      if (lead < 0) lead = slot;
      this.add(slot, id, place, arrived || id === undefined ? place.r : undefined);
      band.push(this.guests[slot]);
      came++;
    }
    if (tower) stack(band);
    else if (riders) saddle(band);
    return came;
  }

  /** 손님 하나를 들인다. range가 없으면 들판에 실제로 있던 자리에서 걸어온다. */
  private add(slot: number, id: number | undefined, at: Spot, range: number | undefined): void {
    const g = this.guests[slot];
    g.angle = at.angle;
    g.home = at.r;
    let lateral = 0, along = range ?? at.r;
    if (range === undefined && id !== undefined && this.population) {
      const p = this.population.position(id, this.point), u = Math.sin(at.angle), v = Math.cos(at.angle);
      along = p.wx * u + p.wy * v;
      lateral = p.wx * v - p.wy * u;
    }
    g.range = along;
    g.lateral = lateral;
    g.monster = this.spawn(slot, along, at.angle, id);
    g.pace = this.rng.range(.8, 1.25);
    g.march = this.rng.range(...this.tune.run);
    g.stride = this.rng.range(...this.tune.walk);
    g.phase = this.rng.range(0, 5);
    g.mood = this.rng.int(0, MOODS.length - 1);
    g.napDelay = this.rng.range(.4, 14);
    g.escapeSpeed = this.rng.range(4.8, 6.2);
    g.weave = this.rng.range(0, Math.PI * 2);
    g.weaveWidth = this.rng.range(.4, 1.4);
    g.spread = this.rng.range(-1, 1) * this.rng.range(0, 3);
    // 한꺼번에 출발하지 않는다
    g.delay = range === undefined ? this.rng.range(0, this.tune.delay) : 0;
    g.pose = 'walk';
    g.alert = g.raider = g.leaving = g.queued = g.marching = false;
    g.royalStop = undefined;
    g.seat = g.post = -1;
    g.slow = 1;
    g.wet = 0;
    g.hush = undefined;
    Object.assign(g, noWoes(), freshMarch(this.rng));
    g.alertTime = g.wander = g.speed = g.hop = 0;
    g.yaw = at.angle + Math.PI;
    this.locate(g);
  }

  /** 대열을 불러올 때 이미 마당에 있던 개체를 구경꾼으로 바꿔 다시 모집하지 않는다. */
  saveColumns(): [number, number, number][] {
    const columns: [number, number, number][] = [];
    for (const [slot, g] of this.guests.entries()) if (g.queued && !g.leaving && g.monster.alive) {
      columns.push([slot, g.angle, g.home]);
    }
    return columns;
  }

  private restore(saved: PopulationSave): void {
    const waveSlots = new Set(Array.isArray(saved.waveSlots) ? saved.waveSlots : []);
    const knights = new Map<number, [number, number]>();
    if (Array.isArray(saved.knights)) for (const row of saved.knights) {
      if (!Array.isArray(row)) continue;
      const [slot, angle, health] = row;
      if (Number.isFinite(angle) && health > 0 && health <= 1) knights.set(slot, [angle, health]);
    }
    const columns = new Map<number, Spot>();
    if (Array.isArray(saved.columns)) for (const row of saved.columns) {
      if (!Array.isArray(row)) continue;
      const [slot, angle, r] = row;
      if (Number.isFinite(angle) && Number.isFinite(r) && r >= COLUMN_FROM && r <= COLUMN_TO + 1) columns.set(slot, { angle, r });
    }
    // 빈자리가 부족해도 뒤쪽에 저장된 정규 대열은 복원한다.
    // 예전 저장의 차선 자리는 쓰지 않는다. 같은 칸에, 저장된 거리만큼 떨어진 곳에서 새로 고른 자리로 온다.
    while (this.guests.length < saved.yard.length) this.grow();
    for (const [slot, e] of saved.yard.entries()) {
      if (!Array.isArray(e) || e[0] < 0 || !Number.isFinite(e[1]) || (this.population && !this.population.alive(e[0]))) continue;
      const guard = knights.get(slot);
      if (guard) {
        this.knight(slot, e[0], guard[0], Math.min(COLUMN_TO, Math.max(1, e[1])), guard[1]);
        continue;
      }
      const column = columns.get(slot), at = column ?? this.spot();
      if (!at) { this.population?.putBack(e[0]); continue; }
      const zone = waveSlots.has(slot) ? this.population?.birthZone(e[0]) : undefined;
      this.add(slot, this.population ? e[0] : undefined, at, Math.max(at.r, Math.min(zone ? this.data.balance.roadLength : this.tune.reach, e[1])));
      if (zone) this.armWave(this.guests[slot].monster, zone.id);
      const g = this.guests[slot];
      g.queued = !!column;
      if (column) g.yaw = column.angle;
      g.pose = g.range > g.home + .5 ? 'walk' : 'wait';
    }
  }

  private spawn(slot: number, r: number, angle: number, worldId: number | undefined): Monster {
    const { balance } = this.data;
    const m = this.placeholder(slot);
    // 증원 출신은 늑대·거미·해골이 섞여 있다. 종의 체력·골드·속성은 기존 데이터를 쓴다.
    const type = worldId !== undefined && this.population ? this.population.species(worldId) : 'goblin';
    const def = this.data.monsters[type] ?? this.data.monsters.goblin;
    Object.assign(m, { type, height: def.height, radius: def.radius, demonic: def.demonic });
    // 마당 경계 체력을 기준으로 행렬에만 armWave에서 구역 보정을 한다. 골드는 종별 고정이다.
    const at = ARRIVAL_RANGE;
    m.hp = m.maxHp = monsterHp(type, at, this.data) * balance.field.hp;
    m.gold = monsterGold(type, this.data);
    m.wx = r * Math.sin(angle);
    m.wy = r * Math.cos(angle);
    m.alive = !this.population || worldId !== undefined;
    if (this.population) {
      m.worldId = worldId;
      m.population = this.population;
    }
    return m;
  }

  /** 자리 선 좌표 → 세계 좌표. */
  private locate(g: Guest): void {
    const u = Math.sin(g.angle), v = Math.cos(g.angle);
    g.monster.wx = u * g.range + v * g.lateral;
    g.monster.wy = v * g.range - u * g.lateral;
  }

  /** 지금 선 곳은 그대로 두고 자리만 바꾼다. */
  private reframe(g: Guest, angle: number, home: number): void {
    const wx = g.monster.wx, wy = g.monster.wy, u = Math.sin(angle), v = Math.cos(angle);
    g.angle = angle;
    g.home = home;
    g.range = wx * u + wy * v;
    g.lateral = wx * v - wy * u;
    g.spread = 0;
  }

  private alert(g: Guest, x: number, y: number, bearing: number): void {
    if (g.raider && g.monster.type === 'knight') return;
    const local = toLocal(g.monster.wx, g.monster.wy, x, y, bearing);
    const inSight = local.d > 0 && local.d < 34 && Math.abs(local.x) < 3 + .52 * local.d;
    if (inSight && !g.alert && g.pose !== 'startle' && g.pose !== 'flee') {
      g.pose = 'startle';
      g.alertTime = g.wander = g.speed = 0;
      g.yaw = Math.atan2(g.monster.wx - x, g.monster.wy - y);
    }
    g.alert = inSight;
  }

  /** 짧은 탭과 자동 발사는 차지 프레임이 없어도 반응한다. */
  onAttack(x: number, y: number, bearing: number): void {
    for (const g of this.guests) if (g.monster.alive) this.alert(g, x, y, bearing);
  }

  /** 놀란 뒤에는 조준이 풀려도 집 반대쪽으로 달린다. */
  private escape(g: Guest, dt: number): void {
    const prev = g.alertTime;
    const t = g.alertTime = Math.min(ESCAPE_END, prev + dt);
    if (t < JUMP) {
      g.hop = .55 * Math.sin(Math.PI * t / JUMP);
      if (t < .12) return;
    } else {
      const cap = Math.max(ARRIVAL_RANGE, g.range);
      g.range = Math.min(cap, g.range + (t - Math.max(prev, JUMP)) * g.escapeSpeed);
      g.pose = t < ESCAPE_END && g.range < cap ? 'flee' : 'wait';
      g.speed = g.pose === 'flee' ? g.escapeSpeed : 0;
      g.hop = g.speed ? .095 * Math.abs(Math.sin((t - JUMP) * 15)) : 0;
    }
    const turn = g.angle + Math.PI - g.yaw;
    g.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 19));
    this.locate(g);
  }

  /** 카메라가 발사체를 따라갈 때는 이미 시작한 도주만 이어 간다. */
  stepEscapes(dt: number): void {
    if (!(dt > 0)) return;
    for (const g of this.guests) {
      if (!g.monster.alive || (g.pose !== 'startle' && g.pose !== 'flee')) continue;
      g.phase += dt;
      this.escape(g, dt);
    }
  }

  /** 앞이 비면 뒤에서 쉬던 손님이 가끔 한 마리씩 집 쪽 빈자리로 옮긴다. */
  private shuffle(): void {
    for (let tries = 0; tries < 6 && this.guests.length; tries++) {
      const g = this.guests[this.rng.int(0, this.guests.length - 1)];
      if (!g.monster.alive || g.raider || g.queued || g.leaving || g.alert || g.wander > 0 || g.pose === 'startle' || g.pose === 'flee'
        || g.range > g.home + .01 || g.home < this.inner + 3) continue;
      let best: Spot | undefined;
      for (let k = 0; k < 8; k++) {
        const angle = g.angle + this.rng.range(-.12, .12), r = this.rng.range(this.inner, g.home - 1.5);
        if ((best && r >= best.r) || !this.fits(angle, r, g) || !this.clear(g, angle, r)) continue;
        best = { angle, r };
      }
      if (!best) continue;
      this.reframe(g, best.angle, best.r);
      g.delay = this.rng.range(0, 1.2);
      return;
    }
  }

  step(dt: number, x: number, y: number, bearing: number, charging: boolean, loafing: boolean): void {
    if (!(dt > 0)) return;
    loafing ||= this.truce;
    this.time += dt;
    this.napTime = loafing ? this.napTime + dt : 0;
    this.nextArrival -= dt;
    if (this.nextArrival <= 0) {
      // 한두 마리씩 쉬지 않고 들판에서 걸어온다. 그 방면 들판이 비었으면 잠깐 쉬었다가 다른 방위를 고른다.
      const came = this.gathered < (this.calm ? this.tune.first : this.limit) && this.count < MAX_GUESTS ? (this.waiting && this.rng.next() < .5 && this.admit()) || this.recruit(false) : 0;
      const [quick, calm] = this.tune.gap;
      this.nextArrival = came > 0 ? (calm + (quick - calm) * this.emptiness) * this.rng.range(.5, 1.5) * came * (this.calm ? 6 : 1) : 1;
    }
    this.sendHome(dt);
    this.watchers(dt);
    this.column(dt);
    this.lineUpKnights();
    this.nextShuffle -= dt;
    if (this.nextShuffle <= 0) {
      this.nextShuffle = this.rng.range(.3, .8) * this.tune.press * (1 - .7 * this.emptiness);
      if (!this.calm) this.shuffle();
    }
    for (const [i, g] of this.guests.entries()) {
      if (g.hush && (g.hush.left -= dt) <= 0) g.hush = undefined;
      g.monster.vulnerable = g.hush ? 1 + this.judgment : 1;
      if (!g.monster.alive || g.mount) continue;      // 타고 오는 몸은 태운 몸이 움직인 뒤에 옮긴다
      g.phase += dt;
      g.hop = 0;
      g.speed = 0;
      stillMarch(g);
      if (g.wet > 0 && (g.wet -= dt) <= 0) { g.slow = 1; g.wet = 0; }
      const m = g.monster;
      g.marching = !this.truce && !g.leaving && (g.queued || g.raider || (g.home <= this.tune.near && this.inFront(g.angle)));
      if (g.marching) g.wander = 0;
      if (g.raider && g.royalStop !== undefined) {
        this.advanceKnight(g, g.royalStop, dt);
        continue;
      }
      if (charging) this.alert(g, x, y, bearing);
      else g.alert = false;
      if (g.alert || g.pose === 'startle' || g.pose === 'flee') g.marching = false;
      if (g.pose === 'startle' || g.pose === 'flee') {
        this.escape(g, dt);
        continue;
      }
      if (slides(g, dt, (x) => this.reframe(x, x.angle, x.home))) continue;
      if (g.raider && g.seat >= 0 && !g.alert && this.circle(g, dt)) continue;
      if (g.raider && g.post >= 0 && !g.alert && (g.brace <= 0 || g.range - g.home <= 1) && this.skirt(g, dt)) continue;
      let forward = g.range - g.home;
      let across = g.lateral, yaw = g.angle;
      if (g.alert) {
        g.pose = 'wait';
        yaw = Math.atan2(m.wx - x, m.wy - y);
      } else if (g.wander > 0) {
        g.pose = 'walk';
        g.speed = g.pace;
        yaw += Math.PI;
        g.range += Math.min(dt, g.wander) * g.speed;
        g.wander = Math.max(0, g.wander - dt);
      } else if (g.raider && g.brace > 0 && forward > 1) {
        // 덤비기 직전: 웅크렸다가 펄쩍 뛰며 소리친다
        g.brace -= dt;
        g.pose = 'taunt';
        const k = 1 - Math.max(0, g.brace) / BRACE_SECONDS;
        g.squash = .22 * Math.sin(Math.PI * clamp01(k / .45));
        g.hop = .5 * Math.sin(Math.PI * clamp01((k - .45) / .55));
      } else if (g.delay > 0 && forward > 1) {
        g.delay -= dt;
        g.pose = 'wait';
        yaw += Math.PI * .5 * Math.sin(g.weave);
      } else if (Math.abs(forward) > .01 || Math.abs(across) > .01) {
        g.pose = 'walk';
        // 멀리서는 저마다 조금씩 갈지자로 걷고, 자리에 가까워지면 곧게 들어선다
        across -= g.spread * clamp01((forward - 5) / 18);
        across += Math.sin(g.phase * .8 + g.weave) * g.weaveWidth * clamp01((forward - 3) / 8);
        const d = Math.hypot(forward, across);
        // 멀수록 빨리 달려온다. 다 와서 걸음을 늦춘다
        g.speed = d > 12 ? Math.max(g.march, d / 6) : d > 2 ? g.stride : g.pace;
        // 먼 곳에서 합류한 뒤에는 한꺼번에 질주해 멈추지 않고 각자 보폭으로 행진한다.
        if (g.queued && !g.leaving && g.range >= COLUMN_TO) g.speed = Math.max(g.march, d / 3);
        if (g.queued && !g.leaving && g.range < COLUMN_TO) {
          g.speed = Math.min(g.speed, g.stride * (.38 + .62 * clamp01((d - 12) / 35)));
        }
        if (g.raider && d <= 12) g.speed = Math.max(g.stride, 8);
        g.speed *= walkFactor(g) * gait(g, d, dt, this.time, this.tune.clumsy);
        g.phase += dt * Math.max(0, Math.min(3.5, g.speed / 2 - 1));
        const lane = m.type === 'knight' ? null : this.lane(g);
        if (lane !== null) {
          // 밝혀진 길에 들어서서 길을 따라 온다. 길에서 멀면 비스듬히 달려 들어온다
          across += lane;
          const step = g.speed * dt, slant = Math.min(.8, Math.abs(across) / 40);
          across = Math.max(-step * slant, Math.min(step * slant, across));
          forward = step * Math.sqrt(1 - slant * slant);
          g.range -= forward;
          g.lateral -= across;
        } else {
          const k = Math.min(1, g.speed * dt / d);
          g.range -= forward * k;
          g.lateral -= across * k;
        }
        yaw += Math.atan2(across, forward);
      } else if (g.marching && !g.raider) {
        // 행렬에 선 동안은 집을 바라본다. 앞이 비면 column이 다음 자리를 정한다.
        g.pose = 'wait';
        const breath = Math.sin(g.phase * (2.6 + g.seed));
        g.pitch = .045 * breath;
        g.roll = .035 * Math.sin(g.phase * 2 + g.weave);
      } else {
        g.range = g.home;
        if (g.raider) {
          // 물러섰다가 뛰어들어 들이받는다(몸짓은 화면이 phase로 그린다)
          // 뒷줄은 자리가 날 때까지 약을 올린다
          g.pose = (g.seat >= 0 && SEATS[g.seat].row) || (g.post >= 0 && this.posts[g.post].row) ? 'taunt' : 'bash';
          g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * (1 - Math.exp(-dt * 11));
          this.locate(g);
          continue;
        }
        const mate = this.guests[i ^ 1];
        const mx = mate.monster.wx - m.wx, my = mate.monster.wy - m.wy;
        const talking = (this.time + (i >> 1) * 3) % 19 < 5 && mate.monster.alive && mx * mx + my * my < 2.6 * 2.6
          && mate.range <= mate.home + .01 && !mate.alert && this.napTime < Math.min(g.napDelay, mate.napDelay);
        if (talking) {
          g.pose = 'chat';
          yaw = Math.atan2(-mx, -my);
          g.hop = .08 * Math.max(0, Math.sin(this.time * 5) * (i % 2 ? 1 : -1));
        } else {
          g.pose = this.napTime >= g.napDelay && i % 3 !== 0 ? 'sleep'
            : MOODS[(g.mood + Math.floor(g.phase / 7)) % MOODS.length];
          if (this.truce && (g.pose === 'taunt' || g.pose === 'walk')) g.pose = 'sit';
          if (g.pose === 'sleep') yaw += i % 2 ? 1.1 : -1.1;
          // 잠깐 바깥으로 거닌다. 큰 소품 쪽이면 제자리에서 기다린다.
          if (g.pose === 'walk' && !this.clear(g, g.angle, g.home + 1.3 * g.pace + .3)) g.pose = 'wait';
          if (g.pose === 'walk') {
            g.wander = 1.3;
            yaw += Math.PI;
          }
        }
      }
      g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * (1 - Math.exp(-dt * 11));
      this.locate(g);
      if (this.sofas.length && g.range - g.home > .5) around(g.monster, this.sofas);
    }
    carry(this.guests, dt, this.time, (g) => { if (charging) this.alert(g, x, y, bearing); }, (g) => this.reframe(g, g.angle, g.home));
    soften(this.guests, dt);
  }

  /** 울타리 밖의 소파를 놓는다. 소파 앞의 울타리에는 설 수 없고, 걸어오던 마물은 옆으로 돌아간다. */
  setSofas(sofas: readonly SofaLine[]): void {
    if (JSON.stringify(sofas) === JSON.stringify(this.sofas)) return;
    this.sofas = sofas;
    this.obstacles = [...this.props, ...sofaBlocks(sofas)];
    // 울타리 자리를 다시 매기고, 맡았던 자리는 내려놓아 새로 고르게 한다
    this.fenceLine = 0;
    for (const g of this.guests) if (g.post >= 0) { g.post = -1; this.reframe(g, Math.atan2(g.monster.wx, g.monster.wy), g.home); }
  }

  /**
   * 잠결 조준: 조준선(폭 5m, 80m) 안에 마물이 세 마리도 없으면 손님이 가장 많이 모인 방위를 돌려준다.
   * 맞을 무리가 있으면 그대로 둔다(undefined). 주인공의 조준 자체는 바꾸지 않는다.
   */
  aimFor(x: number, y: number, bearing: number): number | undefined {
    let inLine = 0;
    for (const g of this.guests) {
      if (!g.monster.alive) continue;
      const l = toLocal(g.monster.wx, g.monster.wy, x, y, bearing);
      if (l.d > 0 && l.d < 80 && Math.abs(l.x) < 2.5 && ++inLine >= 3) return undefined;
    }
    const SECTORS = 36;
    const count = new Array<number>(SECTORS).fill(0), sx = new Array<number>(SECTORS).fill(0), sy = new Array<number>(SECTORS).fill(0);
    for (const g of this.guests) {
      if (!g.monster.alive || g.range > 90) continue;
      const a = Math.atan2(g.monster.wx - x, g.monster.wy - y);
      const s = ((Math.floor((a + Math.PI) / (Math.PI * 2) * SECTORS) % SECTORS) + SECTORS) % SECTORS;
      count[s]++;
      sx[s] += g.monster.wx;
      sy[s] += g.monster.wy;
    }
    let best = 0, out: number | undefined;
    for (let s = 0; s < SECTORS; s++) {
      const n = count[s] + count[(s + 1) % SECTORS] + count[(s + SECTORS - 1) % SECTORS];
      if (!count[s] || n <= best) continue;
      best = n;
      out = Math.atan2(sx[s] / count[s] - x, sy[s] / count[s] - y);
    }
    return out;
  }

  /** 저장용 묶음 정보(예전 저장과 같은 모양: [차선, 순번]). 빈 묶음은 [-1, 0]. */
  saveTroops(): [number, number][] {
    const out: [number, number][] = [];
    for (let t = 0; t * MEMBERS < this.guests.length; t++) {
      let any = false;
      for (let m = 0; m < MEMBERS && !any; m++) any = this.guests[t * MEMBERS + m].monster.alive;
      out.push(any ? [0, t] : [-1, 0]);
    }
    return out;
  }

  /** 각 발사는 자기 좌표와 id를 갖지만 동시에 날아가는 공격들이 같은 체력과 처치 여부를 본다. */
  targets(): Monster[] {
    const out: Monster[] = [];
    for (const { monster: m } of this.guests) {
      if (!m.alive) continue;
      out.push({
        ...m,
        get hp() { return m.hp; }, set hp(v) { m.hp = v; },
        get alive() { return m.alive; }, set alive(v) { m.alive = v; },
        get burned() { return m.burned; }, set burned(v) { m.burned = v; },
      });
    }
    return out;
  }
}
