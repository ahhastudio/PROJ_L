import { sectorAt } from './field';
import { CLASS_ORDER, type Branch, type FoeId, type GameData, type Monster, type RaidMapDef } from './types';
import type { Rng } from './rng';

// Coordinates are metres across / away from the yard. The preview defaults to a late-game raid.
export const FLOOD_COUNT = 25_000;
export const FLOOD_HZ = 20;

// Reproducible presets for the disposable raid. Never change the normal raid cap.
export interface FloodSetup {
  count: number;
  bearing: number;
  variant: number;
  foe: 'knights' | 'allKnights' | null;
  map: string;
  /** 시험용: 맵을 좌우로 뒤집는다 */
  mirror?: boolean;
}
export const FLOOD_MAPS = [
  'pine_fork', 'pine_ring', 'maple_stream', 'maple_bends',
  'snow_canyon', 'snow_lake', 'kingdom_gate3', 'kingdom_gate5',
  // 기존 배치 저장 키를 유지한다. 소나무·단풍·눈 두 곳씩.
  'pine_comb', 'pine_trench', 'maple_moat', 'maple_horseshoe', 'snow_pillars', 'snow_plaza',
] as const;

export function floodSetup(count?: string | null, map?: string | null): FloodSetup {
  const index = Math.max(0, FLOOD_MAPS.findIndex(name => name === map));
  return {
    count: count === '100000' ? 100_000 : count === '200000' ? 200_000 : count === '300000' ? 300_000 : FLOOD_COUNT,
    bearing: [0, Math.PI/2, -Math.PI/2, Math.PI, 0, Math.PI/2, -Math.PI/2][index >> 1],
    variant: index % 2,
    foe: index === 6 ? 'knights' : index === 7 ? 'allKnights' : null,
    map: FLOOD_MAPS[index],
  };
}

// 풀 강화 미리보기는 영웅·물건과 공격 주기에만 관여하는 감시 깃발을 포함한다.
// 집 내구도나 울타리, 합동기 디버그 규칙은 바꾸지 않는다.
export function floodLevels(data: GameData, place = 0, max = false): Record<string, number> {
  if (max) {
    const branches: Branch[] = [...CLASS_ORDER, 'common', 'item'];
    return Object.fromEntries(data.nodes
      .filter(n => branches.includes(n.branch) || n.id === 'house_tower')
      .map(n => [n.id, n.maxLevel]));
  }
  const levels = { sword_wide: 2, common_charge: 5 };
  if (!place) return levels;
  return {
    ...levels, archer_unlock: 1, archer_ricochet: 1, mage_unlock: 1, priest_unlock: 1,
    item_pillow: place, item_clock: place, item_fan: place, item_sofa: place, item_sprinkler: place,
  };
}

export const CELL = 2, SIDE = 120, WIDTH = SIDE * CELL, HALF = WIDTH / 2;
/** 무리 안에서 두 몬스터의 중심 사이에 확보할 간격(m). */
export const BODY = .64;
/** 한 칸(2 m × 2 m)에 들어가는 몸의 수. 꽉 찬 칸으로는 들어가지 못하고 기다린다. */
export const FLOOD_CAP = Math.round((CELL / BODY) ** 2);
/** 동서 습격의 전장 길이(m). 폭과 셀 크기는 그대로 둔다. */
export const LONG_DEPTH = 320;
/** 집 앞에서 앞 칸이 막혔을 때 비켜 보는 방향(라디안, 가까운 쪽부터) */
const SIDESTEP = [.7, -.7, 1.4, -1.4];

/** 먼 쪽 웅덩이가 시작되는 깊이(m). 무리는 여기 모였다가 미로 입구로 쏟아진다. */
export const RESERVOIR = 180;
/** 바닥 종류: 가구(소파). 몬스터는 못 지나가고 공격은 위로 넘어간다. 깎이지 않는다. */
export const FURNITURE = 4;
const INF = 65535;
const directions = [-1, 1, -SIDE, SIDE, -SIDE-1, -SIDE+1, SIDE-1, SIDE+1];
const dx = [-1,1,0,0,-1,1,-1,1], dy = [0,0,-1,1,-1,-1,1,1];

/** 점 (x, d)에서 꺾은선까지의 거리 */
function lineDistance(pts: readonly [number, number][], x: number, d: number): number {
  let best = Infinity;
  for (let k = 1; k < pts.length; k++) {
    const [x0, d0] = pts[k-1], [x1, d1] = pts[k];
    const ex = x1-x0, ed = d1-d0, len2 = ex*ex + ed*ed || 1;
    const t = Math.max(0, Math.min(1, ((x-x0)*ex + (d-d0)*ed) / len2));
    best = Math.min(best, Math.hypot(x - x0 - t*ex, d - d0 - t*ed));
  }
  return best;
}

/** 습격 방향의 지역(기사단은 왕국)에서 맵 하나와 좌우 뒤집기를 고른다. 같은 seed면 같다. */
export function pickRaidMap(data: GameData, bearing: number, foe: FoeId | null, seed: number): { map: RaidMapDef; mirror: boolean } {
  const maps = data.raidMaps;
  const mirror = ((seed >>> 1) & 1) === 1;
  if (foe === 'allKnights') return { map: maps.find(m => m.knights && m.entrances.length >= 5)!, mirror };
  if (foe === 'knights') return { map: maps.find(m => m.knights && m.entrances.length < 5)!, mirror };
  const region = sectorAt(bearing, data).theme;
  const theme = region === 'autumn' || region === 'kingdom' || region === 'snow' ? region : 'default';
  const pool = maps.filter(m => m.theme === theme);
  // 맵 번호 다음 자리의 비트로 뒤집는다: 맵이 몇 개든 모든 맵이 양쪽으로 다 나온다(둘일 때는 예전과 같다)
  const turn = (seed >>> 0) % (pool.length * 2);
  return { map: pool[turn % pool.length], mirror: turn >= pool.length };
}

export class FloodGrid {
  /** 화면에서 무리가 출발하는 쪽. 동쪽은 오른쪽, 서쪽은 왼쪽, 나머지는 위쪽. */
  readonly side: -1 | 0 | 1;
  readonly depth: number;
  readonly rows: number;
  readonly reservoir: number;
  readonly hp: Uint8Array;
  // The river blocks walkers, but shots pass over it. Bridges and lake ice are walkable.
  readonly surface: Uint8Array; // 0 ground, 1 river, 2 bridge, 3 ice, 4 furniture
  readonly distance: Uint16Array;
  readonly ux: Float32Array;
  readonly ud: Float32Array;
  readonly sin: number;
  readonly cos: number;
  readonly strength: number;
  version = 0;
  tick = 0;
  private dirty = false;
  private refreshIn = 0;
  // 통로가 붐비면 뒤따라오는 무리는 조금 멀더라도 다른 통로로 흘러간다.
  private readonly traffic: Float32Array;
  /** 집에 가까운 순으로 처리할 칸. 도달할 수 없는 칸은 맨 뒤에 둔다. */
  readonly order: Uint16Array;
  private readonly buckets: number[][] = [];

  readonly theme: RaidMapDef['theme'];

  constructor(readonly map: RaidMapDef, bearing: number, readonly mirror: boolean, readonly yard: number) {
    this.theme = map.theme;
    this.side = map.theme === 'autumn' ? 1 : map.theme === 'snow' ? -1 : 0;
    this.depth = this.side ? LONG_DEPTH : WIDTH;
    this.rows = this.depth / CELL;
    this.reservoir = RESERVOIR + this.depth - WIDTH;
    const size = SIDE * this.rows;
    this.hp = new Uint8Array(size);
    this.surface = new Uint8Array(size);
    this.distance = new Uint16Array(size);
    this.ux = new Float32Array(size);
    this.ud = new Float32Array(size);
    this.traffic = new Float32Array(size);
    this.order = new Uint16Array(size);
    this.sin = Math.sin(bearing);
    this.cos = Math.cos(bearing);
    this.strength = { default: 2, autumn: 3, kingdom: 4, snow: 5 }[map.theme];
    const flip = mirror ? -1 : 1;
    for (let i = 0; i < this.hp.length; i++) {
      const x = flip * this.x(i), d = this.d(i);
      // 가장자리가 자로 잰 듯하지 않게 길과 웅덩이 둘레를 조금씩 넓힌다(좁히지는 않는다).
      const rough = 1.2 + .6*Math.sin(x*.43 + d*.14) + .6*Math.sin(d*.51 - x*.25);
      const lip = this.reservoir + 5*Math.sin(x*.07) + 3*Math.cos(x*.19);
      const fixed = d > lip || x*x + d*d < 30*30;
      let open = fixed;
      for (const p of map.paths) if (!open && lineDistance(p.pts, x, d) < p.w/2 + rough) open = true;
      for (const c of map.clearings ?? []) if (!open && Math.hypot(x-c.x, d-c.d) < c.r + rough) open = true;
      // 기둥·섬: 연 땅을 다시 막는다(마당과 웅덩이는 그대로)
      if (open && !fixed && map.blocks) for (const b of map.blocks) {
        const dx = x-b.x, dd = d-b.d;
        if (Math.abs(dx) >= b.w/2 || Math.abs(dd) >= b.h/2) continue;
        if (b.round && (dx / (b.w/2))**2 + (dd / (b.h/2))**2 >= 1) continue;
        open = false;
        break;
      }
      let water = false;
      for (const w of map.water ?? []) if (lineDistance(w.pts, x, d) < w.w/2 + .5*rough) water = true;
      if (water) {
        if (open) this.surface[i] = 2;
        else { this.hp[i] = 255; this.surface[i] = 1; }
      } else if (!open) this.hp[i] = this.strength;
      for (const e of map.ice ?? []) if (!this.hp[i] && ((x-e.x)/e.rx)**2 + ((d-e.d)/e.rd)**2 < 1) this.surface[i] = 3;
      if (Math.abs(this.x(i)) >= HALF - CELL || d > this.depth - CELL) { this.hp[i] = 255; this.surface[i] = 0; }
    }
    this.rebuild();
  }

  x(i: number): number { return (i % SIDE + .5) * CELL - HALF; }
  d(i: number): number { return (Math.floor(i / SIDE) + .5) * CELL; }
  index(x: number, d: number): number {
    if (x < -HALF || x >= HALF || d < 0 || d >= this.depth) return -1;
    return Math.floor((x + HALF) / CELL) + SIDE * Math.floor(d / CELL);
  }
  world(x: number, d: number) {
    return { wx: this.cos*x + this.sin*d, wy: this.cos*d - this.sin*x };
  }
  local(wx: number, wy: number) {
    return { x: this.cos*wx - this.sin*wy, d: this.sin*wx + this.cos*wy };
  }
  spawn(rng: Rng) {
    for (let attempt = 0; attempt < 128; attempt++) {
      const x = rng.range(-113,113);
      const lip = this.reservoir - 58 + 10*Math.sin(x*.15) + 7*Math.cos(x*.37) + 4*Math.sin(x*.86);
      const top = this.reservoir + 32 + 14*Math.cos(x*.1) + 8*Math.sin(x*.26);
      // 앞쪽 통로에 선두를 두텁게 모으고, 뒤로 갈수록 넓게 흩어지게 한다.
      const t = rng.next();
      const d = lip + (top - lip) * t * (.3 + .7*t);
      if (this.distance[this.index(x,d)] < INF) return this.world(x,d);
    }
    throw new Error('No reachable flood spawn in ' + this.theme);
  }

  // Exact crossings keep the first impacted pixel consistent between the aim line and damage.
  raycast(wx: number, wy: number, bearing: number, limit = 400): number {
    const {x,d} = this.local(wx,wy);
    const {x:u,d:v} = this.local(Math.sin(bearing), Math.cos(bearing));
    let col = Math.floor((x+HALF)/CELL), row = Math.floor(d/CELL);
    const sx = u < 0 ? -1 : 1, sd = v < 0 ? -1 : 1;
    const ax = CELL / Math.abs(u), ad = CELL / Math.abs(v);
    let tx = u === 0 ? Infinity : ((col + (sx > 0 ? 1 : 0))*CELL - HALF - x) / u;
    let td = v === 0 ? Infinity : ((row + (sd > 0 ? 1 : 0))*CELL - d) / v;
    let t = 0;
    while (t <= limit && col >= 0 && col < SIDE && row >= 0 && row < this.rows) {
      const i = row*SIDE + col;
      if (this.hp[i] && this.surface[i] !== 1 && this.surface[i] !== FURNITURE) return t;
      if (tx < td) { t = tx; tx += ax; col += sx; }
      else { t = td; td += ad; row += sd; }
    }
    return Infinity;
  }

  private furniture: number[] = [];
  /** 가구가 차지한 칸을 바꾼다(예전 칸은 빈 땅으로 돌아간다). 길을 바로 다시 잰다. */
  setFurniture(cells: readonly number[]): void {
    for (const i of this.furniture) { this.hp[i] = 0; this.surface[i] = 0; }
    this.furniture = [...cells];
    for (const i of this.furniture) { this.hp[i] = 255; this.surface[i] = FURNITURE; }
    this.version++;
    this.rebuild();
  }

  /** cells를 막으면(ignore는 빈 땅으로 치고) 지금 집에 닿는 먼 쪽(d ≥ 100) 칸 가운데 길이 끊기는 곳이 생기나. */
  sealedBy(cells: readonly number[], ignore: readonly number[] = []): boolean {
    const shut = new Uint8Array(this.hp.length), seen = new Uint8Array(this.hp.length), queue: number[] = [];
    for (let i = 0; i < this.hp.length; i++) shut[i] = this.hp[i] ? 1 : 0;
    for (const i of ignore) shut[i] = 0;
    for (const i of cells) shut[i] = 1;
    for (let i = 0; i < SIDE * Math.ceil(this.yard/CELL); i++)
      if (!shut[i] && this.x(i)**2 + this.d(i)**2 <= this.yard**2) { seen[i] = 1; queue.push(i); }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      for (let k = 0; k < 8; k++) {
        const j = i + directions[k];
        if (j < 0 || j >= this.hp.length || shut[j] || seen[j]) continue;
        if (k >= 4 && (shut[i+dx[k]] || shut[i+dy[k]*SIDE])) continue;
        seen[j] = 1; queue.push(j);
      }
    }
    for (let i = SIDE * Math.floor(100/CELL); i < this.hp.length; i++) if (!shut[i] && this.distance[i] < INF && !seen[i]) return true;
    return false;
  }

  carve(wx: number, wy: number, radius: number): number {
    const {x,d} = this.local(wx,wy);
    let cleared = 0, hit = false;
    for (let r = Math.max(0, Math.floor((d-radius)/CELL)); r <= Math.min(this.rows-1, (d+radius)/CELL); r++) {
      for (let c = Math.max(0, Math.floor((x+HALF-radius)/CELL)); c <= Math.min(SIDE-1, (x+HALF+radius)/CELL); c++) {
        const i = r*SIDE+c;
        if (!this.hp[i] || this.hp[i] === 255 || (this.x(i)-x)**2 + (this.d(i)-d)**2 > radius*radius) continue;
        hit = true;
        if (--this.hp[i] === 0) cleared++;
      }
    }
    if (hit) this.version++;
    if (cleared) this.dirty = true;
    return cleared;
  }
  refresh(dt: number, counts?: Uint32Array) {
    this.refreshIn -= dt;
    if (this.refreshIn > 1e-6 || (!counts && !this.dirty)) return;
    if (counts) {
      for (let i = 0; i < this.hp.length; i++) {
        const load = Math.min(1, counts[i] / FLOOD_CAP);
        this.traffic[i] += .4 * (load * load - this.traffic[i]);
      }
    }
    this.rebuild();
  }

  // Integer Dijkstra buckets. Diagonals cannot leak between touching wall corners.
  private rebuild() {
    const dist = this.distance.fill(INF), buckets = this.buckets;
    let ordered = 0;
    const push = (i: number, cost: number) => {
      dist[i] = cost;
      (buckets[cost] ??= []).push(i);
    };
    for (let i = 0; i < SIDE * Math.ceil(this.yard/CELL); i++)
      if (this.x(i)**2 + this.d(i)**2 <= this.yard**2) push(i,0);
    for (let cost = 0; cost < buckets.length; cost++) {
      const list = buckets[cost];
      if (!list) continue;
      for (const i of list) {
        if (dist[i] !== cost) continue;
        this.order[ordered++] = i;
        // 빈 길 한 칸이 10이다. 꽉 찬 길에서는 최대 세 칸만큼 돌아갈 수 있다.
        const delay = Math.round(30 * this.traffic[i]);
        for (let k = 0; k < 8; k++) {
          const j = i + directions[k], next = cost + delay + (k < 4 ? 10 : 14);
          if (j < 0 || j >= this.hp.length || this.hp[j] || dist[j] <= next) continue;
          if (k >= 4 && (this.hp[i+dx[k]] || this.hp[i+dy[k]*SIDE])) continue;
          push(j,next);
        }
      }
      list.length = 0;
    }
    for (let i = 0; i < this.hp.length; i++) {
      if (dist[i] === INF) { this.order[ordered++] = i; continue; }
      if (dist[i] === 0) continue;
      let x = 0, d = 0;
      for (let k = 0; k < 8; k++) {
        const j = i + directions[k];
        if (k >= 4 && (this.hp[i+dx[k]] || this.hp[i+dy[k]*SIDE])) continue;
        if (dist[j] < dist[i]) {
          const w = (dist[i] - dist[j]) * (k < 4 ? 1 : .5);
          x += dx[k]*w; d += dy[k]*w;
        }
      }
      const length = Math.hypot(x,d) || 1;
      this.ux[i] = x/length; this.ud[i] = d/length;
    }
    this.dirty = false;
    this.refreshIn = .35;
  }
}


// Pressure projection adapted from Matthias Müller, Ten Minute Physics 18 (MIT).
// Full notice in public/flood-license.txt. Velocities here are in multiples of walking speed.
class FloodFluid {
  readonly velocityX: Float32Array;
  readonly velocityD: Float32Array;
  private readonly sumX: Float32Array;
  private readonly sumD: Float32Array;
  readonly faceX: Float32Array;
  readonly faceD: Float32Array;
  readonly beforeX: Float32Array;
  readonly beforeD: Float32Array;

  constructor(count: number, cells: number) {
    this.sumX = new Float32Array(cells);
    this.sumD = new Float32Array(cells);
    this.faceX = new Float32Array(cells);
    this.faceD = new Float32Array(cells);
    this.beforeX = new Float32Array(cells);
    this.beforeD = new Float32Array(cells);
    this.velocityX = new Float32Array(count);
    this.velocityD = new Float32Array(count);
  }

  begin() {
    this.sumX.fill(0);
    this.sumD.fill(0);
  }

  deposit(i: number, id: number) {
    this.sumX[i] += this.velocityX[id];
    this.sumD[i] += this.velocityD[id];
  }

  project(g: FloodGrid, n: Uint32Array, time: number) {
    const N = g.hp.length, wall = g.hp, x = this.faceX, d = this.faceD;
    // Particle momentum on the staggered grid. Free surfaces can expand into empty cells.
    for (let i = SIDE; i < N; i++) {
      const nx = n[i]+n[i-1], nd = n[i]+n[i-SIDE];
      x[i] = nx && !wall[i] && !wall[i-1] ? (this.sumX[i]+this.sumX[i-1])/nx : 0;
      d[i] = nd && !wall[i] && !wall[i-SIDE] ? (this.sumD[i]+this.sumD[i-SIDE])/nd : 0;
    }
    this.beforeX.set(x);
    this.beforeD.set(d);
    for (let i = SIDE; i < N; i++) {
      if (wall[i]) continue;
      const sway = .16*Math.sin(time*1.6 + (i%SIDE)*.42 + Math.floor(i/SIDE)*.22);
      if (!wall[i-1]) x[i] += .32*(.5*(g.ux[i]+g.ux[i-1]) + sway*g.ud[i] - x[i]);
      if (!wall[i-SIDE]) d[i] += .32*(.5*(g.ud[i]+g.ud[i-SIDE]) - sway*g.ux[i] - d[i]);
    }
    // Remove compression across open faces only. The inner yard is a drain, never a solid dam.
    for (let pass = 0; pass < 7; pass++) {
      for (let i = SIDE; i < N-SIDE; i++) {
        if (!n[i] || wall[i] || !g.distance[i]) continue;
        const a = wall[i-1] ? 0 : 1, b = wall[i+1] ? 0 : 1;
        const c = wall[i-SIDE] ? 0 : 1, e = wall[i+SIDE] ? 0 : 1;
        const open = a+b+c+e;
        if (!open) continue;
        const div = x[i+1]-x[i]+d[i+SIDE]-d[i];
        const excess = Math.max(0, n[i] / FLOOD_CAP - .65) * .5;
        const correction = 1.58*(excess-div)/open;
        x[i] -= a*correction;
        x[i+1] += b*correction;
        d[i] -= c*correction;
        d[i+SIDE] += e*correction;
      }
    }
  }

  // PIC damps small-scale noise, FLIP carries the previous particle momentum through a turn.
  sample(id: number, i: number, fx: number, fd: number) {
    const ax = this.faceX, ad = this.faceD, bx = this.beforeX, bd = this.beforeD;
    const u = ax[i] + fx*(ax[i+1]-ax[i]), v = ad[i] + fd*(ad[i+SIDE]-ad[i]);
    const oldU = bx[i] + fx*(bx[i+1]-bx[i]), oldV = bd[i] + fd*(bd[i+SIDE]-bd[i]);
    this.velocityX[id] = u + .56*(this.velocityX[id]-oldU);
    this.velocityD[id] = v + .56*(this.velocityD[id]-oldV);
  }
}


// Density and pressure are shared per pixel. Each monster keeps its own collision, HP and impulse.
export class FloodHorde {
  private readonly counts: Uint32Array;
  private readonly fluid: FloodFluid;
  private readonly kickX: Float32Array;
  private readonly kickD: Float32Array;
  private readonly drift: Float32Array;
  // 마지막 목록은 지도 바깥으로 밀려난 개체용이다. 입장 대기열은 별도로 둔다.
  private readonly head: Int32Array;
  private readonly next: Int32Array;
  private readonly cells: Int32Array;

  /** 맵 밖에서 들어갈 차례를 기다리는 마리(앞에서부터) */
  private readonly queue: Monster[] = [];
  private queueHead = 0;
  private seed = 1;

  constructor(private readonly monsters: readonly Monster[], readonly grid: FloodGrid) {
    const n = monsters.length;
    this.counts = new Uint32Array(grid.hp.length);
    this.head = new Int32Array(grid.hp.length + 1);
    this.fluid = new FloodFluid(n, grid.hp.length);
    this.kickX = new Float32Array(n);
    this.kickD = new Float32Array(n);
    this.drift = Float32Array.from(monsters, m => Math.sin(49.71*m.id)*.065);
    this.next = new Int32Array(n);
    this.cells = new Int32Array(n);
    this.reindex();
    // 처음 자리에 몸이 다 들어가지 않으면 넘치는 마리(뒷번호부터)는 맵 밖에 줄을 선다
    const tally = new Uint8Array(grid.hp.length);
    let over = false;
    for (const m of monsters) {
      const i = this.cells[m.id];
      // 이미 줄 서 있던 마리(같은 무리를 다시 맡았을 때)는 그 순서대로 이어 받는다
      if (m.alive && m.queued) { this.queue.push(m); continue; }
      if (!m.alive || m.boss || i < 0) continue;
      if (tally[i] < FLOOD_CAP) tally[i]++;
      else { this.park(m); over = true; }
    }
    if (over) this.reindex();
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private park(m: Monster) {
    m.queued = true;
    const w = this.grid.world((this.random() - .5) * WIDTH, this.grid.depth + 40);
    m.wx = w.wx; m.wy = w.wy;
    this.queue.push(m);
  }
  /** 매 박자마다 웅덩이 전체에 흩어 넣되, 한 칸에 한 마리만 들이고 이동할 한 자리는 남긴다. */
  private admit() {
    const g = this.grid, n = this.counts;
    const first = SIDE * Math.ceil(g.reservoir / CELL), area = g.hp.length - first;
    for (let k = 0; this.queueHead < this.queue.length && k < area; k++) {
      const m = this.queue[this.queueHead];
      if (!m.alive) { this.queueHead++; continue; }
      // 3600칸과 서로소인 보폭으로 한 바퀴에 모든 칸을 한 번씩 방문한다.
      const i = first + ((k + 1) * 137) % area;
      if (g.hp[i] || g.distance[i] >= INF || n[i] >= FLOOD_CAP - 1) continue;
      n[i]++;
      this.cells[m.id] = i;
      this.next[m.id] = this.head[i];
      this.head[i] = m.id;
      m.queued = false;
      const w = g.world(g.x(i) + (this.random() - .5) * CELL, g.d(i) + (this.random() - .5) * CELL);
      m.wx = w.wx; m.wy = w.wy;
      this.queueHead++;
    }
  }

  private reindex() {
    this.fluid.begin();
    this.head.fill(-1);
    this.counts.fill(0);
    const g = this.grid;
    for (const m of this.monsters) if (m.alive && !m.queued) {
      const i = g.index(g.cos*m.wx - g.sin*m.wy, g.sin*m.wx + g.cos*m.wy);
      this.cells[m.id] = i;
      const cell = i < 0 ? g.hp.length : i;
      this.next[m.id] = this.head[cell];
      this.head[cell] = m.id;
      if (i < 0) continue;
      this.counts[i]++;
      this.fluid.deposit(i,m.id);
    }
  }
  density(wx: number, wy: number) {
    const g = this.grid;
    return this.counts[g.index(g.cos*wx - g.sin*wy, g.sin*wx + g.cos*wy)] ?? 0;
  }
  nearby(wx: number, wy: number, radius: number, out: Monster[]) {
    const {x,d} = this.grid.local(wx,wy);
    const left = Math.max(0, Math.floor((x+HALF-radius)/CELL)), right = Math.min(SIDE-1,(x+HALF+radius)/CELL);
    out.length = 0;
    for (let r = Math.max(0, Math.floor((d-radius)/CELL)); r <= Math.min(this.grid.rows-1,(d+radius)/CELL); r++)
      for (let c = left; c <= right; c++)
        for (let j = this.head[r*SIDE+c]; j >= 0; j = this.next[j]) out.push(this.monsters[j]);
    return out;
  }
  private readonly pushed: Monster[] = [];
  private impulse(x: number, y: number, radius: number, speed: number, home: boolean, blocked?: (m: Monster) => boolean) {
    for (const m of this.nearby(x,y,radius,this.pushed)) {
      if (!m.alive || m.boss) continue;
      const r = Math.hypot(m.wx-x, m.wy-y);
      if (r >= radius || blocked?.(m)) continue;
      const v = this.grid.local(home ? m.wx : m.wx-x, home ? m.wy : m.wy-y);
      const k = speed * (1 - r/radius) / Math.max(.01, Math.hypot(v.x,v.d));
      this.kickX[m.id] += k*v.x;
      this.kickD[m.id] += k*v.d;
    }
  }
  shove(x: number, y: number, r: number, speed: number, blocked?: (m: Monster) => boolean) {
    this.impulse(x,y,r,speed,true,blocked);
  }
  knock(x: number, y: number, r: number, speed: number, blocked?: (m: Monster) => boolean) {
    this.impulse(x,y,r*1.4,speed,false,blocked);
  }
  /** One monster is pushed about `metres` away from (fromX, fromY). The kick fades by exp(-3.5 dt), so speed = 3.5 × metres. Bosses don't move; step() keeps it out of walls. */
  push(m: Monster, fromX: number, fromY: number, metres: number) {
    if (!m.alive || m.boss || m.queued || !(metres > 0)) return;
    const v = this.grid.local(m.wx-fromX, m.wy-fromY), len = Math.hypot(v.x, v.d);
    if (len < 1e-6) return;
    const k = 3.5 * metres / len;
    this.kickX[m.id] += k*v.x;
    this.kickD[m.id] += k*v.d;
  }

  /** 한 칸에서 함께 막힌 앞줄이 향할 빈 이웃. 벽 모서리와 끊긴 길은 건너지 않는다. */
  private detour(i: number): number {
    const { hp, distance } = this.grid, n = this.counts;
    let best = -1, score = -Infinity;
    for (let k = 0; k < 8; k++) {
      const j = i + directions[k];
      if (j < 0 || j >= hp.length || hp[j] || n[j] >= FLOOD_CAP || distance[j] > distance[i] + 6) continue;
      if (k >= 4 && (hp[i+dx[k]] || hp[i+dy[k]*SIDE])) continue;
      const value = (distance[i] - distance[j]) * (k < 4 ? 1 : .71) - n[j] * 3;
      if (value > score) { score = value; best = j; }
    }
    return best;
  }

  step(dt: number, time: number, speedOf: (m: Monster) => number) {
    const g = this.grid, n = this.counts, hp = g.hp;
    g.refresh(dt, n);
    g.tick++;
    const flow = this.fluid;
    flow.project(g,n,time);
    const fade = Math.exp(-3.5*dt);
    const ok = (index: number) => index >= 0 && !hp[index];
    const room = (from: number, to: number) => to < 0 || to === from || n[to] < FLOOD_CAP;
    const move = (id: number, from: number, to: number) => {
      if (to === from) return;
      if (from >= 0) n[from]--;
      if (to >= 0) n[to]++;
      this.cells[id] = to;
    };
    // 앞줄부터 처리해야 같은 박자에 방금 비워진 칸을 뒤줄이 채울 수 있다.
    // 연결 목록은 박자가 끝날 때만 갱신하므로 한 마리는 한 번만 움직인다.
    for (let rank = 0; rank <= hp.length; rank++) {
      const cell = rank === hp.length ? hp.length : g.order[rank];
      // 한 칸의 우회 방향을 공유하되 그곳이 차면 다시 찾는다.
      let bypass: number | undefined;
      for (let id = this.head[cell]; id >= 0; id = this.next[id]) {
        const m = this.monsters[id];
        if (!m.alive || m.frozen) continue;
        const i = this.cells[id];
        const x = g.cos*m.wx - g.sin*m.wy, d = g.sin*m.wx + g.cos*m.wy;
        // 먼 곳의 무리가 입구를 빠르게 밀고 들어오되, 방어선에 닿으면 본래 걸음으로 돌아온다.
        const rush = m.boss ? 0 : Math.min(1, Math.max(0, (d - 70) / 42));
        const travel = speedOf(m)*dt * (1 + .35*rush);
        if (m.boss || x*x+d*d < 25*25 || i < 0) {
          // 집 앞 빈터(벽이 없다)와 하늘은 곧게 다가온다. 폭발에 밀린 힘은 여기서도 받는다(우두머리 제외).
          const k = Math.max(0, 1 - travel / Math.max(.001, Math.sqrt(x*x+d*d)));
          let nx = x*k, nd = d*k;
          if (!m.boss) {
            nx += dt*this.kickX[id]; nd += dt*this.kickD[id];
            this.kickX[id] *= fade; this.kickD[id] *= fade;
            if (!ok(g.index(nx, nd))) { nx = x*k; nd = d*k; }
          }
          // 앞 칸이 꽉 차 있으면 비스듬히 옆 칸으로 비켜 가고, 거기도 차 있으면 제자리에서 기다린다
          if (!room(i, g.index(nx, nd))) {
            const sx = nx - x, sd = nd - d;
            let found = false;
            for (const turn of SIDESTEP) {
              const c = Math.cos(turn), s = Math.sin(turn);
              const tx = x + c*sx - s*sd, td = d + s*sx + c*sd, t = g.index(tx, td);
              if (ok(t) && room(i, t)) { nx = tx; nd = td; found = true; break; }
            }
            if (!found) { nx = x; nd = d; }
          }
          move(id, i, g.index(nx, nd));
          m.wx = g.cos*nx + g.sin*nd;
          m.wy = g.cos*nd - g.sin*nx;
          continue;
        }
        flow.sample(id,i,(x+HALF)/CELL-i%SIDE,d/CELL-Math.floor(i/SIDE));
        const jitter = this.drift[id];
        // 유체는 굽이와 옆 흐름을 살리되, 소용돌이 안에서도 집 쪽 추진력은 남긴다.
        const ux = g.ux[i], ud = g.ud[i];
        let u = .68*flow.velocityX[id] + .32*ux + jitter*ud;
        let v = .68*flow.velocityD[id] + .32*ud - jitter*ux;
        const boost = Math.max(0, .85 - (u*ux + v*ud));
        u += ux*boost;
        v += ud*boost;
        const k = travel / Math.max(1,Math.sqrt(u*u+v*v)/1.65);
        let a = k*u + dt*this.kickX[id], b = k*v + dt*this.kickD[id];
        this.kickX[id] *= fade; this.kickD[id] *= fade;
        // Axis sweeps stop even stacked blasts at a single intact cell.
        const max = Math.max(Math.abs(a),Math.abs(b));
        if (max > CELL*.9) { a *= CELL*.9/max; b *= CELL*.9/max; }
        const xx = x+a, dd = d+b;
        let nx = ok(g.index(xx,d)) ? xx : x;
        let nd = ok(g.index(x,dd)) && ok(g.index(nx,dd)) ? dd : d;
        // 꽉 찬 칸으로는 들어가지 않는다: 한 축이라도 비었으면 그쪽으로, 아니면 제자리에서 기다린다
        if (!room(i, g.index(nx, nd))) {
          if (room(i, g.index(nx, d))) nd = d;
          else if (room(i, g.index(x, nd))) nx = x;
          else { nx = x; nd = d; }
        }
        // 막힌 앞줄에서는 대각선으로 벽 모서리를 가로지르지 않는 빈 칸을 찾는다.
        if ((nx-x)**2 + (nd-d)**2 < .16*travel*travel && g.distance[i] < INF) {
          if (bypass === undefined || (bypass >= 0 && n[bypass] >= FLOOD_CAP)) {
            bypass = this.detour(i);
          }
          if (bypass >= 0) {
            const sx = g.x(bypass)-x, sd = g.d(bypass)-d;
            const step = Math.min(1, travel / Math.max(.001, Math.sqrt(sx*sx + sd*sd)));
            nx = x + sx * step; nd = d + sd * step;
            if (!room(i, g.index(nx,nd))) { nx = x; nd = d; }
          }
        }
        move(id, i, g.index(nx, nd));
        flow.velocityX[id] = (nx-x)/Math.max(.01,travel);
        flow.velocityD[id] = (nd-d)/Math.max(.01,travel);
        m.wx = g.cos*nx + g.sin*nd;
        m.wy = g.cos*nd - g.sin*nx;
      }
    }
    this.reindex();
    this.admit();
  }
}
