// 영구 개체 번호 = 무리 번호 × 40 + 무리 안 순번. 멀리서는 무리 중심과 생존 수만 다룬다.
// 저장 형식 v1. 배치 난수·번호는 저장의 일부이므로 바꿀 때는 이관이 필요하다.
import { GAME_DATA } from './data';
import type { GameData, Monster, ZoneDef } from './types';

export const WORLD_TOTAL = 10_000_000;
export const PACK = 40;
const PACKS = WORLD_TOTAL / PACK;
const PAGE = 4096;
// 첫 증원 때 기존 25만 무리의 배열 전체를 복사하지 않는다.
const CAPACITY = PACKS + 4096;
export const PORTAL_INTERVAL = 30;
const PORTAL_IDS = ['portal_west', 'portal_north', 'portal_east'];
/** 증원 무리(40마리) 가운데 뒤쪽 8마리는 방면마다 다른 종이다: 서쪽 해골, 북쪽 늑대, 동쪽 거미. */
export const PORTAL_MIX = ['skeleton', 'wolf', 'spider'] as const;
const MIX_FROM = 32;
// 원래 1천만 개체 번호 뒤에 방면별 40마리씩 교대로 붙인다. 닫힌 쪽 번호는 건너뛴다.
const portalPack = (side: number, wave: number) => PACKS + (side + 3 - PACKS % 3) % 3 + wave * 3;
const waveOf = (pack: number) => Math.floor((pack - PACKS) / 3);
const STEP = 8, STRIPES = 256, DEG = Math.PI / 180;
export const SPREAD = 26;
/** 첫 결계(200m) 안쪽 무리가 모여 사는 거리(m) */
const CAMP_FROM = 132, CAMP_TO = 200;
/** 증원 무리가 멈추는 집에서의 거리 범위. 넓이에 고르게 흩는다. */
const STOP_IN = 70, STOP_OUT = 400;
/** 습격이 오는 방면별 방위(서·북·동) */
const SIDES = [-Math.PI / 2, 0, Math.PI / 2];
/** 방면(서·북·동)이 차지한 부채꼴의 가운데 방위와 반폭. 인간 왕국이 좁아지면 동·서가 그만큼 넓어진다. */
const FANS = ['west', 'north', 'east'].map(id => {
  const s = GAME_DATA.sectors.find(x => x.id === id)!, mid = (s.fromDeg + s.toDeg) / 2;
  return { mid: (mid > 180 ? mid - 360 : mid) * DEG, half: (s.toDeg - s.fromDeg) / 2 * DEG };
});
const sideAt = (bearing: number): number => {
  const off = FANS.map(f => Math.acos(clamp(Math.cos(bearing - f.mid), -1, 1)) - f.half);
  return off.indexOf(Math.min(...off));
};
/** 몬스터가 사는 부채꼴의 폭(도). 정북을 가운데 둔다 */
export const OPEN_ARC = Math.round(FANS.reduce((sum, f) => sum + 2 * f.half, 0) / DEG);
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));

export interface PopulationSave {
  version: 1;
  time: number;
  pursuit: number;
  finalMarch?: number;
  /** mixFrom: 방면별로 이 물결부터 섞인 종이 나온다(그 전 물결은 모두 고블린). 없으면 예전 저장이다. */
  portals?: { start: number; waves: number[]; mixFrom?: number[] };
  pages: Record<number, string>;
  /** 마당 자리별 [개체 번호, 집에서의 거리]. 빈 자리는 -1. */
  yard: [number, number][];
  /** 길에서 순서를 기다리는 [마당 자리 번호, 방위, 목표 거리]. */
  columns?: [number, number, number][];
  /** 개척한 길별 최장 거리와 다음 무리까지의 시간. 이전 저장은 안개에서 복구한다. */
  roads?: import('./yard-siege').Road[];
  /** 집 앞에 들어온 뒤에도 출신 구역을 기억할 마당 자리. */
  waveSlots?: number[];
  /** 출정 중인 기사 [마당 자리, 방위, 남은 체력 비율]. 거리와 개체 번호는 yard에 있다. */
  knights?: [number, number, number][];
  /** 마당 무리별 [차선, 도착 순번]. 없으면 예전(두 마리씩) 저장이다. */
  troops?: [number, number][];
}

export interface WorldPoint { id: number; wx: number; wy: number }
export interface Census {
  remaining: number;
  spawned: number;
  portals: { bearing: number; r: number }[];
  sides: number[];
  deployed: number;
  front?: number;
  bins: Uint32Array;
  targets: WorldPoint[];
}
export const BEARINGS = OPEN_ARC / 3, RINGS = 50;
export const LAST_TARGETS = 1000;
/** 주기 period 가운데 처음 32초만 걷는다. time까지 걸은 시간. */
function walked(time: number, period: number): number {
  return Math.floor(time / period) * 32 + Math.min(32, time % period);
}

/** 이 거리 안의 무리는 지도에 개체마다 센다. */
const NEAR_CENSUS = 2000;

/** 구간 [lo, hi)가 0..count-1 칸과 겹치는 비율: [칸, 비율, 칸, 비율, …]. 범위 밖은 끝 칸에 붙인다. */
function overlap(lo: number, hi: number, count: number, out: number[]): void {
  const width = Math.max(1e-9, hi - lo);
  const first = clamp(Math.floor(lo), 0, count - 1), last = clamp(Math.floor(hi), 0, count - 1);
  for (let k = first; k <= last; k++) {
    const from = k === 0 ? -Infinity : k, to = k === count - 1 ? Infinity : k + 1;
    const part = Math.min(hi, to) - Math.max(lo, from);
    if (part > 0) out.push(k, part / width);
  }
  if (!out.length) out.push(first, 1);
}

// 무리와 개체는 순회 순서에 무관하게 같은 난수를 쓴다.
function noise(i: number): number {
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d);
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}

// 첫 100m는 마당 손님이 쓴다. 서쪽·북쪽·동쪽에 같은 면적당 비슷한 수를 둔다.
function sideOf(pack: number): number { return pack % 3; }
const packOf = (id: number) => Math.floor(id / PACK);
// 한 번에 수십 시간분을 확보해 발사 중 재할당을 피한다.
function grow<T extends Uint8Array | Float64Array | Int32Array>(a: T, length: number): T {
  const next = new (a.constructor as new (length: number) => T)(length);
  next.set(a);
  return next;
}

export class Population {
  private packLimit = PACKS;
  private portalStart = 0;
  private readonly waves = [0, 0, 0];
  private readonly mixFrom = [0, 0, 0];
  /** 실험용: false면 증원이 모두 고블린이다. */
  mix = true;
  /** 실험용: 증원 무리의 접근 속도 배율. 처음 1천만 마리의 속도는 바꾸지 않는다. */
  portalSpeed = 1;
  private readonly portals;
  private bits = new Uint8Array(CAPACITY * PACK / 8);
  private readonly dirty = new Set<number>();
  private readonly pages: Record<number, string> = {};
  private counts = new Uint8Array(CAPACITY).fill(PACK, 0, PACKS);
  private readonly initial = [0, 0, 0];
  private readonly sides = [0, 0, 0];
  /** 원래 자리를 떠나 있는 개체가 지금 선 자리(field-life.ts). 원래 자리에서 STRAY(40m)를 넘지 않는다 */
  readonly placed = new Map<number, WorldPoint>();
  private readonly away = new Set<number>();
  private readonly deployed = new Set<number>();
  private angle = new Float64Array(CAPACITY);
  private range = new Float64Array(CAPACITY);
  private radial = new Float64Array(CAPACITY);
  private u = new Float64Array(CAPACITY);
  private v = new Float64Array(CAPACITY);
  private readonly heads: Int32Array;
  private links = new Int32Array(CAPACITY);
  private previous = new Int32Array(CAPACITY);
  private buckets = new Int32Array(CAPACITY).fill(-1);
  private readonly stride: number;
  private readonly cell: number;
  private readonly radius: number;
  private seconds = 0;
  private pursuit = 0;
  private finalMarch?: number;
  private epoch = 0;
  private total = WORLD_TOTAL;
  get remaining(): number { return this.total; }
  get revision(): number { return this.epoch; }

  get sealed(): boolean { return this.portals.every(p => !p || this.done.includes(p.id)); }
  get cleared(): boolean { return this.total === 0 && this.sealed; }

  constructor(private readonly data: GameData, saved?: PopulationSave, private readonly done: readonly string[] = []) {
    this.portals = PORTAL_IDS.map(id => data.landmarks.find(l => l.kind === 'portal' && l.id === id));
    this.cell = data.balance.cellSize;
    this.radius = data.balance.roadLength;
    this.stride = 2 * Math.ceil(this.radius / this.cell) + 4;
    this.heads = new Int32Array(this.stride ** 2);
    for (let i = 0; i < PACKS; i++) {
      const side = sideOf(i);
      this.initial[side] += PACK;
      this.sides[side] += PACK;
      // 번호가 작은 무리부터 집에 가깝다. 이웃한 세 무리는 서로 다른 방면이다.
      const fraction = (i + .5) / PACKS;
      this.range[i] = Math.sqrt(100 ** 2 + fraction * ((this.radius - SPREAD) ** 2 - 100 ** 2));
      // 첫 결계 안쪽 무리는 집에서 떨어져 결계 가까이에 몰려 있다. 순서는 그대로라 번호와 구역이 바뀌지 않는다
      if (this.range[i] < CAMP_TO) this.range[i] = CAMP_FROM + (this.range[i] - 100) * (CAMP_TO - 22 - CAMP_FROM) / (CAMP_TO - 100);
      // 방면 안에 고르게 흩는다. 띠나 덩어리를 만들지 않는다.
      this.angle[i] = FANS[side].mid + (noise(i + 94711) - .5) * 2 * FANS[side].half;
    }
    if (saved?.version === 1) this.restore(saved);
    this.heads.fill(-1);
    this.index(0, Math.floor(this.seconds * STRIPES / STEP), true);
  }

  private addWaves(side: number, until: number): void {
    const portal = this.portals[side];
    if (!portal || until <= this.waves[side]) return;
    this.packLimit = Math.max(this.packLimit, PACKS + until * 3);
    if (this.packLimit > this.counts.length) {
      const n = this.packLimit + Math.max(12288, this.packLimit - PACKS);
      this.bits = grow(this.bits, n * PACK / 8);
      this.counts = grow(this.counts, n);
      this.angle = grow(this.angle, n);
      this.range = grow(this.range, n);
      this.radial = grow(this.radial, n);
      this.u = grow(this.u, n);
      this.v = grow(this.v, n);
      this.links = grow(this.links, n);
      this.previous = grow(this.previous, n);
      this.buckets = grow(this.buckets, n).fill(-1, this.buckets.length);
    }
    while (this.waves[side] < until) {
      const i = portalPack(side, this.waves[side]++);
      this.counts[i] = PACK;
      this.range[i] = portal.r;
      this.angle[i] = (portal.bearingDeg > 180 ? portal.bearingDeg - 360 : portal.bearingDeg) * DEG;
      this.total += PACK;
      this.sides[side] += PACK;
      this.initial[side] += PACK;
    }
    this.epoch++;
  }

  /** 이동·동원 뒤에도 원래 소속 구역의 종을 유지한다. */
  species(id: number): string {
    if (id >= WORLD_TOTAL) {
      const pack = packOf(id), side = sideOf(pack);
      return this.mix && waveOf(pack) >= this.mixFrom[side] && id % PACK >= MIX_FROM ? PORTAL_MIX[side] : 'goblin';
    }
    const zones = this.data.zones.zones;
    const types = (this.birthZone(id) ?? zones[zones.length - 1]).types;
    return types[id % types.length];
  }

  alive(id: number): boolean {
    return Number.isInteger(id) && id >= 0 && id < this.packLimit * PACK && !!this.counts[packOf(id)]
      && !(this.bits[id >>> 3] & (1 << (id & 7)));
  }

  inField(id: number): boolean { return this.alive(id) && !this.away.has(id); }

  kill(id: number): boolean {
    if (!this.alive(id)) return false;
    this.bits[id >>> 3] |= 1 << (id & 7);
    this.dirty.add(Math.floor((id >>> 3) / PAGE));
    this.counts[packOf(id)]--;
    this.sides[sideOf(packOf(id))]--;
    this.away.delete(id);
    this.deployed.delete(id);
    this.total--;
    return true;
  }

  // 마당에서 보낸 시간만 전진한다. 무리마다 출발·휴식 시각이 달라 동시에 밀려오지 않는다.
  step(dt: number, afterEnding: boolean): void {
    if (!(dt > 0) || this.cleared) return;
    const before = Math.floor(this.seconds * STRIPES / STEP);
    if (afterEnding && this.sealed && this.total <= LAST_TARGETS) this.finalMarch ??= this.seconds;
    this.seconds += dt;
    const wave = Math.floor((this.seconds - this.portalStart + 1e-8) / PORTAL_INTERVAL);
    for (let side = 0; side < 3; side++) {
      const portal = this.portals[side];
      if (wave > this.waves[side] && portal && !this.done.includes(portal.id)) this.addWaves(side, wave);
    }
    if (afterEnding) this.pursuit += dt;
    const tick = Math.floor(this.seconds * STRIPES / STEP);
    if (tick !== before) this.index(before + 1, tick, false);
    if (Math.floor(before / STRIPES) !== Math.floor(tick / STRIPES)) this.epoch++;
  }

  private bucket(x: number, y: number): number {
    return (x + this.stride / 2) * this.stride + y + this.stride / 2;
  }

  // 한 번에 25만 무리를 옮기지 않고 8초에 걸쳐 갱신한다. 재접속해도 같은 시각이면 같은 자리다.
  private index(first: number, last: number, all: boolean): void {
    const low = all ? last - STRIPES + 1 : Math.max(first, last - STRIPES + 1);
    for (let tick = low; tick <= last; tick++) {
      const stripe = (tick + STRIPES) % STRIPES;
      const t = Math.max(0, tick * STEP / STRIPES);
      const chase = Math.max(0, t - (this.seconds - this.pursuit));
      for (let i = stripe; i < PACKS; i += STRIPES) {
        if (!this.counts[i]) continue;
        const start = this.range[i], fan = FANS[sideOf(i)];
        const period = start < 1500 ? 64 : start < 7500 ? 176 : 400;
        const phase = noise(i + 317) * period;
        const walking = walked(t + phase, period) - walked(phase, period);
        const pace = (.53 + .45 * noise(i + 1881)) * (start < 1500 ? 1 : .55);
        // 밀집 한계. 외곽의 수백만 마리가 집 앞 한 칸에 쌓이지 않게 한다.
        const advance = Math.min(start * .12, walking * pace) + Math.min(start * .24, chase * pace);
        const closing = this.finalMarch === undefined ? 0 : Math.max(0, t - this.finalMarch) * (1.5 + pace);
        const r = Math.max(86, start - advance - closing);
        const drift = Math.sin((walking + chase) / 80) * (noise(i + 2201) - .5) * Math.min(90, advance);
        const limit = fan.half - Math.asin(SPREAD / r);
        const a = clamp(this.angle[i] + drift / r, fan.mid - limit, fan.mid + limit);
        this.locate(i, r, a);
      }
    }
    // 증원은 방면 안에서 부채꼴로 갈라져 전진하고, 집 둘레(STOP_IN~STOP_OUT)에 고르게 흩어져 멈춘다. 포탈이 닫혀도 이미 나온 무리는 남는다.
    const now = last * STEP / STRIPES;
    for (let i = PACKS; i < this.packLimit; i++) {
      if (!this.counts[i]) continue;
      const age = Math.max(0, now - this.portalStart - (waveOf(i) + 1) * PORTAL_INTERVAL);
      const travel = age * (10 + 5 * noise(i + 314)) * this.portalSpeed;
      const stop = Math.sqrt(STOP_IN ** 2 + noise(i) * (STOP_OUT ** 2 - STOP_IN ** 2));
      const r = Math.max(stop, this.range[i] - travel);
      const fan = FANS[sideOf(i)], limit = fan.half - Math.asin(SPREAD / stop);
      const goal = fan.mid + (noise(i + 271) - .5) * 2 * limit;
      const a = this.angle[i] + (goal - this.angle[i]) * Math.min(1, travel / Math.max(1, this.range[i] - stop));
      this.locate(i, r, a);
    }
  }

  private locate(i: number, r: number, a: number): void {
    this.radial[i] = r;
    this.u[i] = Math.sin(a);
    this.v[i] = Math.cos(a);
    const k = this.bucket(Math.floor(r * this.u[i] / this.cell), Math.floor(r * this.v[i] / this.cell));
    const old = this.buckets[i];
    if (k === old) return;
    if (old >= 0) {
      const prev = this.previous[i], next = this.links[i];
      if (prev < 0) this.heads[old] = next;
      else this.links[prev] = next;
      if (next >= 0) this.previous[next] = prev;
    }
    this.buckets[i] = k;
    this.previous[i] = -1;
    this.links[i] = this.heads[k];
    if (this.heads[k] >= 0) this.previous[this.heads[k]] = i;
    this.heads[k] = i;
  }

  /** 지금 선 자리. 공격·렌더링·잔당 조준이 같은 좌표를 쓴다. */
  position(id: number, out: WorldPoint = { id, wx: 0, wy: 0 }): WorldPoint {
    const at = this.placed.get(id);
    if (!at) return this.base(id, out);
    out.id = id; out.wx = at.wx; out.wy = at.wy;
    return out;
  }

  /** 무리 한가운데에서 본 고정 자리(m). 무리 반경을 넘지 않는다. */
  offset(id: number): { x: number; y: number } {
    return { x: (noise(2 * id + 1) - .5) * Math.SQRT2 * SPREAD, y: (noise(2 * id + 2) - .5) * Math.SQRT2 * SPREAD };
  }

  /** 무리 안의 원래 자리 */
  base(id: number, out: WorldPoint = { id, wx: 0, wy: 0 }): WorldPoint {
    const i = packOf(id);
    const a = (noise(2 * id + 1) - .5) * Math.SQRT2 * SPREAD;
    const b = (noise(2 * id + 2) - .5) * Math.SQRT2 * SPREAD;
    out.id = id;
    out.wx = this.radial[i] * this.u[i] + a;
    out.wy = this.radial[i] * this.v[i] + b;
    return out;
  }

  /** 떠나 있던 개체를 모두 원래 자리로 돌려놓는다. */
  settle(): void { this.placed.clear(); this.epoch++; }

  /** 원래 자리가 이 칸인 개체들. 넘겨주는 자리는 지금 선 자리라 칸 밖일 수 있다. */
  cellMembers(cx: number, cy: number, emit: (id: number, x: number, y: number) => void): void {
    const cs = this.cell, x0 = cx * cs, y0 = cy * cs;
    if (Math.abs(cx) > this.stride / 2 - 2 || Math.abs(cy) > this.stride / 2 - 2) return;
    const point = { id: 0, wx: 0, wy: 0 };
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
      for (let i = this.heads[this.bucket(x, y)]; i >= 0; i = this.links[i]) {
        const r = this.radial[i];
        if (Math.abs(r * this.u[i] - x0 - cs / 2) > cs / 2 + SPREAD ||
            Math.abs(r * this.v[i] - y0 - cs / 2) > cs / 2 + SPREAD) continue;
        for (let id = i * PACK; id < (i + 1) * PACK; id++) {
          const { wx, wy } = this.base(id, point);
          if (!(wx >= x0 && wx < x0 + cs && wy >= y0 && wy < y0 + cs) || !this.inField(id)) continue;
          const at = this.placed.get(id);
          emit(id, at?.wx ?? wx, at?.wy ?? wy);
        }
      }
    }
  }

  /**
   * 마당으로 걸어올 한 무리: 같은 방면에서 bearing 쪽의 가장 가까운 무리 하나에서 want마리까지 데려온다. kind를 주면 그 종만.
   * 데려온 개체는 들판에서 빠지고(away) 마당이 그린다. reach보다 먼 무리는 오지 않는다.
   */
  recruit(bearing: number, want: number, reach: number, kind?: string, wide = Math.PI, from = 0): number[] {
    const side = sideAt(bearing);
    if (!this.sides[side] || want <= 0) return [];
    let best = Infinity, chosen = -1;
    for (let i = side; i < this.packLimit; i += 3) {
      if (!this.counts[i]) continue;
      // 처음 무리는 가까운 순서라 멀어지면 증원 무리로 건너뛴다. 멀리 남은 개체를 집 앞으로 순간이동시키지 않는다.
      if (kind && i < PACKS && !this.lives(kind, this.range[i])) continue;
      if (i < PACKS && (this.range[i] > (kind ? reach : 1500) || this.range[i] > best * 1.6)) {
        i = portalPack(side, 0) - 3;
        continue;
      }
      const r = this.radial[i];
      if (r < from || r > reach) continue;
      const da = Math.abs(Math.atan2(this.u[i] * Math.cos(bearing) - this.v[i] * Math.sin(bearing),
        this.v[i] * Math.cos(bearing) + this.u[i] * Math.sin(bearing)));
      if (da > wide) continue;
      const score = r * (1 + 4 * da);
      if (score >= best || !this.comers(i, kind)) continue;
      best = score;
      chosen = i;
    }
    const ids: number[] = [];
    for (let id = chosen * PACK; chosen >= 0 && id < (chosen + 1) * PACK && ids.length < want; id++) {
      if (!this.inField(id) || !this.comes(id, kind)) continue;
      this.away.add(id);
      ids.push(id);
    }
    return ids;
  }

  /** 개척한 길 끝 주변의 실제 무리를 한꺼번에 부른다. 공격이 닿지 않은 곳과 다음 구역의 주민은 부르지 않는다. */
  recruitWave(bearing: number, reach: number, zone: ZoneDef, want: number): number[] {
    const ids: number[] = [];
    // 공격이 닿은 데까지, 그 길의 둘레부터 부른다. 비었으면 같은 구역의 옆쪽에서 길로 모여든다
    for (const wide of [.35, .8]) if (ids.length < want) this.gather(ids, bearing, reach, zone, want, wide);
    // 주민이 다 떨어졌으면 그 안까지 와 있는 포탈 증원이 잇는다
    if (ids.length < want) this.gather(ids, bearing, reach, zone, want, .8, PACKS);
    return ids;
  }

  private gather(ids: number[], bearing: number, reach: number, zone: ZoneDef, want: number, wide: number, from = 0): void {
    const side = sideAt(bearing), x = Math.sin(bearing), y = Math.cos(bearing), every = wide > .35 ? 1 : 3, far = reach + SPREAD;
    const candidates: { pack: number; distance: number }[] = [];
    // 원주민의 번호는 출생 거리순이다. 구역의 첫 무리부터 훑는다. 길 둘레만 볼 때는 같은 방면만 본다.
    let lo = from, hi = from || PACKS;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.range[mid] < zone.from) lo = mid + 1;
      else hi = mid;
    }
    const half = Math.cos(wide);
    let enough = Infinity;
    for (let i = every === 3 ? lo + (side - lo % 3 + 3) % 3 : lo; i < (from ? this.packLimit : PACKS) && (from || this.range[i] < zone.to); i += every) {
      const r = this.radial[i];
      if (!this.counts[i] || r > far || this.u[i] * x + this.v[i] * y < half) continue;
      const distance = (r * this.u[i] - reach * x) ** 2 + (r * this.v[i] - reach * y) ** 2;
      // 한 무리만으로도 수가 차면 그보다 먼 무리 수천 개를 모아 정렬할 필요가 없다.
      if (distance >= enough) continue;
      let available = 0;
      for (let id = i * PACK; id < (i + 1) * PACK && available < want; id++) {
        if (this.inField(id)) available++;
      }
      if (!available) continue;
      if (available >= want) enough = distance;
      candidates.push({ pack: i, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance || a.pack - b.pack);
    for (const { pack } of candidates) {
      for (let id = pack * PACK; id < (pack + 1) * PACK && ids.length < want; id++) {
        if (!this.inField(id)) continue;
        this.away.add(id);
        ids.push(id);
      }
      if (ids.length >= want) break;
    }
  }

  birthZone(id: number): ZoneDef | undefined {
    if (id >= WORLD_TOTAL) return undefined;
    const birth = this.range[packOf(id)];
    return this.data.zones.zones.find(z => birth >= z.from && birth < z.to);
  }

  /** 데려가려다 마당에 설 자리가 없어 들판에 그대로 둔다. */
  putBack(id: number): void {
    this.away.delete(id);
  }

  private comes(id: number, kind?: string): boolean { return kind ? this.species(id) === kind : this.yardKind(id); }
  /** 집에서 r m 떨어진 구역에 그 종이 사는가 */
  private lives(kind: string, r: number): boolean {
    return this.data.zones.zones.find((z) => z.to > r)?.types.includes(kind) ?? false;
  }
  private comers(pack: number, kind?: string): boolean {
    for (let id = pack * PACK; id < (pack + 1) * PACK; id++) if (this.inField(id) && this.comes(id, kind)) return true;
    return false;
  }

  /** 평소 마당을 찾아오는 개체(길 끝의 행렬은 별도): 들판 1.5km 안에 사는 고블린과 늑대, 증원은 섞인 종까지. 먼 숲의 오크는 오지 않는다. */
  private yardKind(id: number): boolean {
    const kind = this.species(id);
    return id >= WORLD_TOTAL || kind === 'goblin' || kind === 'wolf';
  }

  /** 실험·집계용: 증원 무리마다 방면, 물결, 지금 집에서의 거리, 남은 수(마당·습격에 나간 개체 포함). */
  portalPacks(): { side: number; wave: number; r: number; alive: number }[] {
    const out: { side: number; wave: number; r: number; alive: number }[] = [];
    // 번호는 방면마다 번갈아 붙는다. 봉인한 방면은 번호만 있고 만들어지지 않은 칸이 있으니 실제 물결만 돌려준다.
    for (let i = PACKS; i < this.packLimit; i++) if (waveOf(i) < this.waves[sideOf(i)]) out.push({ side: sideOf(i), wave: waveOf(i), r: this.radial[i], alive: this.counts[i] });
    return out;
  }

  /** 개체의 방면(0 서, 1 북, 2 동)과 증원 출신 여부. */
  origin(id: number): { side: number; portal: boolean } {
    return { side: sideOf(packOf(id)), portal: id >= WORLD_TOTAL };
  }

  /** 남은 비율만큼 동원한다. 방면이 전멸하면 일반 습격 후보에서 빠진다. */
  muster(requested: number, bearing: number, special: boolean, gate = 0): { ids: number[]; bearing: number } {
    if (this.deployed.size) throw new Error('Raid already active');
    const draft = this.draft(requested, bearing, special, gate, false);
    for (const id of draft.ids) this.deployed.add(id);
    return draft;
  }

  /** 왕국 보복은 마당에 합류한다. 다른 손님처럼 마당을 떠날 때까지 개체 번호를 지킨다. */
  recruitKnights(count: number): number[] {
    return this.draft(count, Math.PI, true, this.data.zones.humanCastleAt, true).ids;
  }

  private draft(requested: number, bearing: number, special: boolean, gate: number, royal: boolean) {
    const first = sideAt(bearing), order = [0, 1, 2].sort((a, b) => Number(b === first) - Number(a === first) || Math.cos(bearing - SIDES[b]) - Math.cos(bearing - SIDES[a]));
    for (const s of order) {
      if (!this.sides[s]) continue;
      // 먼저 올 수 있는 전열의 손실과 방면 전체 손실을 모두 반영한다.
      const packs = Math.ceil(requested * 4 / PACK);
      // 해당 습격의 출발 구역부터 동원한다. 그 구역이 모자라면 같은 방면의 생존자가 합류한다.
      let start = s;
      while (start < this.packLimit && this.range[start] < gate) start += 3;
      if (start >= this.packLimit) start = s;
      let front = 0;
      for (let i = start, n = 0; n < packs; n++, i += 3) {
        if (i >= this.packLimit) i = s;
        front += this.counts[i];
      }
      const supply = .25 + .75 * front / (packs * PACK);
      const quota = royal ? requested : Math.max(1, Math.floor(requested * this.sides[s] / this.initial[s] * supply));
      const ids: number[] = [];
      for (let i = start, n = 0; n < this.packLimit && ids.length < quota; n += 3, i += 3) {
        if (i >= this.packLimit) i = s;
        if (n && i === start) break;
        if (!this.counts[i]) continue;
        for (let id = i * PACK; id < (i + 1) * PACK && ids.length < quota; id++) {
          if (!this.inField(id)) continue;
          ids.push(id);
          this.away.add(id);
        }
      }
      if (ids.length) return { ids, bearing: special ? bearing : SIDES[s] + .1 * Math.sin(bearing * 3) };
    }
    return { ids: [], bearing };
  }

  get canRaid(): boolean { return this.total > this.away.size; }

  standDown(): void {
    for (const id of this.deployed) this.away.delete(id);
    this.deployed.clear();
  }

  census(guests: readonly Monster[], raiders: readonly Monster[]): Census {
    const bins = new Uint32Array(BEARINGS * RINGS);
    const targets: WorldPoint[] = [];
    let sx = 0, sy = 0;
    const detail = this.total <= LAST_TARGETS;
    const ringOf = (r: number) => r / this.radius * RINGS;
    const bearingOf = (a: number) => (a / DEG + OPEN_ARC / 2) * BEARINGS / OPEN_ARC;
    const add = (wx: number, wy: number, n: number) => {
      const a = clamp(Math.floor(bearingOf(Math.atan2(wx, wy))), 0, BEARINGS - 1);
      const r = clamp(Math.floor(ringOf(Math.hypot(wx, wy))), 0, RINGS - 1);
      bins[r * BEARINGS + a] += n;
    };
    // 마당·습격에 나가 있는 개체는 무리에서 빼고 실제 자리에 센다.
    const out = new Map<number, Monster>();
    for (const m of [...guests, ...raiders]) if (m.worldId !== undefined && this.away.has(m.worldId)) out.set(m.worldId, m);
    const outOf = new Map<number, number>();
    for (const id of out.keys()) outOf.set(packOf(id), (outOf.get(packOf(id)) ?? 0) + 1);
    const point: WorldPoint = { id: 0, wx: 0, wy: 0 };
    const cells: number[] = [];
    for (let i = 0; i < this.packLimit; i++) {
      if (!this.counts[i]) continue;
      if (detail) {
        for (let id = i * PACK; id < (i + 1) * PACK; id++) if (this.inField(id)) {
          const p = this.position(id);
          targets.push(p);
          add(p.wx, p.wy, 1);
        }
        continue;
      }
      const r = this.radial[i];
      if (r < NEAR_CENSUS) {
        // 가까운 무리는 개체마다 실제 자리에 센다. 무리 하나가 칸 경계에 걸쳐도 한 칸에 몰리지 않는다.
        for (let id = i * PACK; id < (i + 1) * PACK; id++) {
          if (!this.alive(id) || out.has(id)) continue;
          this.position(id, point);
          add(point.wx, point.wy, 1);
        }
        continue;
      }
      // 먼 무리는 무리가 퍼진 범위(가로세로 ±spread)와 겹치는 비율대로 이웃 칸에 나눈다.
      const n = this.counts[i] - (outOf.get(i) ?? 0);
      if (n <= 0) continue;
      const half = SPREAD * Math.SQRT1_2;
      const a = Math.atan2(this.u[i], this.v[i]);
      overlap(ringOf(r - half), ringOf(r + half), RINGS, cells);
      const rings = cells.splice(0);
      overlap(bearingOf(a - half / r), bearingOf(a + half / r), BEARINGS, cells);
      const sectors = cells.splice(0);
      let given = 0, last = -1, lastShare = -1;
      for (let x = 0; x < rings.length; x += 2) for (let y = 0; y < sectors.length; y += 2) {
        const share = rings[x + 1] * sectors[y + 1];
        const k = rings[x] * BEARINGS + sectors[y], m = Math.floor(n * share);
        bins[k] += m;
        given += m;
        if (share > lastShare) { last = k; lastShare = share; }
      }
      // 나누고 남은 몇 마리는 가장 많이 겹친 칸에 둔다. 칸 합계는 생존 수와 정확히 같다.
      bins[last] += n - given;
    }
    for (const [id, m] of out) {
      if (this.deployed.has(id)) { sx += m.wx; sy += m.wy; }
      if (detail) targets.push({ id, wx: m.wx, wy: m.wy });
      add(m.wx, m.wy, 1);
    }
    const portals = this.portals.flatMap(p => p && !this.done.includes(p.id) ? [{ bearing: p.bearingDeg * DEG, r: p.r }] : []);
    return { remaining: this.total, spawned: this.initial[0] + this.initial[1] + this.initial[2], portals, sides: [...this.sides], deployed: this.deployed.size, front: this.deployed.size ? Math.atan2(sx, sy) : undefined, bins, targets };
  }

  save(guests: readonly Monster[], troops?: [number, number][]): PopulationSave {
    for (const page of this.dirty) {
      const chunk = this.bits.subarray(page * PAGE, Math.min((page + 1) * PAGE, this.packLimit * PACK / 8));
      this.pages[page] = btoa(String.fromCharCode(...chunk));
    }
    this.dirty.clear();
    const yard: [number, number][] = guests.map(m => [m.worldId ?? -1, Math.hypot(m.wx, m.wy)]);
    const out: PopulationSave = { version: 1, portals: { start: this.portalStart, waves: [...this.waves], mixFrom: [...this.mixFrom] }, time: this.seconds, pursuit: this.pursuit, finalMarch: this.finalMarch, pages: { ...this.pages }, yard };
    const waveSlots: number[] = [];
    guests.forEach((m, slot) => { if (m.alive && m.waveZone) waveSlots.push(slot); });
    if (waveSlots.length) out.waveSlots = waveSlots;
    guests.forEach((m, slot) => {
      if (m.alive && m.type === 'knight') (out.knights ??= []).push([slot, Math.atan2(m.wx, m.wy), m.hp / m.maxHp]);
    });
    if (troops) out.troops = troops.map(t => [t[0], t[1]]);
    return out;
  }

  private restore(saved: PopulationSave): void {
    if (!saved.pages || typeof saved.pages !== 'object' || !Array.isArray(saved.yard)) return;
    const time = (n: number) => Number.isFinite(n) ? clamp(n, 0, 1e10) : 0;
    this.seconds = time(saved.time);
    this.pursuit = Math.min(this.seconds, time(saved.pursuit));
    if (saved.finalMarch !== undefined) this.finalMarch = Math.min(this.seconds, time(saved.finalMarch));
    // 구버전 저장은 불러온 시각부터 증원한다. 지난 플레이 시간분을 소급하지 않는다.
    this.portalStart = saved.portals ? Math.min(this.seconds, time(saved.portals.start)) : this.seconds;
    const maxWaves = Math.floor((this.seconds - this.portalStart + 1e-8) / PORTAL_INTERVAL);
    if (maxWaves > 500000) this.portalStart = this.seconds;
    else for (let s = 0; s < 3; s++) {
      const n = saved.portals?.waves?.[s];
      if (n && Number.isInteger(n) && n <= maxWaves) this.addWaves(s, n);
    }
    // 섞인 종 이전의 저장: 이미 나온 증원은 고블린 그대로 두고, 불러온 뒤 생성분부터 섞는다.
    for (let s = 0; s < 3; s++) {
      const m = saved.portals?.mixFrom?.[s];
      this.mixFrom[s] = Number.isInteger(m) && m! >= 0 ? m! : this.waves[s];
    }
    const bytesUsed = this.packLimit * PACK / 8;
    for (let page = 0; page * PAGE < bytesUsed; page++) {
      const str = saved.pages[page];
      // 마지막 페이지는 마지막 사망 이후 증원이 추가되었으면 현재 길이보다 짧을 수 있다.
      const len = Math.min(PAGE, bytesUsed - page * PAGE);
      if (typeof str !== 'string' || str.length > 4 * Math.ceil(len / 3) || str.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(str)) continue;
      const bytes = atob(str);
      if (bytes.length > len || bytes.length < Math.min(PAGE, WORLD_TOTAL / 8 - page * PAGE)) continue;
      for (let j = 0; j < bytes.length; j++) {
        const byte = bytes.charCodeAt(j);
        if (!byte) continue;
        for (let k = 0; k < 8; k++) if (byte & (1 << k)) this.kill((page * PAGE + j) * 8 + k);
      }
      this.pages[page] = str;
    }
    this.dirty.clear();
    for (const entry of saved.yard) {
      if (!Array.isArray(entry)) continue;
      const id = entry[0];
      if (!this.alive(id) || this.away.has(id)) continue;
      this.away.add(id);
    }
  }
}
