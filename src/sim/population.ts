// 영구 개체 번호 = 무리 번호 × 40 + 무리 안 순번. 멀리서는 무리 중심과 생존 수만 다룬다.
// 저장 형식 v1. 배치 난수·번호는 저장의 일부이므로 바꿀 때는 이관이 필요하다.
import type { GameData, Monster } from './types';

export const WORLD_TOTAL = 10_000_000;
const PACK = 40, PACKS = WORLD_TOTAL / PACK;
const PAGE = 4096, BYTES = WORLD_TOTAL / 8;
const STEP = 8, STRIPES = 256, DEG = Math.PI / 180;
const SPREAD = 26;
const SIDES = [-Math.PI / 2, 0, Math.PI / 2];
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));

export interface PopulationSave {
  version: 1;
  time: number;
  pursuit: number;
  finalMarch?: number;
  pages: Record<number, string>;
  yard: [number, number][];
}

export interface WorldPoint { id: number; wx: number; wy: number }
export interface Census {
  remaining: number;
  sides: number[];
  deployed: number;
  front?: number;
  bins: Uint32Array;
  targets: WorldPoint[];
}
export const BEARINGS = 90, RINGS = 50;
export const LAST_TARGETS = 1000;

// 무리와 개체는 순회 순서에 무관하게 같은 난수를 쓴다.
function noise(i: number): number {
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d);
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}

// 첫 100m는 마당 손님이 쓴다. 서쪽·북쪽·동쪽에 같은 면적당 비슷한 수를 둔다.
function sideOf(pack: number): number { return pack % 3; }
const packOf = (id: number) => Math.floor(id / PACK);
const validId = (id: number) => Number.isInteger(id) && id >= 0 && id < WORLD_TOTAL;

export class Population {
  private readonly bits = new Uint8Array(BYTES);
  private readonly dirty = new Set<number>();
  private readonly pages: Record<number, string> = {};
  private readonly counts = new Uint8Array(PACKS).fill(PACK);
  private readonly initial = [0, 0, 0];
  private readonly sides = [0, 0, 0];
  private readonly away = new Set<number>();
  private readonly deployed = new Set<number>();
  private readonly yard = new Map<number, number>();
  private readonly angle = new Float64Array(PACKS);
  private readonly range = new Float64Array(PACKS);
  private readonly radial = new Float64Array(PACKS);
  private readonly u = new Float64Array(PACKS);
  private readonly v = new Float64Array(PACKS);
  private readonly heads: Int32Array;
  private readonly links = new Int32Array(PACKS);
  private readonly previous = new Int32Array(PACKS);
  private readonly buckets = new Int32Array(PACKS).fill(-1);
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

  constructor(private readonly data: GameData, saved?: PopulationSave) {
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
      const angle = (noise(i + 94711) - .5) * Math.PI / 2;
      // 무리가 모여드는 띠와 한산한 들판을 만들되 방면 경계는 보존한다.
      const bend = .064 * Math.sin(10 * angle + this.range[i] / 900)
        + .028 * Math.sin(19 * angle - this.range[i] / 415);
      this.angle[i] = SIDES[side] + angle + bend * Math.cos(2 * angle);
    }
    if (saved?.version === 1) this.restore(saved);
    this.heads.fill(-1);
    this.index(0, Math.floor(this.seconds * STRIPES / STEP), true);
  }

  /** 이동·동원 뒤에도 원래 소속 구역의 종을 유지한다. */
  species(id: number): string {
    const birth = this.range[packOf(id)];
    const zones = this.data.zones.zones;
    const types = (zones.find(z => z.to > birth) ?? zones[zones.length - 1]).types;
    return types[id % types.length];
  }

  alive(id: number): boolean {
    return validId(id) && !(this.bits[id >>> 3] & (1 << (id & 7)));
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
    if (!(dt > 0) || !this.total) return;
    const before = Math.floor(this.seconds * STRIPES / STEP);
    if (afterEnding && this.total <= LAST_TARGETS) this.finalMarch ??= this.seconds;
    this.seconds += dt;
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
        const start = this.range[i], side = SIDES[sideOf(i)];
        const period = start < 1500 ? 64 : start < 7500 ? 176 : 400;
        const phase = noise(i + 317) * period;
        const active = (time: number) => Math.floor(time / period) * 32 + Math.min(32, time % period);
        const walking = active(t + phase) - active(phase);
        const pace = (.53 + .45 * noise(i + 1881)) * (start < 1500 ? 1 : .55);
        // 밀집 한계. 외곽의 수백만 마리가 집 앞 한 칸에 쌓이지 않게 한다.
        const advance = Math.min(start * .12, walking * pace) + Math.min(start * .24, chase * pace);
        const closing = this.finalMarch === undefined ? 0 : Math.max(0, t - this.finalMarch) * (1.5 + pace);
        const r = Math.max(86, start - advance - closing);
        const drift = Math.sin((walking + chase) / 80) * (noise(i + 2201) - .5) * Math.min(90, advance);
        const limit = Math.PI / 4 - Math.asin(SPREAD / r);
        const a = clamp(this.angle[i] + drift / r, side - limit, side + limit);
        this.radial[i] = r;
        this.u[i] = Math.sin(a);
        this.v[i] = Math.cos(a);
        const k = this.bucket(Math.floor(r * this.u[i] / this.cell), Math.floor(r * this.v[i] / this.cell));
        const old = this.buckets[i];
        if (k === old) continue;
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
    }
  }

  // 무리 반경을 넘지 않는 고정 오프셋. 공격·렌더링·잔당 조준이 같은 좌표를 쓴다.
  position(id: number, out: WorldPoint = { id, wx: 0, wy: 0 }): WorldPoint {
    const i = packOf(id);
    const a = (noise(2 * id + 1) - .5) * Math.SQRT2 * SPREAD;
    const b = (noise(2 * id + 2) - .5) * Math.SQRT2 * SPREAD;
    out.id = id;
    out.wx = this.radial[i] * this.u[i] + a;
    out.wy = this.radial[i] * this.v[i] + b;
    return out;
  }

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
          const { wx, wy } = this.position(id, point);
          if (wx >= x0 && wx < x0 + cs && wy >= y0 && wy < y0 + cs && this.inField(id)) emit(id, wx, wy);
        }
      }
    }
  }

  // 마당의 각 자리에는 실제로 남아 있는 같은 방면의 가까운 개체만 배정한다.
  visit(slot: number, bearing: number): number | undefined {
    const old = this.yard.get(slot);
    if (old !== undefined && this.alive(old)) return old;
    this.yard.delete(slot);
    const side = clamp(Math.round(bearing / (Math.PI / 2)) + 1, 0, 2);
    if (!this.sides[side]) return;
    let best = Infinity, chosen: number | undefined;
    for (let i = side; i < PACKS; i += 3) {
      if (!this.counts[i]) continue;
      const r = this.radial[i];
      // 멀리 남은 개체를 집 앞으로 순간이동시키지 않는다.
      if (this.range[i] > 1500 || this.range[i] > best * 1.6) break;
      if (r > 225) continue;
      const score = r * (1 + 4 * Math.abs(this.angle[i] - bearing));
      if (score >= best) continue;
      for (let id = i * PACK; id < (i + 1) * PACK; id++) {
        if (!this.inField(id) || this.species(id) !== 'goblin') continue;
        best = score;
        chosen = id;
        break;
      }
    }
    if (chosen !== undefined) {
      this.away.add(chosen);
      this.yard.set(slot, chosen);
    }
    return chosen;
  }

  /** 남은 비율만큼 동원한다. 방면이 전멸하면 일반 습격 후보에서 빠진다. */
  muster(requested: number, bearing: number, special: boolean, gate = 0): { ids: number[]; bearing: number } {
    if (this.deployed.size) throw new Error('Raid already active');
    const order = [0, 1, 2].sort((a, b) => Math.cos(bearing - SIDES[b]) - Math.cos(bearing - SIDES[a]));
    for (const s of order) {
      if (!this.sides[s]) continue;
      // 먼저 올 수 있는 전열의 손실과 방면 전체 손실을 모두 반영한다.
      const packs = Math.ceil(requested * 4 / PACK);
      // 해당 습격의 출발 구역부터 동원한다. 그 구역이 모자라면 같은 방면의 생존자가 합류한다.
      let start = s;
      while (start < PACKS && this.range[start] < gate) start += 3;
      if (start >= PACKS) start = s;
      let front = 0;
      for (let i = start, n = 0; n < packs; n++, i += 3) {
        if (i >= PACKS) i = s;
        front += this.counts[i];
      }
      const supply = .25 + .75 * front / (packs * PACK);
      const quota = Math.max(1, Math.floor(requested * this.sides[s] / this.initial[s] * supply));
      const ids: number[] = [];
      for (let i = start, n = 0; n < PACKS && ids.length < quota; n += 3, i += 3) {
        if (i >= PACKS) i = s;
        if (n && i === start) break;
        if (!this.counts[i]) continue;
        for (let id = i * PACK; id < (i + 1) * PACK && ids.length < quota; id++) {
          if (!this.inField(id)) continue;
          ids.push(id);
          this.deployed.add(id);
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
    const add = (wx: number, wy: number, n: number) => {
      const a = clamp(Math.floor((Math.atan2(wx, wy) / DEG + 135) * BEARINGS / 270), 0, BEARINGS - 1);
      const r = Math.min(RINGS - 1, Math.floor(Math.hypot(wx, wy) / this.radius * RINGS));
      bins[r * BEARINGS + a] += n;
    };
    for (let i = 0; i < PACKS; i++) {
      if (!this.counts[i]) continue;
      if (!detail) add(this.radial[i] * this.u[i], this.radial[i] * this.v[i], this.counts[i]);
      else for (let id = i * PACK; id < (i + 1) * PACK; id++) if (this.inField(id)) {
        const p = this.position(id);
        targets.push(p);
        add(p.wx, p.wy, 1);
      }
    }
    for (const m of [...guests, ...raiders]) {
      const id = m.worldId;
      if (id === undefined || !this.away.has(id)) continue;
      const i = packOf(id);
      if (!detail) add(this.radial[i] * this.u[i], this.radial[i] * this.v[i], -1);
      if (this.deployed.has(id)) { sx += m.wx; sy += m.wy; }
      if (detail) targets.push({ id, wx: m.wx, wy: m.wy });
      add(m.wx, m.wy, 1);
    }
    return { remaining: this.total, sides: [...this.sides], deployed: this.deployed.size, front: this.deployed.size ? Math.atan2(sx, sy) : undefined, bins, targets };
  }

  save(guests: readonly Monster[]): PopulationSave {
    for (const page of this.dirty) {
      const chunk = this.bits.subarray(page * PAGE, (page + 1) * PAGE);
      this.pages[page] = btoa(String.fromCharCode(...chunk));
    }
    this.dirty.clear();
    const yard: [number, number][] = guests.map(m => [m.worldId ?? -1, Math.hypot(m.wx, m.wy)]);
    return { version: 1, time: this.seconds, pursuit: this.pursuit, finalMarch: this.finalMarch, pages: { ...this.pages }, yard };
  }

  private restore(saved: PopulationSave): void {
    if (!saved.pages || typeof saved.pages !== 'object' || !Array.isArray(saved.yard)) return;
    const time = (n: number) => Number.isFinite(n) ? clamp(n, 0, 1e10) : 0;
    this.seconds = time(saved.time);
    this.pursuit = Math.min(this.seconds, time(saved.pursuit));
    if (saved.finalMarch !== undefined) this.finalMarch = Math.min(this.seconds, time(saved.finalMarch));
    for (let page = 0; page * PAGE < BYTES; page++) {
      const str = saved.pages[page];
      const len = Math.min(PAGE, BYTES - page * PAGE);
      if (typeof str !== 'string' || str.length !== 4 * Math.ceil(len / 3) || !/^[a-zA-Z0-9+/]+={0,2}$/.test(str)) continue;
      const bytes = atob(str);
      if (bytes.length !== len) continue;
      for (let j = 0; j < bytes.length; j++) {
        const byte = bytes.charCodeAt(j);
        if (!byte) continue;
        for (let k = 0; k < 8; k++) if (byte & (1 << k)) this.kill((page * PAGE + j) * 8 + k);
      }
      this.pages[page] = str;
    }
    this.dirty.clear();
    saved.yard.slice(0, 96).forEach((entry, slot) => {
      if (!Array.isArray(entry)) return;
      const id = entry[0];
      if (!this.alive(id) || this.away.has(id)) return;
      this.away.add(id);
      this.yard.set(slot, id);
    });
  }
}
