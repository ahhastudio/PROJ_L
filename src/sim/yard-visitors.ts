import { peacefulAt, toLocal } from './field';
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
}

interface Obstacle { wx: number; wy: number; radius: number }
interface Spot { angle: number; r: number }

const MOODS = ['taunt', 'sleep', 'wait', 'sit', 'walk', 'wait'] as const;
/** 저장과 렌더링에서 방문자 자리를 묶는 단위. */
export const MEMBERS = 30;
const JUMP = .28;
const ESCAPE_END = JUMP + 1.25;
/** 놀라 달아나는 한계 거리이자 자리를 잡는 가장 먼 거리. */
export const ARRIVAL_RANGE = 78;
/** 이 거리 안의 들판 무리만 마당으로 걸어온다. 증원 무리는 포탈에서 이 안까지 내려온다. */
export const RECRUIT_RANGE = 260;
/** 손님 자리끼리 떨어진 거리 */
const SPACING = 1.05;
const FIRST_GUESTS = 90, MAX_GUESTS = 1500;
/** 새 게임의 첫 손님은 이 거리 밖에만 선다. 집 앞은 비어 있고, 그 뒤로 한두 마리씩 걸어와 채운다. */
const OPENING_FROM = 52;
// 자리를 고르는 방위: 시작 정면(방위 0)에 많이, 옆으로 갈수록 듬성하게. 사이사이도 고르게 메운다.
const HEADING: [angle: number, weight: number][] = [
  [0, 6], [-.3, 4], [.3, 4], [-.62, 2.5], [.6, 2.5], [-.95, 1.6], [.92, 1.4], [-1.3, 1], [1.27, 1], [-1.66, .7], [1.62, .7], [-2.02, .5], [2.05, .5],
];
const HEADING_TOTAL = HEADING.reduce((n, h) => n + h[1], 0);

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

  constructor(private readonly data: GameData, private readonly obstacles: Obstacle[] = [],
    private readonly population?: Population, saved?: PopulationSave) {
    this.inner = data.balance.yardRadius + 2.6;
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

  private bearing(): number {
    let pick = this.rng.range(0, HEADING_TOTAL);
    for (const [angle, weight] of HEADING) {
      if ((pick -= weight) <= 0) return angle + this.rng.range(-.2, .2) + this.rng.range(-.2, .2);
    }
    return 0;
  }

  /** 그 자리에 설 수 있나: 평화 지대·큰 소품·다른 손님의 자리와 겹치지 않는다. */
  private fits(angle: number, r: number, self?: Guest): boolean {
    if (peacefulAt(wrap(angle), this.data)) return false;
    const x = r * Math.sin(angle), y = r * Math.cos(angle);
    for (const o of this.obstacles) if ((x - o.wx) ** 2 + (y - o.wy) ** 2 < (o.radius + .7) ** 2) return false;
    for (const g of this.guests) {
      if (g === self || !g.monster.alive) continue;
      const hx = g.home * Math.sin(g.angle) - x, hy = g.home * Math.cos(g.angle) - y;
      if (hx * hx + hy * hy < SPACING * SPACING) return false;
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
  private spot(near?: Spot): Spot | undefined {
    let best: Spot | undefined;
    for (let k = 0; k < 14; k++) {
      const r = near ? Math.max(this.inner, near.r + this.rng.range(-1.6, 1.6))
        : this.inner + this.rng.range(0, 1.4) + this.rng.range(0, ARRIVAL_RANGE - 2 - this.inner);
      const angle = near ? near.angle + this.rng.range(-2, 2) / r : this.bearing();
      if ((best && r >= best.r) || !this.fits(angle, r)) continue;
      best = { angle, r };
    }
    return best;
  }

  /** 새 게임의 첫 자리: 가까운 곳을 고르지 않고 OPENING_FROM 바깥에 넓이대로 고르게 흩는다. */
  private openingSpot(): Spot | undefined {
    const far = ARRIVAL_RANGE - 2;
    for (let k = 0; k < 14; k++) {
      const r = Math.sqrt(this.rng.range(OPENING_FROM ** 2, far ** 2)), angle = this.bearing();
      if (this.fits(angle, r)) return { angle, r };
    }
    return undefined;
  }

  /** 새 게임: 집에서 떨어진 바깥쪽에 드문드문 와 있다. */
  private opening(): void {
    for (let miss = 0; this.count < FIRST_GUESTS && miss < 20;) if (this.recruit(true) === 0) miss++;
  }

  /** 자리 하나를 고르고, 그 방위의 들판 무리에서 한두 마리가 나와 저마다 그 둘레로 온다. 데려온 수를 돌려준다. */
  private recruit(arrived: boolean): number {
    const first = arrived ? this.openingSpot() : this.spot();
    if (!first) return 0;
    const roll = this.rng.next(), want = roll < .55 ? 1 : roll < .85 ? 2 : 3;
    const ids: (number | undefined)[] = this.population
      ? this.population.recruit(first.angle, want, RECRUIT_RANGE) : new Array(want).fill(undefined);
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
      came++;
    }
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
    g.march = this.rng.range(2.1, 3.9);
    g.phase = this.rng.range(0, 5);
    g.mood = this.rng.int(0, MOODS.length - 1);
    g.napDelay = this.rng.range(.4, 14);
    g.escapeSpeed = this.rng.range(4.8, 6.2);
    g.weave = this.rng.range(0, Math.PI * 2);
    g.weaveWidth = this.rng.range(.4, 1.4);
    g.spread = this.rng.range(-1, 1) * this.rng.range(0, 3);
    // 한꺼번에 출발하지 않는다
    g.delay = range === undefined ? this.rng.range(0, 2.5) : 0;
    g.pose = 'walk';
    g.alert = false;
    g.alertTime = g.wander = g.speed = g.hop = 0;
    g.yaw = at.angle + Math.PI;
    this.locate(g);
  }

  private restore(saved: PopulationSave): void {
    // 예전 저장의 차선 자리는 쓰지 않는다. 같은 칸에, 저장된 거리만큼 떨어진 곳에서 새로 고른 자리로 온다.
    while (this.guests.length < saved.yard.length) this.grow();
    for (const [slot, e] of saved.yard.entries()) {
      if (!Array.isArray(e) || e[0] < 0 || !Number.isFinite(e[1]) || (this.population && !this.population.alive(e[0]))) continue;
      const at = this.spot();
      if (!at) break;
      this.add(slot, this.population ? e[0] : undefined, at, Math.max(at.r, Math.min(RECRUIT_RANGE, e[1])));
      const g = this.guests[slot];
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
    // 체력은 마당 경계 78m 기준으로 모두 같다. 포탈(9,630m)의 체력을 들고 오지 않고,
    // 어디서 걸어왔든, 저장을 다시 읽어도 값이 같다(20m와의 차이는 5% 남짓). 골드는 거리와 무관하게 종마다 고정이다.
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
      if (!g.monster.alive || g.alert || g.wander > 0 || g.pose === 'startle' || g.pose === 'flee'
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
    this.time += dt;
    this.napTime = loafing ? this.napTime + dt : 0;
    this.nextArrival -= dt;
    if (this.nextArrival <= 0) {
      // 한두 마리씩 쉬지 않고 들판에서 걸어온다. 그 방면 들판이 비었으면 잠깐 쉬었다가 다른 방위를 고른다.
      const came = this.count < MAX_GUESTS ? this.recruit(false) : 0;
      this.nextArrival = came > 0 ? this.rng.range(.25, .75) * came : 1;
    }
    this.nextShuffle -= dt;
    if (this.nextShuffle <= 0) {
      this.nextShuffle = this.rng.range(.3, .8);
      this.shuffle();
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
      const forward = g.range - g.home;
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
        g.speed = d > 12 ? g.march : g.pace;
        const k = Math.min(1, g.speed * dt / d);
        g.range -= forward * k;
        g.lateral -= across * k;
        yaw += Math.atan2(across, forward);
      } else {
        g.range = g.home;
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
    }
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
