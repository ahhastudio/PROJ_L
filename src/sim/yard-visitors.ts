import { fieldGold, peacefulAt, toLocal } from './field';
import type { Population, PopulationSave, WorldPoint } from './population';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import type { GameData, Monster } from './types';

export type VisitorPose = 'walk' | 'wait' | 'sit' | 'chat' | 'taunt' | 'sleep' | 'startle' | 'flee';
export interface Visitor {
  monster: Monster;
  pose: VisitorPose;
  phase: number;
  yaw: number;
  speed: number;
  hop: number;
  alertTime: number;
}

interface Guest extends Visitor {
  troop: number;
  angle: number;
  home: number;
  range: number;
  /** 차선 중심선에서 옆으로 떨어진 거리(m). 대열 안의 자리. */
  lateral: number;
  /** 무리 맨 앞줄에서 이 자리까지의 거리(줄 간격 + 흔들림). */
  rank: number;
  /** 자리 이동 중에도 옆으로 순간이동하지 않게 목표 좌표를 분리한다. */
  targetX: number;
  pace: number;
  march: number;
  mood: number;
  escapeSpeed: number;
  alert: boolean;
  napDelay: number;
  wander: number;
}

/** 같은 차선에 줄 서는 한 무리. 먼저 온 무리가 앞에 선다. */
interface Troop { lane: number; serial: number; size: number; live: number }
interface Lane { angle: number; front: number; depth: number; weight: number }
interface Obstacle { wx: number; wy: number; radius: number }

const MOODS = ['taunt', 'sleep', 'wait', 'sit', 'walk', 'wait'] as const;
/** 저장과 렌더링에서 방문자 자리를 묶는 단위. 무리 수와 무관하다. */
export const MEMBERS = 30;
// 가로 네 줄 대열의 폭은 약 3.2m로, 기본 검기 폭 4m 안에 들어간다.
const ROW = 4, GAP_X = 1.05, GAP_Y = 1.25;
const JUMP = .28;
const ESCAPE_END = JUMP + 1.25;
/** 놀라 달아나는 한계 거리. */
export const ARRIVAL_RANGE = 78;
/** 이 거리 안의 들판 무리만 마당으로 걸어온다. 증원 무리는 포탈에서 이 안까지 내려온다. */
export const RECRUIT_RANGE = 260;
const FIRST_TROOPS = 10;
// 시작 정면(방위 0)에 무리가 겹겹이 서고, 옆으로 갈수록 듬성해진다.
const LANE_PLAN: [angle: number, depth: number, weight: number][] = [
  [0, 4, 6], [-.3, 3, 4], [.3, 3, 4], [-.62, 2, 2.5], [.6, 2, 2.5],
  [-.95, 2, 1.6], [.92, 1, 1.4], [-1.3, 1, 1], [1.27, 2, 1], [-1.66, 1, .7], [1.62, 1, .7], [-2.02, 1, .5], [2.05, 1, .5],
];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * 마당 무리는 들판 개체 번호를 그대로 쓴다. 습격과 일시정지 동안에는 움직이지 않는다.
 * 새 무리는 들판에 실제로 있던 자리에서 걸어오므로 집 앞에서 갑자기 생기지 않는다.
 */
export class YardVisitors {
  /** 자리 i는 무리 ⌊i / MEMBERS⌋의 (i mod MEMBERS)번째 자리다. 빈 자리는 죽은 몬스터로 둔다. */
  readonly guests: Guest[] = [];
  readonly troops: (Troop | null)[] = [];
  private readonly lanes: Lane[] = [];
  private napTime = 0;
  private time = 0;
  private serial = 0;
  private nextArrival: number;
  private readonly rng = new Rng(827);
  private readonly point: WorldPoint = { id: 0, wx: 0, wy: 0 };

  constructor(private readonly data: GameData, obstacles: Obstacle[] = [],
    private readonly population?: Population, saved?: PopulationSave) {
    const inner = data.balance.yardRadius + 2.6;
    const blocked = (a: number, from: number, to: number) => {
      for (const side of [-1, 1]) {
        const lat = side * (ROW * GAP_X / 2 + .2), u = Math.sin(a), v = Math.cos(a);
        if (peacefulAt(wrap(a + lat / from), data)) return true;
        for (const o of obstacles) {
          // 대열 가장자리 선이 장애물과 만나면 그 차선은 막힌 것으로 본다.
          const along = Math.max(from, Math.min(to, u * o.wx + v * o.wy));
          const px = along * u + lat * v, py = along * v - lat * u;
          if ((px - o.wx) ** 2 + (py - o.wy) ** 2 < (o.radius + .7) ** 2) return true;
        }
      }
      return false;
    };
    for (const [angle, depth, weight] of LANE_PLAN) {
      // 막혔으면 조금 비켜 보고, 그래도 막히면 그 차선을 쓰지 않는다.
      // 줄이 다 찼을 때의 맨 뒤까지만 비어 있으면 된다. 더 먼 장애물은 걸어오며 비켜 간다.
      const a = [0, .07, -.07, .14, -.14].map(d => angle + d).find(x => !blocked(x, inner, inner + depth * 9 + 4));
      if (a !== undefined) this.lanes.push({ angle: a, front: inner + this.rng.range(0, 1.4), depth, weight });
    }

    this.nextArrival = this.rng.range(2, 4);
    if (saved?.yard?.length) this.restore(saved);
    else this.opening();
  }

  private grow(): number {
    const index = this.troops.length;
    this.troops.push(null);
    for (let i = 0; i < MEMBERS; i++) this.guests.push(this.empty(this.guests.length));
    return index;
  }

  private empty(slot: number): Guest {
    return {
      monster: this.placeholder(slot), troop: Math.floor(slot / MEMBERS), angle: 0, home: 0, range: 0, lateral: 0, targetX: 0, rank: 0,
      pace: 1, march: 3, pose: 'wait', phase: 0, yaw: 0, hop: 0, speed: 0, mood: 0, napDelay: 0,
      escapeSpeed: 5, alert: false, alertTime: 0, wander: 0,
    };
  }

  private placeholder(slot: number): Monster {
    const def = this.data.monsters.goblin;
    return {
      key: 'visitor:' + slot, id: 0, type: 'goblin', visitor: true, wx: 0, wy: 0, x: 0, d: 0, hp: 0, maxHp: 1, gold: 0,
      height: def.height, radius: def.radius, demonic: def.demonic, blocksRoad: false, alive: false, burned: false,
    };
  }

  get count(): number { return this.guests.reduce((n, g) => n + (g.monster.alive ? 1 : 0), 0); }

  /** 새 게임: 정면에 여러 무리가 겹쳐 서 있고, 나머지도 이미 도착해 있다. */
  private opening(): void {
    const order = [0, 0, 0, 1, 2, 1, 2, 3, 4, 0];
    for (let n = 0; n < FIRST_TROOPS; n++) {
      const lane = n < order.length && order[n] < this.lanes.length ? order[n] : this.pickLane();
      if (lane < 0 || this.troops.filter(t => t?.lane === lane).length >= this.lanes[lane].depth) continue;
      this.recruit(lane, true);
    }
  }

  /** 차선 앞쪽은 개별 동작을 하는 손님이다. 뒤에 쌓인 무리는 들판 인덱스에 그대로 남아
   * 공격·습격·히트맵에 계속 참여한다. 무리 하나가 자리를 독점하지 않게 생존 수로 센다. */
  private queued(lane: number): number {
    return this.troops.reduce((n, t) => n + (t?.lane === lane ? t.live : 0), 0);
  }

  private free(lane: number): number {
    const rows = Math.floor((ARRIVAL_RANGE - this.lanes[lane].front) / GAP_Y);
    return rows * ROW - this.queued(lane);
  }

  private pickLane(skip?: Set<number>): number {
    let best = Infinity, pick = -1;
    for (const [i, l] of this.lanes.entries()) {
      if (skip?.has(i) || this.free(i) <= 0) continue;
      // 빈 차선을 우선 채우고, 정면의 대열은 조금 더 두껍게 유지한다.
      const score = (this.queued(i) + this.rng.range(0, MEMBERS)) / (l.weight + 1);
      if (score < best) { best = score; pick = i; }
    }
    return pick;
  }

  private recruit(lane: number, arrived: boolean): boolean {
    const { angle } = this.lanes[lane];
    const want = Math.min(this.free(lane), this.rng.int(12, 28));
    if (want <= 0) return false;
    const ids: (number | undefined)[] = this.population
      ? this.population.recruit(angle, want, RECRUIT_RANGE) : new Array(want).fill(undefined);
    if (!ids.length) return false;
    // 살아 있는 개체·공격의 참조는 건드리지 않고, 비어 있는 같은 차선 자리부터 쓴다.
    let at = this.queued(lane);
    const fallback = arrived ? this.lanes[lane].front + this.rng.range(3, 9) : this.rng.range(56, ARRIVAL_RANGE);
    let cursor = 0;
    while (cursor < ids.length) {
      let slot = arrived ? -1 : this.troops.findIndex(t => t?.lane === lane && t.live < MEMBERS);
      if (slot < 0) slot = this.troops.indexOf(null);
      if (slot < 0) slot = this.grow();
      const troop = this.troops[slot] ??= { lane, serial: this.serial++, size: 0, live: 0 };
      for (let m = 0; m < MEMBERS && cursor < ids.length; m++) {
        const index = slot * MEMBERS + m, g = this.guests[index];
        if (g.monster.alive) continue;
        const id = ids[cursor++];
        this.place(g, lane, at++);
        let range = Math.max(g.home + 1, fallback + g.rank), drift = 0;
        if (id !== undefined && !arrived) {
          const p = this.population!.position(id, this.point);
          const u = Math.sin(angle), v = Math.cos(angle);
          range = p.wx * u + p.wy * v;
          drift = p.wx * v - p.wy * u - g.lateral;
        }
        this.arrive(g, index, range, drift, id);
        troop.size = Math.max(troop.size, m + 1);
        troop.live++;
      }
    }
    return true;
  }

  private place(g: Guest, lane: number, member: number): void {
    g.angle = this.lanes[lane].angle;
    g.lateral = g.targetX = (member % ROW - (ROW - 1) / 2) * GAP_X + this.rng.range(-.18, .18);
    g.rank = Math.floor(member / ROW) * GAP_Y + this.rng.range(-.2, .2);
    g.home = this.lanes[lane].front + g.rank;
  }

  private arrive(g: Guest, slot: number, range: number, drift: number, id: number | undefined): void {
    g.range = range;
    g.lateral += drift;
    g.monster = this.spawn(slot, range, g.angle, id);
    g.pace = this.rng.range(.8, 1.25);
    g.march = this.rng.range(2.6, 3.4);
    g.phase = this.rng.range(0, 5);
    g.mood = this.rng.int(0, MOODS.length - 1);
    g.napDelay = this.rng.range(.4, 14);
    g.escapeSpeed = this.rng.range(4.8, 6.2);
    g.pose = 'walk';
    g.alert = false;
    g.alertTime = g.wander = g.speed = g.hop = 0;
    g.yaw = g.angle + Math.PI;
    this.locate(g);
  }

  private restore(saved: PopulationSave): void {
    const lanes = saved.troops;
    const legacy = !Array.isArray(lanes);
    for (let t = 0; t * MEMBERS < saved.yard.length; t++) {
      this.grow();
      const entry = legacy ? undefined : lanes![t];
      const members: [number, number][] = [];
      for (let m = 0; m < MEMBERS; m++) {
        const e = saved.yard[t * MEMBERS + m];
        if (Array.isArray(e) && Number.isFinite(e[1]) && (!this.population || this.population.alive(e[0]))) members.push(e);
        else members.push([-1, 0]);
      }
      const size = members.reduce((n, e, i) => (e[0] >= 0 ? i + 1 : n), 0);
      if (!size) continue;
      // 예전 저장은 두 마리씩 흩어져 있었다. 정면부터 차례로 차선에 세운다.
      let lane = legacy ? [0, 1, 2, 0][t] ?? this.pickLane() : entry?.[0];
      if (lane === undefined || !Number.isInteger(lane) || lane < 0 || lane >= this.lanes.length) lane = this.pickLane();
      if (lane < 0) continue;
      const troop: Troop = { lane, serial: legacy ? t : Math.max(0, Math.floor(entry?.[1] ?? t)), size, live: members.filter(e => e[0] >= 0).length };
      this.troops[t] = troop;
      this.serial = Math.max(this.serial, troop.serial + 1);
    }
    for (const [t, troop] of this.troops.entries()) {
      if (!troop) continue;
      let at = this.troops.reduce((n, other) =>
        n + (other?.lane === troop.lane && other.serial < troop.serial ? other.live : 0), 0);
      for (let m = 0; m < troop.size; m++) {
        const slot = t * MEMBERS + m, e = saved.yard[slot] as [number, number];
        const g = this.guests[slot];
        if (!Array.isArray(e) || e[0] < 0 || !Number.isFinite(e[1]) || (this.population && !this.population.alive(e[0]))) continue;
        this.place(g, troop.lane, at++);
        this.arrive(g, slot, Math.max(g.home, Math.min(RECRUIT_RANGE, e[1])), 0, this.population ? e[0] : undefined);
        g.pose = g.range > g.home + .5 ? 'walk' : 'wait';
      }
    }
  }

  private spawn(slot: number, r: number, angle: number, worldId: number | undefined): Monster {
    const { balance } = this.data;
    const m = this.placeholder(slot);
    // 증원 출신은 늑대·거미·해골이 섞여 있다. 종의 체력·골드·속성은 기존 데이터를 쓴다.
    const type = worldId !== undefined && this.population ? this.population.species(worldId) : 'goblin';
    const def = this.data.monsters[type] ?? this.data.monsters.goblin;
    Object.assign(m, { type, height: def.height, radius: def.radius, demonic: def.demonic });
    // 체력과 골드는 마당 경계 78m 기준으로 모두 같다. 포탈(9,630m)의 체력을 들고 오지 않고,
    // 어디서 걸어왔든, 저장을 다시 읽어도 값이 같다(20m와의 차이는 5% 남짓).
    const at = ARRIVAL_RANGE;
    m.hp = m.maxHp = monsterHp(type, at, this.data) * balance.field.hp;
    m.gold = monsterGold(type, at, this.data) * fieldGold(at, balance);
    m.wx = r * Math.sin(angle);
    m.wy = r * Math.cos(angle);
    m.alive = !this.population || worldId !== undefined;
    if (this.population) {
      m.worldId = worldId;
      m.population = this.population;
    }
    return m;
  }

  /** 차선 좌표 → 세계 좌표. 출발 때의 옆 차이는 집에 가까워질수록 줄어든다. */
  private locate(g: Guest): void {
    const lat = g.lateral;
    const u = Math.sin(g.angle), v = Math.cos(g.angle);
    g.monster.wx = u * g.range + v * lat;
    g.monster.wy = v * g.range - u * lat;
  }

  private alert(g: Guest, x: number, y: number, bearing: number): void {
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

  /** 놀란 뒤에는 조준이 풀려도 장애물이 없는 진입 경로를 거슬러 달린다. */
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

  /** 피해를 입은 차선만 재정렬한다. 여러 무리에 한 마리씩 남아도 네 마리씩 한 줄을 채운다. */
  private regroup(): void {
    let changed = 0;
    for (let t = 0; t < this.troops.length; t++) {
      const troop = this.troops[t];
      if (!troop) continue;
      let live = 0;
      for (let m = 0; m < troop.size; m++) if (this.guests[t * MEMBERS + m].monster.alive) live++;
      if (live === troop.live) continue;
      changed |= 1 << troop.lane;
      troop.live = live;
      if (!live) this.troops[t] = null;
    }
    for (let lane = 0; changed; lane++, changed >>>= 1) {
      if (!(changed & 1)) continue;
      const line = this.guests.filter(g => g.monster.alive && this.troops[g.troop]?.lane === lane);
      line.sort((a,b) => a.home - b.home || a.lateral - b.lateral);
      for (let i = 0; i < line.length; i++) {
        const g = line[i];
        g.targetX = (i % ROW - (ROW - 1) / 2) * GAP_X;
        g.rank = Math.floor(i / ROW) * GAP_Y;
        g.home = this.lanes[lane].front + g.rank;
      }
    }
  }

  step(dt: number, x: number, y: number, bearing: number, charging: boolean, loafing: boolean): void {
    if (!(dt > 0)) return;
    this.time += dt;
    this.napTime = loafing ? this.napTime + dt : 0;
    this.regroup();
    this.nextArrival -= dt;
    if (this.nextArrival <= 0) {
      // 빈 자리가 있으면 몇 초마다 한 무리씩 들판에서 걸어온다. 들판에 남은 무리가 없으면 오지 않는다.
      // 한 방면에 공급이 끊겨도 남은 방면의 증원을 다음 주기로 미루지 않는다.
      const tried = new Set<number>();
      let came = false;
      for (;;) {
        const lane = this.pickLane(tried);
        if (lane < 0) break;
        if (this.recruit(lane, false)) { came = true; break; }
        tried.add(lane);
      }
      this.nextArrival = came ? this.rng.range(4, 8) : 2;
    }
    for (const [i, g] of this.guests.entries()) {
      if (!g.monster.alive) continue;
      g.phase += dt;
      g.hop = 0;
      g.speed = 0;
      const m = g.monster;
      if (charging) this.alert(g, x, y, bearing);
      else g.alert = false;
      if (g.pose === 'startle' || g.pose === 'flee') {
        this.escape(g, dt);
        continue;
      }
      const forward = g.range - g.home, across = g.lateral - g.targetX;
      let yaw = g.angle;
      if (g.alert) {
        g.pose = 'wait';
        yaw = Math.atan2(m.wx - x, m.wy - y);
      } else if (g.wander > 0) {
        g.pose = 'walk';
        g.speed = g.pace;
        yaw += Math.PI;
        g.range += Math.min(dt, g.wander) * g.speed;
        g.wander = Math.max(0, g.wander - dt);
      } else if (Math.abs(forward) > .01 || Math.abs(across) > .01) {
        g.pose = 'walk';
        const d = Math.hypot(forward, across);
        g.speed = d > 12 ? g.march : g.pace;
        const k = Math.min(1, g.speed * dt / d);
        g.range -= forward * k;
        g.lateral -= across * k;
        yaw += Math.atan2(across, forward);
      } else {
        g.range = g.home;
        const mate = this.guests[i ^ 1];
        const talking = (this.time + (i >> 1) * 3) % 19 < 5 && mate.monster.alive && mate.range <= mate.home + .01
          && !mate.alert && this.napTime < Math.min(g.napDelay, mate.napDelay);
        if (talking) {
          g.pose = 'chat';
          yaw = Math.atan2(m.wx - mate.monster.wx, m.wy - mate.monster.wy);
          g.hop = .08 * Math.max(0, Math.sin(this.time * 5) * (i % 2 ? 1 : -1));
        } else {
          g.pose = this.napTime >= g.napDelay && i % 3 !== 0 ? 'sleep'
            : MOODS[(g.mood + Math.floor(g.phase / 7)) % MOODS.length];
          if (g.pose === 'sleep') yaw += i % 2 ? 1.1 : -1.1;
          if (g.pose === 'walk') {
            g.wander = 1.3;
            yaw += Math.PI;
          }
        }
      }
      g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * (1 - Math.exp(-dt * 11));
      this.locate(g);
    }
  }

  /**
   * 잠결 조준: 조준선(폭 5m, 80m) 안에 고블린이 세 마리도 없으면 가장 큰 무리 쪽 방위를 돌려준다.
   * 맞을 무리가 있으면 그대로 둔다(undefined). 주인공의 조준 자체는 바꾸지 않는다.
   */
  aimFor(x: number, y: number, bearing: number): number | undefined {
    let inLine = 0;
    for (const g of this.guests) {
      if (!g.monster.alive) continue;
      const l = toLocal(g.monster.wx, g.monster.wy, x, y, bearing);
      if (l.d > 0 && l.d < 80 && Math.abs(l.x) < 2.5 && ++inLine >= 3) return undefined;
    }
    let best = 0, out: number | undefined;
    for (const [t, troop] of this.troops.entries()) {
      if (!troop) continue;
      let n = 0, sx = 0, sy = 0;
      for (let m = 0; m < troop.size; m++) {
        const g = this.guests[t * MEMBERS + m];
        if (!g.monster.alive || g.range > 90) continue;
        n++; sx += g.monster.wx; sy += g.monster.wy;
      }
      if (n > best) { best = n; out = Math.atan2(sx / n - x, sy / n - y); }
    }
    return out;
  }

  /** 저장용 무리 정보: [차선, 도착 순번]. 빈 자리는 [-1, 0]. */
  saveTroops(): [number, number][] {
    return this.troops.map(t => t ? [t.lane, t.serial] : [-1, 0]);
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
