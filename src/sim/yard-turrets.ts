// 마당의 포탑과 초소: 습격 물건이 마당에 서서 손님을 쏘고, 동료는 정해 준 자리를 지키며 쏜다.
// 수치는 습격과 같은 devices.ts. 자리는 습격 배치와 함께 raidLayouts.yard에 저장한다.
import { NO_DEVICE, clockSpec, fanSpec, pillowSpec, sprinklerSpec } from './devices';
import { classOf, copyOf, itemOf, ownedInstances } from './instances';
import { killMonster } from './projectiles';
import { bearingOff } from './yard-rails';
import type { SofaLine } from './yard-hazards';
import type { YardVisitors } from './yard-visitors';
import { CLASS_ORDER, type ClassId, type GameData, type ItemId, type Monster, type PartyStats, type Progress, type SimEvent } from './types';

const YARD_MAP = 'yard';
/** 포탑끼리 떨어지는 거리와 포탑의 몸통(m), 사람 어깨(m) */
const GAP = 2, BODY = .75, SHOULDER = .38;
/** 집 가운데에서 이만큼까지 붙는다(m): 포탑은 벽 바로 앞, 동료는 걸어 다닐 수 있는 데까지 */
const TURRET_WALL = 4.7, MATE_WALL = 6.3;
/** 처음 서는 자리 [방위 도, 집에서의 거리]. 남쪽은 평화로운 왕국이라 비워 둔다. */
/** 소파는 울타리 바로 밖에서 SOFA_FAR까지, 다른 소파와 떨어져 놓인다 */
const SOFA_NEAR = 3, SOFA_FAR = 32, SOFA_GAP = 5;
const FIRST: Record<string, [number[], number]> = { sofa: [[16, -58, 74], 20], fan: [[28, -72, 98], 12], clock: [[-18, 84, -108], 12.6], sprinkler: [[48, -50, 122], 10.5], pillow: [[150, -150, -128], 11] };

export interface Spot { x: number; y: number }
export interface Post extends Spot { facing: number }
export interface Solid extends Spot { r: number }
export interface Turret extends Spot { key: string; item: ItemId; copy: number; facing: number; wait: number; ring: number; rest: number; /** 선풍기가 쓰러질 때까지 노리는 손님 */ mark?: Monster | null }

export class YardTurrets {
  /** 피해를 적용한 직후의 대상과 충격 방향. 같은 손님이 판마다 다른 번호를 쓸 수 있다. */
  onStrike?: (m: Monster, bearing: number, share: number) => void;
  readonly turrets: Turret[] = [];
  /** 정해 준 자리. 있으면 돌아다니지 않고 거기 서서 쏜다 */
  readonly posts = new Map<ClassId, Post>();
  /** 마당에 놓인 물건. 사람도 포탑도 비켜 선다 */
  solids: readonly Solid[] = [];
  /** 베개가 떨어질 때까지 흐르는 시계(초) */
  time = 0;
  /** 울타리 밖에 놓은 소파(yard-visitors가 돌아간다) */
  sofas: readonly SofaLine[] = [];
  /** 소파의 길이(m): 레벨이 오르면 길어진다 */
  sofaLength = 6;
  private lobs: { x: number; y: number; t: number; total: number }[] = [];

  constructor(private readonly data: GameData, private readonly progress: () => Progress) {}

  private get saved() { return this.progress().raidLayouts[YARD_MAP]; }
  private get layout() { return this.progress().raidLayouts[YARD_MAP] ??= {}; }
  /** 한 번이라도 자리를 정했나(안내를 거둔다) */
  get everPlaced(): boolean { return Object.keys(this.saved ?? {}).length > 0; }

  /** 가진 포탑과 동료의 자리를 저장된 배치에 맞춘다. */
  sync(stats: PartyStats): void {
    this.posts.clear();
    for (const c of CLASS_ORDER) {
      const at = this.saved?.[c];
      if (at) this.posts.set(c, { ...this.rest(at[0], at[1]), facing: at[2] ?? Math.atan2(at[0], at[1]) });
    }
    const sofa = this.data.balance.raid.items.sofa, length = Math.floor(sofa.cells + sofa.cellsLevel * (Math.max(1, stats.items?.sofa ?? 0) - 1)) + 3;
    if (length !== this.sofaLength) { this.sofaLength = length; this.moved(); }
    const owned = ownedInstances(stats.items);
    if (owned.join() === this.turrets.map((t) => t.key).join()) return;
    const old = new Map(this.turrets.map((t) => [t.key, t]));
    this.turrets.length = 0;
    for (const key of owned) {
      const was = old.get(key);
      if (was) { this.turrets.push(was); continue; }
      const item = itemOf(key)!, copy = copyOf(key), [degs, r] = FIRST[item], a = degs[copy] * Math.PI / 180, at = this.saved?.[key];
      const x = at?.[0] ?? r * Math.sin(a), y = at?.[1] ?? r * Math.cos(a);
      this.turrets.push({ key, item, copy, ...this.rest(x, y, key), facing: at?.[2] ?? Math.atan2(x, y), wait: .5 + copy * .7, ring: -1, rest: 0 });
    }
    this.moved();
  }
  private moved(): void {
    this.sofas = this.turrets.filter((t) => t.item === 'sofa').map((t) => ({ x: t.x, y: t.y, along: t.facing + Math.PI / 2, half: this.sofaLength / 2 }));
  }

  /** 마당에 물건이 놓인 뒤: 겹친 포탑과 초소를 비켜 세운다. */
  settle(solids: readonly Solid[]): void {
    this.solids = solids;
    for (const t of this.turrets) Object.assign(t, this.rest(t.x, t.y, t.key));
    for (const p of this.posts.values()) Object.assign(p, this.rest(p.x, p.y));
    this.moved();
  }

  /** 물건 둘레로 미끄러져 비켜 간 자리 */
  slide(x: number, y: number, gear = true): Spot {
    const push = (s: Spot, r: number) => {
      const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy);
      if (d >= r) return;
      x = s.x + (d < 1e-6 ? r : dx * r / d);
      y = s.y + (d < 1e-6 ? 0 : dy * r / d);
    };
    for (const s of this.solids) push(s, s.r + SHOULDER);
    if (gear) for (const t of this.turrets) if (t.item !== 'sofa') push(t, BODY + SHOULDER);
    return { x, y };
  }

  /** 마당 안에서 집·물건·다른 포탑과 겹치지 않는 가장 가까운 자리. self: 옮기는 포탑(사람이면 없다) */
  rest(x: number, y: number, self?: string): Spot {
    if (self && itemOf(self) === 'sofa') return this.restSofa(x, y, self);
    const { yardRadius } = this.data.balance;
    for (let i = 0; i < 6; i++) {
      const wasX = x, wasY = y;
      ({ x, y } = this.slide(x, y, false));
      const r = Math.hypot(x, y), to = Math.max(self ? TURRET_WALL : MATE_WALL, Math.min(yardRadius - 1, r));
      x = r < 1e-6 ? 0 : x * to / r;
      y = r < 1e-6 ? to : y * to / r;
      for (const t of this.turrets) {
        if (t.key === self || t.item === 'sofa') continue;
        const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy), gap = self ? GAP : BODY + .5;
        if (d >= gap) continue;
        x = t.x + (d < 1e-6 ? gap : dx * gap / d);
        y = t.y + (d < 1e-6 ? 0 : dy * gap / d);
      }
      if (Math.hypot(x - wasX, y - wasY) < 1e-3) break;
    }
    return { x, y };
  }

  private restSofa(x: number, y: number, self: string): Spot {
    for (let i = 0; i < 4; i++) {
      const r = Math.hypot(x, y), to = Math.max(this.data.balance.yardRadius + SOFA_NEAR, Math.min(SOFA_FAR, r));
      x = r < 1e-6 ? 0 : x * to / r;
      y = r < 1e-6 ? to : y * to / r;
      for (const t of this.turrets) {
        const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy);
        if (t.item !== 'sofa' || t.key === self || d >= SOFA_GAP) continue;
        x = t.x + (d < 1e-6 ? SOFA_GAP : dx * SOFA_GAP / d);
        y = t.y + (d < 1e-6 ? 0 : dy * SOFA_GAP / d);
      }
    }
    return { x, y };
  }

  /** 포탑을 옮기거나 동료에게 자리를 정해 준다. */
  place(key: string, x: number, y: number): void {
    const c = classOf(key), t = this.turrets.find((g) => g.key === key), at = this.rest(x, y, t && key);
    if (c) {
      const facing = this.saved?.[c]?.[2];
      this.posts.set(c, { ...at, facing: facing ?? Math.atan2(at.x, at.y) });
      this.layout[c] = facing === undefined ? [at.x, at.y] : [at.x, at.y, facing];
      return;
    }
    if (!t) return;
    // 돌려 놓은 적이 없으면 새 자리에서 바깥을 본다
    if (Math.abs(Math.sin((t.facing - Math.atan2(t.x, t.y)) / 2)) < .025) t.facing = Math.atan2(at.x, at.y);
    Object.assign(t, at);
    this.keep(t);
  }
  turn(key: string, facing: number): void {
    const c = classOf(key), post = c && this.posts.get(c);
    if (post) { post.facing = facing; this.layout[key] = [post.x, post.y, facing]; return; }
    const t = this.turrets.find((g) => g.key === key);
    if (t) { t.facing = facing; this.keep(t); }
  }
  /** 끌기 시작할 때의 자리와, 그 자리로 되돌리기 */
  save(key: string): { x: number; y: number; facing: number; laid?: [number, number] | [number, number, number] } | undefined {
    const t = this.turrets.find((g) => g.key === key), laid = this.saved?.[key];
    return t && { x: t.x, y: t.y, facing: t.facing, laid: laid && [...laid] as [number, number] };
  }
  restore(key: string, was: ReturnType<YardTurrets['save']>): void {
    const t = this.turrets.find((g) => g.key === key);
    if (!t || !was) return;
    t.x = was.x; t.y = was.y; t.facing = was.facing;
    if (was.laid) this.layout[key] = was.laid; else delete this.layout[key];
    this.moved();
  }
  /** 동료를 자리에서 풀어 준다. 다시 마당을 돌아다닌다. */
  release(key: string): void { const c = classOf(key); if (c) { this.posts.delete(c); delete this.layout[key]; } }
  private keep(t: Turret): void { this.layout[t.key] = [t.x, t.y, t.facing]; if (t.item === 'sofa') this.moved(); }

  /** 장전 모습과 울림(raid-items.ts가 읽는다) */
  itemTimer(item: 'pillow' | 'clock', n: number, device?: PartyStats['device']): { left: number; total: number; ringing?: boolean } {
    const t = this.turrets.find((g) => g.item === item && g.copy === n), items = this.data.balance.raid.items;
    if (item === 'pillow') { const total = pillowSpec(items, 1, device).interval; return { left: t?.wait ?? total, total }; }
    const c = clockSpec(items, 1, device);
    return t && t.ring >= 0 ? { left: t.ring, total: c.delay, ringing: true } : { left: Math.max(0, t?.rest ?? 0), total: c.rest };
  }

  step(dt: number, yard: YardVisitors, stats: PartyStats, truce: boolean): SimEvent[] {
    const out: SimEvent[] = [];
    this.time += dt;
    if (!this.turrets.length || (truce && !this.lobs.length)) return out;
    const items = this.data.balance.raid.items, d = stats.device ?? NO_DEVICE, level = (i: ItemId) => stats.items?.[i] ?? 0;
    const s = { ...stats, goldMult: stats.goldMult * this.data.balance.idle.rate };      // 포탑도 동료처럼 골드를 조금만 번다
    const P = pillowSpec(items, level('pillow'), d), C = clockSpec(items, level('clock'), d), F = fanSpec(items, level('fan'), d), W = sprinklerSpec(items, level('sprinkler'), d);
    const hurt = (m: Monster, share: number, bearing: number) => {
      if (!m.alive) return;
      // 최대 체력 비례 피해가 길 끝 무리의 추가 내구도까지 상쇄하지 않도록 기본 체력을 쓴다.
      const tune = this.data.balance.visitors;
      const base = m.maxHp / (tune.wave.armor[m.waveZone ?? ''] ?? 1);
      m.hp -= base * share * tune.home.turret * (m.vulnerable ?? 1);
      if (m.hp <= 0) killMonster(m, 'defense', s, out);
      this.onStrike?.(m, bearing, share);
    };
    const burst = (item: ItemId, n: number, x: number, y: number, radius: number, share: number) => {
      for (const { monster: m } of yard.guests) {
        const dx = m.wx - x, dy = m.wy - y;
        if (m.alive && Math.hypot(dx, dy) <= radius + m.radius) {
          hurt(m, share, dx || dy ? Math.atan2(dx, dy) : Math.atan2(m.wx, m.wy));
        }
      }
      out.push({ type: 'item', item, n, act: 'blast', x, y, radius });
    };
    if (!truce) for (const t of this.turrets) {
      t.wait -= dt;
      if (t.item === 'pillow') {
        if (t.wait > 0) continue;
        const mark = this.saved?.[t.key] ? yard.along(t.x, t.y, t.facing, P.range, P.minRange, P.radius)
          : yard.nearest(t.x, t.y, P.range, P.minRange);
        if (!mark) { t.wait = .2; continue; }
        const total = Math.hypot(mark.wx - t.x, mark.wy - t.y) / P.speed;
        this.lobs.push({ x: mark.wx, y: mark.wy, t: 0, total });
        out.push({ type: 'item', item: 'pillow', n: t.copy, act: 'shot', x: t.x, y: t.y, tx: mark.wx, ty: mark.wy, t: total });
        t.wait = P.interval;
      } else if (t.item === 'clock') {
        if (t.rest > 0) t.rest -= dt;
        else if (t.ring >= 0) {
          if ((t.ring -= dt) > 0) continue;
          t.ring = -1;
          t.rest = C.rest;
          burst('clock', t.copy, t.x, t.y, C.radius, C.share);
        } else if (yard.nearest(t.x, t.y, C.trigger)) {
          t.ring = C.delay;
          out.push({ type: 'item', item: 'clock', n: t.copy, act: 'ring', x: t.x, y: t.y });
        }
      } else if (t.item === 'fan') {
        for (; t.wait <= 0; t.wait += F.interval) {
          // 노리던 손님이 쓰러지거나 부채꼴을 벗어나면 가장 가까운 손님으로 바꾸고, 그 직선에서 가까운 순서로 맞힌다
          const was = t.mark, held = was?.alive && Math.hypot(was.wx - t.x, was.wy - t.y) < F.range
            && Math.abs(bearingOff(Math.atan2(was.wx - t.x, was.wy - t.y), t.facing)) <= F.half;
          const mark = t.mark = held ? was : yard.nearest(t.x, t.y, F.range, 0, t.facing, F.half);
          if (!mark) { t.wait = .15; break; }
          const dist = Math.max(1e-6, Math.hypot(mark.wx - t.x, mark.wy - t.y)), ax = (mark.wx - t.x) / dist, ay = (mark.wy - t.y) / dist;
          const line = yard.guests.flatMap(({ monster: m }) => {
            const dx = m.wx - t.x, dy = m.wy - t.y, along = dx * ax + dy * ay;
            return m.alive && along > 0 && along <= F.range && Math.abs(dx * ay - dy * ax) <= F.width + m.radius ? [{ m, along }] : [];
          }).sort((a, b) => a.along - b.along).slice(0, F.hits);
          for (const { m } of line) hurt(m, F.share, Math.atan2(ax, ay));
          const end = line[line.length - 1]?.along ?? dist;
          out.push({ type: 'item', item: 'fan', n: t.copy, act: 'shot', x: t.x, y: t.y, tx: t.x + ax * end, ty: t.y + ay * end });
        }
      } else if (t.item === 'sprinkler') yard.chill(t.x, t.y, W.radius, W.slow, W.linger);
    }
    this.lobs = this.lobs.filter((p) => {
      if ((p.t += dt) < p.total) return true;
      burst('pillow', 0, p.x, p.y, P.radius, P.share);
      return false;
    });
    return out;
  }
}
