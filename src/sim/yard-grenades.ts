import { killMonster } from './projectiles';
import { companionRange, grenadePower, leadGrenade, priestZone } from './raid';
import type { GameData, Monster, PartyStats, SimEvent } from './types';
import type { Guest, YardVisitors } from './yard-visitors';

type Position = { wx: number; wy: number };

/** 성직자의 집 방어. 축복과 별도로 장전하며, 이미 던진 탄은 직접 조작을 시작해도 떨어진다. */
export class YardGrenades {
  private wait = 0;
  private readonly flying: { tx: number; ty: number; T: number }[] = [];
  private readonly density = new Map<number, number>();
  onStrike?: (m: Monster, bearing: number, share: number) => void;

  constructor(private readonly data: GameData) {}

  reset(): void {
    this.flying.length = 0;
    this.wait = 0;
  }

  private near({ monster: m, leaving }: Guest): boolean {
    return m.alive && !leaving && m.wx ** 2 + m.wy ** 2 <= this.data.balance.visitors.near ** 2;
  }

  /** 폭발 반경의 절반 크기인 칸과 이웃 여덟 칸으로 밀도를 센다. 동률이면 성직자와 가까운 쪽. */
  private target(yard: YardVisitors, at: Position, far: number, facing?: number): Guest | undefined {
    const { radius, minRange } = this.data.balance.raid.grenade!;
    const u = Math.sin(facing ?? 0), v = Math.cos(facing ?? 0);
    const cell = radius / 2, stride = Math.ceil(2 * this.data.balance.visitors.near / cell) + 4;
    const index = (m: Monster) => Math.floor(m.wx / cell) + stride * Math.floor(m.wy / cell);
    this.density.clear();
    for (const g of yard.guests) {
      if (!this.near(g)) continue;
      const i = index(g.monster);
      this.density.set(i, (this.density.get(i) ?? 0) + 1);
    }
    if (!this.density.size) return;
    let best: Guest | undefined, most = 0, closest = Infinity;
    for (const g of yard.guests) {
      if (!this.near(g)) continue;
      const m = g.monster, dx = m.wx - at.wx, dy = m.wy - at.wy, d2 = dx * dx + dy * dy;
      if (d2 < minRange ** 2 || d2 > far ** 2) continue;
      if (facing !== undefined && (dx * u + dy * v < minRange || Math.abs(dx * v - dy * u) > radius + m.radius)) continue;
      const i = index(m);
      let n = 0;
      for (let row = i - stride; row <= i + stride; row += stride) {
        for (let j = row - 1; j <= row + 1; j++) n += this.density.get(j) ?? 0;
      }
      if (n < most || (n === most && d2 >= closest)) continue;
      best = g; most = n; closest = d2;
    }
    return best;
  }

  step(dt: number, yard: YardVisitors, stats: PartyStats, at?: Position, facing?: number): SimEvent[] {
    const out: SimEvent[] = [], b = this.data.balance, spec = b.raid.grenade;
    const active = stats.active.includes('priest');
    if (!spec || (!active && !this.flying.length)) return out;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const p = this.flying[i];
      if ((p.T -= dt) > 0) continue;
      this.flying.splice(i, 1);
      const damage = grenadePower(stats, this.data), { factor } = priestZone(stats, this.data);
      const wide = spec.radius * (stats.priest.raidSlowRadius ?? 1);
      const reward = { ...stats, goldMult: stats.goldMult * b.idle.rate };
      for (const g of yard.guests) {
        if (!this.near(g)) continue;
        const m = g.monster, dx = m.wx - p.tx, dy = m.wy - p.ty;
        if (dx * dx + dy * dy > (wide + m.radius) ** 2) continue;
        const hit = damage * (m.vulnerable ?? 1);
        m.hp -= hit;
        if (m.hp <= 0) killMonster(m, 'priest', reward, out);
        else g.hush = { left: spec.slowSeconds, factor };
        this.onStrike?.(m, dx || dy ? Math.atan2(dx, dy) : Math.atan2(m.wx, m.wy), Math.min(1, hit / m.maxHp));
      }
      out.push({ type: 'grenade', act: 'blast', x: p.tx, y: p.ty, radius: wide });
    }
    this.wait = Math.max(0, this.wait - dt * (stats.haste?.priest ?? 1));
    if (this.wait > 0 || !at || !active) return out;
    const g = this.target(yard, at, companionRange('priest', stats, this.data), facing);
    if (!g) { this.wait = .15; return out; }
    // 마당의 yaw는 집에서 바깥을 향하는 방위다. 걸음은 그 반대 방향이다.
    const speed = g.pose === 'walk' ? g.speed : 0;
    let p = leadGrenade(at.wx, at.wy, g.monster, -Math.sin(g.yaw) * speed, -Math.cos(g.yaw) * speed, spec.speed);
    if (p.tx ** 2 + p.ty ** 2 > b.visitors.near ** 2) p = leadGrenade(at.wx, at.wy, g.monster, 0, 0, spec.speed);
    if (facing !== undefined) {
      const u = Math.sin(facing), v = Math.cos(facing);
      // 비스듬한 사선을 따라 투영한 착탄점도 집 반경을 벗어나지 않는다.
      const edge = Math.sqrt(b.visitors.near ** 2 - (at.wx * v - at.wy * u) ** 2) - (at.wx * u + at.wy * v);
      const d = Math.min(edge, Math.max(spec.minRange, (p.tx - at.wx) * u + (p.ty - at.wy) * v));
      p = { tx: at.wx + d * u, ty: at.wy + d * v, T: d / spec.speed };
    }
    this.flying.push(p);
    out.push({ type: 'grenade', act: 'shot', x: at.wx, y: at.wy, tx: p.tx, ty: p.ty, t: p.T });
    this.wait = spec.interval * stats.house.tower;
    return out;
  }
}
