import { fragmentRadius } from './techniques';
import { toWorld } from './field';
import { bite, killMonster, projectileHeight } from './projectiles';
import { relicHitMult, roll } from './relics';
import type { ClassId, Monster, PartyStats, Projectile, RelicCue, SimEvent } from './types';

type Spot = { wx: number; wy: number };
type Cues = SimEvent[];
type Zone = { kind: 'flame' | 'eruption'; at: Spot; remaining: number; ticks: number; radius: number; damage: number; p: Projectile; targets: Monster[] };
type BreakTerrain = (p: Projectile, from: number, x: number, broken: (at: Spot) => void, blast?: Extract<SimEvent, { type: 'explode' }>) => void;

const ECHO_DELAY = 0.17, GIANT_SIZE = 1.8, GIANT_POWER = 1.5;
const FLAME_STEP = 5, BURN_INTERVAL = 0.18, FUSE = 0.32;
const RAID_FROST_RADIUS = 4;
const HOPS = 3, CHAIN_RANGE = 7, STREAK = 12, STREAK_GAP = 1.2;
/** 최대 연쇄 거리만큼만 판정 대상을 넓힌다. 유물이 없으면 기존 범위를 유지한다. */
export function relicReach(stats: PartyStats, radius: number): number {
  const r = stats.relic;
  if (!r) return radius;
  const extra = r.lightning ? HOPS * CHAIN_RANGE : r.pull || r.element || r.flame || r.breath ||
    r.split || r.judgment || r.eruption || r.quake ? 12 : 0;
  return Math.max(extra, r.giant ? radius * GIANT_SIZE : radius);
}
const dist = (a: Spot, b: Spot) => Math.hypot(a.wx - b.wx, a.wy - b.wy);
const point = (p: Projectile, d = p.d, x = p.x) => toWorld(d, x, p.ox, p.oy, p.bearing);
function cue(out: Cues, kind: RelicCue['kind'], at: Spot, radius: number, target?: Spot): void {
  out.push({ type: 'relic', kind, wx: at.wx, wy: at.wy, radius, tx: target?.wx, ty: target?.wy });
}

// 추가 피해는 다시 유물을 발동시키지 않는다. 관문과 두 성은 본체가 직접 맞혀야 한다.
function targetable(m: Monster): boolean {
  return m.alive && !m.queued && !m.blocksRoad && m.type !== 'demonLord' && m.type !== 'humanCastle';
}
function mobile(m: Monster): boolean {
  return targetable(m) && !m.boss && m.type !== 'chest' && m.type !== 'miniboss' &&
    m.type !== 'humanCastle' && !m.key.startsWith('wonder:');
}
function harm(m: Monster, power: number, p: Projectile, stats: PartyStats, out: Cues): void {
  if (!targetable(m) || power <= 0) return;
  if (m.population && m.worldId !== undefined) {
    // 차출된 습격병도 방문객처럼 들판에서만 빠져 있다. 실제 처치는 killMonster에서 정산한다.
    const away = m.visitor || m.key.startsWith('raid:');
    if (!(away ? m.population.alive(m.worldId) : m.population.inField(m.worldId))) {
      m.alive = false;
      return;
    }
  }
  const damage = bite(m, power * relicHitMult(stats.relic, p.id, m));
  m.hp -= damage;
  if (m.hp <= 0) killMonster(m, p.cls, stats, out);
}
function splash(near: Monster[], at: Spot, radius: number, damage: number, p: Projectile, stats: PartyStats, out: Cues, fire = false): void {
  for (const m of near) {
    if (!targetable(m) || dist(at, m) > radius + m.radius) continue;
    harm(m, damage, p, stats, out);
    if (fire) m.burned = true;
  }
}
function closest(near: Monster[], at: Spot, reach: number, skip: Monster[]): Monster | undefined {
  let best: Monster | undefined;
  for (const m of near) {
    if (!targetable(m) || skip.includes(m)) continue;
    const d = dist(m, at);
    if (d < reach) { best = m; reach = d; }
  }
  return best;
}

/** 판마다 별도 인스턴스. 동시에 날아가는 공격끼리, 습격과 들판 사이에 잔상·장판·연속 처치가 섞이지 않는다. */
export class RelicCombat {
  breakTerrain?: BreakTerrain;
  /** 마당에서 쏜 공격: 습격처럼 첫 타격이 주위도 얼린다 */
  spreads = false;
  private readonly zones: Zone[] = [];
  private readonly echoes: { wait: number; shot: Projectile }[] = [];
  private streak = 0;
  private gap = 0;
  private knightWait = 0;
  private readonly frostShots = new WeakSet<Projectile>();
  private readonly frozen = new Set<Monster>();
  /** 지금 얼어 있는 몬스터들 */
  get iced(): ReadonlySet<Monster> { return this.frozen; }
  constructor(private readonly raid?: Monster[]) {}

  get waitingEcho(): boolean { return this.echoes.length > 0; }
  get pending(): boolean { return this.echoes.length > 0 || this.zones.length > 0; }

  launch(p: Projectile, no: number, stats: PartyStats, nextId: () => number, shots: Projectile[], out: Cues): void {
    const r = stats.relic;
    if (!r) return;
    const origin = point(p);
    if (r.giant && roll(no, 31) < r.giant) {
      p.giant = GIANT_SIZE;
      p.power *= GIANT_POWER;
      p.full = p.power;
      p.blast *= GIANT_POWER;
      if (p.union) p.union = { ...p.union, halfWidth: p.union.halfWidth * GIANT_SIZE, blastRadius: p.union.blastRadius * GIANT_SIZE };
      cue(out, 'giant', origin, 4);
    }
    if (r.reset && roll(no, 36) < r.reset) cue(out, 'reset', origin, 4);
    if (r.breath && roll(no, 38) < r.breath) p.dragon = true;
    if (r.moons && p.cls === 'sword') {
      const span = stats.sword.halfWidth * (p.giant ?? 1) * 1.85;
      for (const sign of [-1, 1]) {
        const power = p.power * r.moons, lane = sign * span;
        shots.push({ ...p, id: nextId(), x: lane, lane, extra: 'moon', power, full: power, dragon: false });
        cue(out, 'moon', point(p, 0, lane), span / 2);
      }
    }
    if (r.echo && roll(no, 25) < r.echo) {
      const power = p.power * 0.55;
      this.echoes.push({ wait: ECHO_DELAY, shot: { ...p, id: nextId(), visualId: p.cls === 'archer' ? p.id : undefined, extra: 'echo', dragon: false, power, full: power, blast: p.blast * 0.55 } });
    }
  }

  tick(dt: number, shots: Projectile[], stats: PartyStats, out: Cues): void {
    this.gap += dt;
    for (const m of this.frozen) {
      m.frozen = Math.max(0, (m.frozen ?? 0) - dt);
      if (!m.alive || !m.frozen) this.frozen.delete(m);
    }
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const e = this.echoes[i];
      if ((e.wait -= dt) > 1e-8) continue;
      this.echoes.splice(i, 1);
      shots.push(e.shot);
      cue(out, 'echo', point(e.shot), 2);
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.remaining -= dt;
      while (z.remaining <= 1e-8 && z.ticks > 0) {
        splash(z.targets, z.at, z.radius, z.damage, z.p, stats, out, true);
        if (z.kind === 'eruption') cue(out, 'eruption', z.at, z.radius);
        z.remaining += BURN_INTERVAL;
        z.ticks--;
      }
      if (!z.ticks) this.zones.splice(i, 1);
    }
  }

  /** 안쪽으로만 끌어당겨 들판의 거리순 정렬을 유지한다. */
  pull(p: Projectile, near: Monster[], stats: PartyStats, dt: number, out: Cues): void {
    const pull = stats.relic?.pull;
    if (!pull || p.extra || projectileHeight(p, p.d) > 5) return;
    const width = p.union?.halfWidth ?? stats[p.cls as ClassId].halfWidth * (p.giant ?? 1);
    const next = p.d + dt * stats.flightSpeed * (p.union?.move?.speed ?? 1);
    let shown = false;
    for (const m of near) {
      const dx = m.x - (p.lane ?? 0);
      if (m.frozen || !mobile(m) || m.d <= p.d || m.d > next + 5 || Math.abs(dx) > width + pull || Math.abs(dx) <= width) continue;
      const shift = Math.min(Math.abs(dx) - width * 0.5, pull * Math.min(1, dt * stats.flightSpeed / 4));
      m.x -= Math.sign(dx) * shift;
      const pos = point(p, m.d, m.x);
      if (!shown) { cue(out, 'pull', point(p, m.d, p.lane ?? 0), Math.min(8, width + pull), m); shown = true; }
      m.wx = pos.wx; m.wy = pos.wy;
    }
  }

  /** 한 번의 충돌에서 나온 처치만 읽는다. 유폭·파편은 다시 분열하지 않는다. */
  private techniques(p: Projectile, near: Monster[], stats: PartyStats, out: Cues, start: number, end: number, power: number): void {
    if (p.extra === 'moon' || p.extra === 'echo') return;
    const m = stats.mage;
    if (p.cls !== 'mage' || !(m.chain || m.burn || m.split || m.rim)) return;
    const blast = out[start];
    if (blast?.type !== 'explode' || projectileHeight(p, blast.d) > 5) return;
    const at = point(p, blast.d, blast.x), r = blast.radius;
    // 1차 폭발이 벽과 마왕을 처리한다. 후속타는 첫 충돌에서 보이던 적에게만 닿는다.
    const targets = near.filter(n => targetable(n) && dist(n, at) <= r * 1.46 + n.radius);
    const zone = (pos: Spot, radius: number, damage: number, delay: number, ticks = 1) => {
      if (this.zones.length >= 48) return;
      this.zones.push({ kind: ticks > 1 ? 'flame' : 'eruption', at: pos, radius, damage, remaining: delay, ticks, p, targets });
    };
    if (m.rim) {
      for (const n of targets) {
        const d = dist(n, at);
        if (d >= r * .68 && d <= r * 1.06 + n.radius) harm(n, power * m.rim, p, stats, out);
      }
    }
    if (m.burn) {
      cue(out, 'flame', at, r * .8);
      zone(at, r * .8, power * m.burn, BURN_INTERVAL, 3);
    }
    if (m.chain) {
      // 폭발로 죽은 적을 고르게 골라 연달아 터뜨린다.
      const victims: Monster[] = [];
      for (let i = start; i < end; i++) {
        const e = out[i];
        if (e.type !== 'kill') continue;
        const n = this.raid?.[e.monsterId] ?? near.find(move => move.id === e.monsterId);
        if (n && !n.blocksRoad) victims.push(n);
        if (victims.length >= 32) break;
      }
      const count = Math.min(5, m.chain, victims.length);
      for (let i = 0; i < count; i++) {
        const n = victims[Math.floor((i + .5) * victims.length / count)];
        zone({ wx: n.wx, wy: n.wy }, r * .28, power * .32, .05 * (i + 1));
      }
    }
    if (m.split) {
      const spokes = (m.fragments ?? 0) >= .249 ? 4 : 2;
      const spread = .82 * r, radius = fragmentRadius(stats);
      for (let i = 0; i < spokes; i++) {
        const angle = p.bearing + i * Math.PI * 2 / spokes;
        const pos = { wx: at.wx + spread * Math.cos(angle), wy: at.wy - spread * Math.sin(angle) };
        cue(out, 'cinder', at, radius, pos);
        zone(pos, radius, power * (m.split + (m.fragments ?? 0)), .14);
      }
    }
  }

  /**
   * 1차 명중과 폭발만 읽고, 추가 효과가 낸 이벤트는 재귀 처리하지 않는다.
   * ended: the shot is truly over (end-of-shot effects such as Eruption). A raid Ricochet arrow that may still bounce passes false.
   */
  after(p: Projectile, from: number, x: number, near: Monster[], stats: PartyStats, out: Cues, start: number, impact = p.power, ended = !p.alive): void {
    const end = out.length;
    if (start < end) this.techniques(p, near, stats, out, start, end, impact);
    const r = stats.relic;
    if (!r || p.extra) return;
    if (!(r.quake || p.dragon || r.flame || r.eruption || r.element || r.split || r.lightning || r.judgment || r.freeze)) return;
    const power = p.full ?? p.power, at = point(p);
    const low = projectileHeight(p, p.d) <= 5;
    if (r.quake && this.breakTerrain) {
      const broken = (spot: Spot) => {
        cue(out, 'quake', spot, 6);
        splash(near, spot, 6, power * r.quake, p, stats, out);
      };
      if (p.d > from) this.breakTerrain(p, from, x, broken);
      for (let i = start; i < end; i++) {
        const e = out[i];
        if (e.type === 'explode') this.breakTerrain(p, from, x, broken, e);
      }
    }
    if (p.dragon && low && (from === 0 || Math.floor(p.d / 12) > Math.floor(from / 12))) {
      cue(out, 'breath', at, 12, point(p, p.d + 12));
      for (const m of near) {
        const ahead = m.d - p.d;
        if (!targetable(m) || ahead < 0 || ahead > 12 || Math.abs(m.x - p.x) > 1 + ahead * 0.55 + m.radius) continue;
        harm(m, power * 0.6, p, stats, out);
        m.burned = true;
      }
    }
    if (r.flame && p.cls === 'mage') {
      for (let d = (Math.floor(from / FLAME_STEP) + 1) * FLAME_STEP; d <= p.d; d += FLAME_STEP) {
        if (projectileHeight(p, d) > 4) continue;
        const spot = point(p, d, x + (p.x - x) * (d - from) / (p.d - from));
        cue(out, 'flame', spot, 3);
        this.zones.push({ kind: 'flame', at: spot, remaining: BURN_INTERVAL, ticks: 3, radius: 3, damage: power * r.flame, p, targets: this.raid ?? near.slice() });
      }
    }
    if (ended && low && r.eruption) {
      cue(out, 'fuse', at, 8);
      this.zones.push({ kind: 'eruption', at, remaining: FUSE, ticks: 1, radius: 8, damage: power * r.eruption, p, targets: this.raid ?? near.slice() });
    }
    if (r.element && p.union && low && (ended || Math.floor(p.d / 24) > Math.floor(from / 24))) {
      cue(out, 'element', at, 7);
      splash(near, at, 7, power * r.element, p, stats, out);
    }
    if (!r.split && !r.lightning && !r.judgment && !r.freeze && !r.quake) return;
    let chained = false, judged = false;
    for (let i = start; i < end; i++) {
      const e = out[i];
      if (e.type !== 'hit' && e.type !== 'explode') continue;
      const hit = e.type === 'hit' ? (this.raid?.[e.monsterId] ?? near.find(m => m.id === e.monsterId)) : undefined;
      const pos = e.type === 'explode' ? point(p, e.d, e.x) : hit;
      if (!pos) continue;
      if (hit?.blocksRoad && !hit.alive && r.quake) {
        cue(out, 'quake', pos, 6);
        splash(near, pos, 6, power * r.quake, p, stats, out);
      }
      if (r.freeze) {
        // 습격은 첫 타격이 즉사여도 주위에 냉기를 남긴다. 관통·폭발이 겹쳐도 한 발에 한 번.
        if ((this.raid || this.spreads) && !this.frostShots.has(p)) {
          this.frostShots.add(p);
          let spread = false;
          for (const m of near) {
            if (m === hit || m.frozen || !mobile(m) || dist(pos, m) > RAID_FROST_RADIUS) continue;
            this.freeze(m, r.freeze, out, false);
            spread = true;
          }
          if (spread) cue(out, 'freeze', pos, RAID_FROST_RADIUS);
        }
        if (hit) this.freeze(hit, r.freeze, out);
        else if (e.type === 'explode') for (const m of near) {
          if (dist(pos, m) <= e.radius + m.radius && projectileHeight(p, e.d) <= e.radius + m.height) this.freeze(m, r.freeze, out);
        }
      }
      if (r.split && p.cls === 'archer' && hit && !hit.blocksRoad) {
        const skip = [hit];
        for (let j = 0; j < 2; j++) {
          const target = closest(near, hit, 12, skip);
          if (!target) break;
          cue(out, 'split', pos, 1, target);
          harm(target, power * r.split, p, stats, out);
          skip.push(target);
        }
      }
      if (r.judgment && p.cls === 'priest' && !judged) {
        judged = true;
        for (const sign of [-1, 1]) {
          const spot = point(p, hit?.d ?? p.d, p.x + sign * (stats.priest.halfWidth + 2));
          cue(out, 'judgment', spot, 3.2);
          splash(near, spot, 3.2, power * r.judgment, p, stats, out);
        }
      }
      if (r.lightning && !chained) {
        chained = true;
        const skip = hit ? [hit] : [];
        let source: Spot = pos;
        for (let j = 0; j < HOPS; j++) {
          const target = closest(near, source, CHAIN_RANGE, skip);
          if (!target) break;
          cue(out, 'arc', source, 1, target);
          harm(target, power * r.lightning * 0.8 ** j, p, stats, out);
          skip.push(target);
          source = target;
        }
      }
    }
  }

  private freeze(m: Monster, seconds: number, out: Cues, show = true): void {
    if (!mobile(m)) return;
    if (show && !m.frozen) cue(out, 'freeze', m, m.radius + 0.6);
    m.frozen = seconds;
    this.frozen.add(m);
  }

  streaks(stats: PartyStats, out: Cues, monsters: Monster[]): void {
    if (!stats.relic?.haste) return;
    for (const e of out) {
      if (e.type !== 'kill') continue;
      if (this.gap > STREAK_GAP) this.streak = 0;
      this.gap = 0;
      if (++this.streak < STREAK) continue;
      this.streak = 0;
      cue(out, 'time', monsters[e.monsterId], 2.5);
    }
  }

  knights(stats: PartyStats, dt: number, bearing: number, home: number, out: Cues): void {
    const k = stats.relic?.knights;
    if (!this.raid || !k || (this.knightWait -= dt) > 0) return;
    this.knightWait = 0.85;
    for (const sign of [-1, 1]) {
      const at = toWorld(home, sign * 5, 0, 0, bearing);
      const target = closest(this.raid, at, 34, []);
      cue(out, 'knight', at, 1, target);
      if (!target) continue;
      target.hp -= stats.sword.power * k * (target.vulnerable ?? 1);
      if (target.hp <= 0) killMonster(target, 'defense', stats, out);
    }
  }
}
