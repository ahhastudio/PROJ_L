import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RaidSim, companionRange, priestZone } from '../../src/sim/raid';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { toWorld } from '../../src/sim/field';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const DT = 1 / data.balance.simHz;

function mkStats(active: ClassId[], main: ClassId, sword: Partial<PartyStats['sword']> = {}): PartyStats {
  return {
    active, main, chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0, ...sword },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1e9, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
  };
}
/** 검사가 동료(주인공은 궁수, 직접 쏘지 않는다) */
const companionSword = (sword: Partial<PartyStats['sword']> = {}) => mkStats(['archer', 'sword'], 'archer', sword);
/** 아무도 쏘지 않는다(이미 걸린 출혈만 진행) */
const idle = (sword: Partial<PartyStats['sword']> = {}) => mkStats(['archer'], 'archer', sword);
/** 한 방에 쓰러지지 않게 체력을 넉넉히 준 작은 습격 */
const mk = (seed = 1, count = 300) => {
  const sim = new RaidSim(data, 0, seed, null, undefined, undefined, { count, map: 'pine_fork', bearing: 0 });
  for (const m of sim.monsters) m.hp = m.maxHp = 1e6;
  return sim;
};

const swordHits = (es: SimEvent[], swordShots: Set<number>) => {
  for (const e of es) if (e.type === 'launch' && e.cls === 'sword') swordShots.add(e.projId);
  return es.flatMap(e => (e.type === 'hit' && swordShots.has(e.projId) ? [e] : []));
};

/** 검사 동료의 첫 적중까지 돌린다. */
function untilSwordHit(sim: RaidSim, stats: PartyStats, seconds = 40) {
  const shots = new Set<number>();
  for (let i = 0; i < seconds / DT && sim.outcome === 'ongoing'; i++) {
    const es = sim.step(stats, DT);
    const hits = swordHits(es, shots);
    if (hits.length) return { hit: hits[0], m: sim.monsters[hits[0].monsterId], es, step: i, shots };
  }
  throw new Error('sword companion never hit');
}

describe('Shoulder Shove (raid sword companion)', () => {
  const fromPost = (sim: RaidSim, m: Monster) => {
    const p = sim.positionOf('sword');
    return Math.hypot(m.wx - p.x, m.wy - p.y);
  };

  it('shove: with raidShove 2 a hit non-boss monster ends at least 1.5 m farther from the sword after 1 s than in the same seeded run without shove', () => {
    const push = mk(3), still = mk(3);
    const a = untilSwordHit(push, companionSword({ raidShove: 2 }));
    const b = untilSwordHit(still, companionSword());
    expect(a.step).toBe(b.step);
    expect(a.m.id).toBe(b.m.id);
    expect(a.m.boss).toBeFalsy();
    for (let i = 0; i < 1 / DT; i++) { push.step(idle({ raidShove: 2 }), DT); still.step(idle(), DT); }
    const gained = fromPost(push, push.monsters[a.m.id]) - fromPost(still, still.monsters[a.m.id]);
    expect(gained).toBeGreaterThanOrEqual(1.5);
  });

  it('shove never moves bosses', () => {
    const mkBoss = () => {
      const sim = new RaidSim(data, 0, 5, 'dragon', undefined, undefined, { count: 50, map: 'pine_fork', bearing: 0 });
      for (const m of sim.monsters) if (!m.boss) m.alive = false;
      sim.turn('sword', -.12);
      return sim;
    };
    const push = mkBoss(), still = mkBoss();
    const boss = push.monsters.find(m => m.boss)!;
    const a = untilSwordHit(push, companionSword({ raidShove: 10 }), 120);
    const b = untilSwordHit(still, companionSword(), 120);
    expect(a.m.id).toBe(boss.id);
    expect(b.m.id).toBe(boss.id);
    for (let i = 0; i < 1 / DT; i++) { push.step(idle({ raidShove: 10 }), DT); still.step(idle(), DT); }
    const other = still.monsters[boss.id];
    expect(boss.wx).toBeCloseTo(other.wx, 6);
    expect(boss.wy).toBeCloseTo(other.wy, 6);
  });

  it('shoved monsters are never inside a wall cell', () => {
    for (const seed of [1, 2, 3]) {
      const sim = mk(seed, 600);
      const stats = companionSword({ raidShove: 10, halfWidth: 6, keep: 1 });
      const { shots } = untilSwordHit(sim, stats);
      const shoved = new Set<number>();
      for (let i = 0; i < 3 / DT; i++) {
        for (const e of swordHits(sim.step(stats, DT), shots)) shoved.add(e.monsterId);
        for (const id of shoved) {
          const m = sim.monsters[id];
          if (!m.alive || m.queued) continue;
          const l = sim.grid.local(m.wx, m.wy), c = sim.grid.index(l.x, l.d);
          if (c >= 0) expect(sim.grid.hp[c]).toBe(0);
        }
      }
      expect(shoved.size).toBeGreaterThan(0);
    }
  });
});

describe('Ricochet and Watchtower (raid archer companion)', () => {
  /** 궁수가 동료(주인공은 검사, 직접 쏘지 않는다) */
  const companionArcher = (archer: Partial<PartyStats['archer']> = {}) => {
    const s = mkStats(['sword', 'archer'], 'sword');
    return { ...s, archer: { ...s.archer, ...archer } };
  };
  /** 격자 축과 나란하지 않은 방위인가(모서리·수직 반사를 피한다) */
  const slanted = (a: number) => {
    const k = ((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    return k > .25 && k < Math.PI / 2 - .25;
  };
  /** 몬스터 하나만 살려 (x, y)에 세운다. 둘째 몬스터는 멀리 얼려 두어 습격이 끝나지 않게 한다. */
  const lone = (sim: RaidSim, x: number, y: number, hp: number) => {
    sim.monsters.forEach((m, i) => { if (i > 1) m.alive = false; });
    const [m, keep] = sim.monsters;
    m.wx = x; m.wy = y; m.hp = m.maxHp = hp; m.frozen = 1e9;
    keep.wx = 0; keep.wy = 225; keep.hp = keep.maxHp = 1e9; keep.frozen = 1e9;
    return m;
  };
  /** 궁수 자리에서 벽까지 10..60 m인 비스듬한 방위를 찾고, 그 중간에 한 방에 쓰러지는 몬스터를 세운다. */
  const wallShot = (seed = 4, skip = 0) => {
    const sim = new RaidSim(data, 0, seed, null, undefined, undefined, { count: 10, map: 'pine_fork', bearing: 0 });
    const post = sim.positionOf('archer');
    let a = 0, wall = Infinity, found = 0;
    for (let k = -3; k < 3; k += .017) {
      const w = sim.shotLimit(post.x, post.y, k);
      if (w > 10 && w < 60 && post.y + Math.cos(k) * w > 3 && slanted(k) && found++ >= skip) { a = k; wall = w; break; }
    }
    expect(wall).toBeLessThan(60);
    const m = lone(sim, post.x + Math.sin(a) * wall / 2, post.y + Math.cos(a) * wall / 2, 1);
    sim.turn('archer', a);
    return { sim, post, a, wall, m };
  };
  type Seg = { ox: number; oy: number; bearing: number };
  /** 궁수 동료의 첫 화살을 끝날 때까지 따라간다: 구간(출발점·방위)마다 기록하고, 적중과 끝 이벤트를 모은다. */
  const follow = (sim: RaidSim, stats: PartyStats, onBounce?: (seg: Seg) => void, cls = 'archer', seconds = 20) => {
    let id = -1;
    const segs: Seg[] = [], hits: SimEvent[] = [], all: SimEvent[] = [];
    let end: Extract<SimEvent, { type: 'projEnd' }> | null = null, step = 0, lastD = 0;
    for (let i = 0; i < seconds / DT && !end; i++) {
      const es = sim.step(stats, DT);
      all.push(...es);
      for (const e of es) {
        if (id < 0 && e.type === 'launch' && e.cls === cls) id = e.projId;
        if (e.type === 'hit' && e.projId === id) hits.push(e);
        if (e.type === 'projEnd' && e.projId === id) end = e;
      }
      const p = sim.projectiles.find(q => q.id === id);
      if (!p) continue;
      const last = segs[segs.length - 1];
      if (!last || last.ox !== p.ox || last.oy !== p.oy || last.bearing !== p.bearing) {
        const seg = { ox: p.ox, oy: p.oy, bearing: p.bearing };
        segs.push(seg);
        if (last && p.alive) onBounce?.(seg);
      } else step = Math.max(step, p.d - lastD);
      lastD = p.d;
    }
    expect(id).toBeGreaterThanOrEqual(0);
    return { id, segs, hits, end, step, all };
  };

  it.each([0, 1, 5])('placement preview matches the fired arrow with %i ricochets', raidBounce => {
    const stats = companionArcher({ raidBounce, raidRange: 1.3 });
    const { sim, post, wall } = wallShot();
    const version = sim.grid.version;
    const path = sim.archerPath(post.x, post.y, sim.facingOf('archer'), stats);
    expect(sim.grid.version).toBe(version);
    expect(path[0].length).toBeCloseTo(wall, 5);
    expect(path.length).toBeLessThanOrEqual(raidBounce + 1);
    if (raidBounce) expect(path.length).toBeGreaterThan(1);
    const { segs, end } = follow(sim, stats);
    expect(path.map(({ ox, oy, bearing }) => ({ ox, oy, bearing }))).toEqual(segs);
    expect(path[path.length - 1].length).toBeCloseTo(end!.d, 5);
  });

  it('preview reflects across a rotated field and shares the range between segments', () => {
    const stats = companionArcher({ raidBounce: 5, raidRange: 1.3 });
    const sim = new RaidSim(data, 0, 4, null, undefined, undefined, { count: 10, map: 'maple_stream', bearing: Math.PI / 2 });
    const g = sim.grid;
    g.hp.fill(0);
    g.surface.fill(0);
    // 40 m wide corridor. A shot across it has enough reach to bounce five times.
    for (let d = 1; d < g.depth; d += 2) {
      g.hp[g.index(-21, d)] = g.hp[g.index(21, d)] = 255;
    }
    const p = g.world(0, 81), v = g.world(1, .2);
    const bearing = Math.atan2(v.wx, v.wy);
    const path = sim.archerPath(p.wx, p.wy, bearing, stats);
    expect(path).toHaveLength(6);
    expect(path.reduce((n, s) => n + s.length, 0)).toBeCloseTo(companionRange('archer', stats, data));
    path.forEach(({ bearing }, i) => {
      const dir = g.local(Math.sin(bearing), Math.cos(bearing));
      expect(Math.sign(dir.x)).toBe(i % 2 ? -1 : 1);
      expect(dir.d).toBeGreaterThan(0);
    });
    // Starting one metre closer puts the first hit on a cell corner. Both axes flip.
    const corner = g.world(0, 80);
    const reflected = sim.archerPath(corner.wx, corner.wy, bearing, stats)[1];
    expect(Math.cos(reflected.bearing - bearing)).toBeCloseTo(-1, 6);
  });

  it('ricochet: an archer arrow aimed at a wall at an angle continues past the wall face with a reflected bearing when raidBounce >= 1', () => {
    const { sim, post, a, wall } = wallShot();
    const { segs } = follow(sim, companionArcher({ raidBounce: 1 }));
    expect(segs.length).toBeGreaterThanOrEqual(2);
    const [first, second] = segs;
    expect(first.bearing).toBeCloseTo(a, 1);
    expect(Math.abs(Math.sin(second.bearing - first.bearing))).toBeGreaterThan(.05);
    const hx = post.x + Math.sin(first.bearing) * sim.shotLimit(post.x, post.y, first.bearing);
    const hy = post.y + Math.cos(first.bearing) * sim.shotLimit(post.x, post.y, first.bearing);
    expect(Math.hypot(second.ox - hx, second.oy - hy)).toBeLessThan(.5);
    expect(Math.hypot(second.ox - post.x, second.oy - post.y)).toBeCloseTo(wall, -1);
    // 새 구간은 벽에서 멀어진다: 조금 날아도 벽 칸에 들어가지 않는다
    const g = sim.grid, at = g.local(second.ox + Math.sin(second.bearing) * .5, second.oy + Math.cos(second.bearing) * .5);
    expect(g.hp[g.index(at.x, at.d)]).toBe(0);
  });

  it('ricochet: without raidBounce the arrow stops at the wall as before', () => {
    const { sim, wall } = wallShot();
    const { segs, end } = follow(sim, companionArcher());
    expect(segs).toHaveLength(1);
    expect(end?.reason).toBe('terrain');
    expect(end!.d).toBeCloseTo(wall, 3);
  });

  it('ricochet: bounces stop after raidBounce walls', () => {
    let checked = 0;
    for (let skip = 0; skip < 40 && checked < 3; skip++) {
      const one = follow(wallShot(4, skip).sim, companionArcher({ raidBounce: 1 }));
      if (one.end?.reason !== 'terrain') continue;     // 튕긴 뒤 사거리 안에 둘째 벽이 없었다
      checked++;
      expect(one.segs).toHaveLength(2);
      // 같은 화살에 한 번 더 튕길 힘을 주면 그 둘째 벽에서도 튕긴다
      const two = follow(wallShot(4, skip).sim, companionArcher({ raidBounce: 2 }));
      expect(two.segs.length).toBeGreaterThanOrEqual(3);
      expect(two.segs[1]).toEqual(one.segs[1]);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('ricochet: total flown distance never exceeds companionRange', () => {
    const stats = companionArcher({ raidBounce: 5 });
    const range = companionRange('archer', stats, data);
    let bounced = 0;
    for (let skip = 0; skip < 12; skip++) {
      const { segs, end, step } = follow(wallShot(4, skip).sim, stats);
      expect(end).not.toBeNull();
      if (segs.length > 1) bounced++;
      let flown = end!.d;
      for (let i = 1; i < segs.length; i++) flown += Math.hypot(segs[i].ox - segs[i - 1].ox, segs[i].oy - segs[i - 1].oy) - .05;
      // 끝은 한 틱 이동만큼 넘칠 수 있다(튕기지 않는 화살과 같다)
      expect(flown).toBeLessThanOrEqual(range + step + 1e-6);
    }
    expect(bounced).toBeGreaterThan(0);
  });

  it('ricochet: a monster hit before the bounce is not hit again after it', () => {
    const { sim, m } = wallShot();
    let moved = false;
    const { hits, segs } = follow(sim, companionArcher({ raidBounce: 1 }), seg => {
      if (moved) return;
      moved = true;
      // 쓰러졌던 그 몬스터를 되살려 튕긴 화살 바로 앞에 세운다
      m.alive = true; m.hp = m.maxHp = 1;
      m.wx = seg.ox + Math.sin(seg.bearing) * 3; m.wy = seg.oy + Math.cos(seg.bearing) * 3;
    });
    expect(segs.length).toBeGreaterThanOrEqual(2);
    expect(moved).toBe(true);
    const per = new Map<number, number>();
    for (const e of hits) if (e.type === 'hit') per.set(e.monsterId, (per.get(e.monsterId) ?? 0) + 1);
    expect(per.get(m.id)).toBe(1);
    for (const n of per.values()) expect(n).toBeLessThanOrEqual(1);
  });

  it('ricochet: the player\'s upgraded arrow bounces even with no target ahead', () => {
    const sim = new RaidSim(data, 0, 4, null, undefined, undefined, { count: 10, map: 'pine_fork', bearing: 0 });
    let a = 0, wall = Infinity;
    for (let k = -1.5; k < 1.5; k += .017) {
      const w = sim.shotLimit(0, 0, k);
      if (w > 10 && w < 60 && slanted(k)) { a = k; wall = w; break; }
    }
    expect(wall).toBeLessThan(60);
    lone(sim, 0, 225, 1e9);
    const stats = mkStats(['archer'], 'archer');
    stats.archer = { ...stats.archer, raidBounce: 3 };
    sim.fire(stats, { ox: 0, oy: 0, bearing: a, chargeRatio: 1, pitch: 0 });
    const { segs, end } = follow(sim, stats);
    expect(segs.length).toBeGreaterThan(1);
    expect(segs.length).toBeLessThanOrEqual(4);
    expect(Math.hypot(segs[1].ox, segs[1].oy)).toBeCloseTo(wall, 0);
    expect(segs[1].bearing).not.toBeCloseTo(a);
    expect(end).not.toBeNull();
  });

  it('ricochet: with the Eruption relic one arrow queues exactly one eruption, bounced or not', () => {
    const relic = { ...computeStats(newProgress(), data).relic!, eruption: .6 };
    const stats = { ...companionArcher({ raidBounce: 5 }), relic };
    let bounced = 0, straight = 0;
    for (let skip = 0; skip < 12; skip++) {
      const { segs, end, all } = follow(wallShot(4, skip).sim, stats);
      expect(end).not.toBeNull();
      if (segs.length > 1) bounced++; else straight++;
      expect(all.filter(e => e.type === 'relic' && e.kind === 'fuse')).toHaveLength(1);
    }
    expect(bounced).toBeGreaterThan(0);
    // Without Ricochet the arrow ends on its first wall: still one eruption.
    const plain = follow(wallShot(4, 0).sim, { ...companionArcher(), relic });
    expect(plain.segs).toHaveLength(1);
    expect(plain.all.filter(e => e.type === 'relic' && e.kind === 'fuse')).toHaveLength(1);
    expect(straight + bounced).toBe(12);
  });

  it('watchtower: companionRange(\'archer\') equals balance range × 1.06^level, and the archer targets a monster just beyond the base range but within the boosted range', () => {
    const base = data.balance.raid.companionRange.archer, level = 3, boost = 1.06 ** level;
    const tower = companionArcher({ raidRange: boost });
    expect(companionRange('archer', tower, data)).toBeCloseTo(base * boost, 9);
    expect(companionRange('archer', companionArcher(), data)).toBe(base);
    // 다른 직업은 그대로
    expect(companionRange('sword', tower, data)).toBe(data.balance.raid.companionRange.sword);
    // 궁수 자리에서 base + 6 m까지 막힘없이 보이는 맵과 방위
    const far = base + 6;
    let map = '', a = NaN;
    for (const def of data.raidMaps) {
      const sim = new RaidSim(data, 0, 4, null, undefined, undefined, { count: 10, map: def.id, bearing: 0 });
      const post = sim.positionOf('archer');
      for (let k = -3; k < 3 && Number.isNaN(a); k += .005) {
        const l = sim.grid.local(post.x + Math.sin(k) * far, post.y + Math.cos(k) * far);
        if (sim.grid.index(l.x, l.d) >= 0 && sim.shotLimit(post.x, post.y, k) > far + 2) a = k;
      }
      if (!Number.isNaN(a)) { map = def.id; break; }
    }
    expect(Number.isNaN(a)).toBe(false);
    const mkFar = () => {
      const sim = new RaidSim(data, 0, 4, null, undefined, undefined, { count: 10, map, bearing: 0 });
      const post = sim.positionOf('archer');
      lone(sim, post.x + Math.sin(a) * far, post.y + Math.cos(a) * far, 1e9);
      sim.monsters[1].alive = true;
      sim.turn('archer', a);
      return sim;
    };
    // Both archers fire. Only the upgraded arrow reaches the target.
    expect(follow(mkFar(), companionArcher()).hits).toHaveLength(0);
    expect(follow(mkFar(), tower).hits).toHaveLength(1);
  });
});

describe('Power Swing (raid sword companion)', () => {
  /** 검사 동료의 첫 n발을 쏘는 순간의 발사 위력(full)·폭을 모은다. */
  const swings = (stats: PartyStats, n: number, sim = mk(7, 1)) => {
    // 고정 사선에 표적을 두어 맵마다 달라지는 행렬 길이와 무관하게 열 번째 발사까지 검증한다.
    const at = sim.positionOf('sword');
    const target = toWorld(8, 0, at.x, at.y, sim.facingOf('sword'));
    Object.assign(sim.monsters[0], target, { frozen: 1e9, queued: false });
    const out: { full: number; swing: number; giant?: number }[] = [];
    for (let i = 0; i < 400 / DT && out.length < n && sim.outcome === 'ongoing'; i++) {
      const es = sim.step(stats, DT);
      for (const e of es) {
        if (e.type !== 'launch' || e.cls !== 'sword') continue;
        const p = sim.projectiles.find(q => q.id === e.projId)!;
        out.push({ full: p.full ?? 0, swing: p.swing ?? 1, giant: p.giant });
      }
    }
    expect(out.length).toBeGreaterThanOrEqual(n);
    return out;
  };

  it('power swing: the 5th, 10th sword companion shots carry x(1+raidSwing) power and a 1.5x blade; shots 1-4 are unchanged', () => {
    const swing = swings(companionSword({ raidSwing: 1 }), 10);
    const plain = swings(companionSword(), 10);
    swing.forEach((s, i) => {
      const heavy = (i + 1) % 5 === 0;
      expect(s.swing).toBeCloseTo(heavy ? 1.5 : 1, 6);
      expect(s.giant).toBeUndefined();
      expect(s.full / plain[i].full).toBeCloseTo(heavy ? 2 : 1, 6);
    });
  });

  it('power swing: the player\'s own raid shot never counts or swings', () => {
    const sim = mk(7);
    const own = mkStats(['sword'], 'sword', { raidSwing: 1 });
    const at = sim.positionOf('sword');
    const seen: number[] = [];
    for (let i = 0; i < 10; i++) {
      sim.fire(own, { ox: at.x, oy: at.y, bearing: 0, chargeRatio: 1, pitch: 0, boost: 1 });
      sim.step(own, DT);
      for (const p of sim.projectiles) if (p.cls === 'sword') seen.push(p.swing ?? 1);
    }
    expect(seen.length).toBeGreaterThanOrEqual(10);
    expect(seen.every(g => g === 1)).toBe(true);
    // the companion counter is untouched: its first heavy shot is still the 5th
    const swing = swings(companionSword({ raidSwing: 1 }), 5, sim);
    expect(swing.map(s => s.swing)).toEqual([1, 1, 1, 1, 1.5]);
  });

  it('power swing: raidSwing 0 leaves every shot unchanged', () => {
    const zero = swings(companionSword({ raidSwing: 0 }), 10);
    const plain = swings(companionSword(), 10);
    expect(zero).toEqual(plain);
    expect(zero.every(s => s.swing === 1)).toBe(true);
  });

  it('power swing: a new RaidSim starts counting from zero', () => {
    const stats = companionSword({ raidSwing: 1 });
    const a = swings(stats, 7);
    const b = swings(stats, 7, mk(7));
    expect(a.map(s => s.swing)).toEqual([1, 1, 1, 1, 1.5, 1, 1]);
    expect(b.map(s => s.swing)).toEqual(a.map(s => s.swing));
  });
});

describe('Scorched Ground and Wildfire (raid mage companion)', () => {
  /** 마법사가 동료(주인공은 궁수, 직접 쏘지 않는다) */
  const companionMage = (mage: Partial<PartyStats['mage']> = {}, haste = 1) => {
    const s = mkStats(['archer', 'mage'], 'archer');
    return { ...s, mage: { ...s.mage, ...mage }, haste: { mage: haste } };
  };
  /** 아무도 쏘지 않는다(이미 남은 불길만 진행) */
  const idleMage = (mage: Partial<PartyStats['mage']> = {}) => {
    const s = mkStats(['archer'], 'archer');
    return { ...s, mage: { ...s.mage, ...mage } };
  };
  type Blast = { x: number; y: number; radius: number; full: number };
  /** 이번 단계의 마법사 동료 폭발들(세계 좌표)과 그 탄의 발사 위력. */
  const mageBlasts = (sim: RaidSim, es: SimEvent[], mageShots: Set<number>): Blast[] => {
    for (const e of es) if (e.type === 'launch' && e.cls === 'mage') mageShots.add(e.projId);
    const out: Blast[] = [];
    for (const e of es) {
      if (e.type !== 'explode' || !mageShots.has(e.projId)) continue;
      const p = sim.projectiles.find(q => q.id === e.projId)!;
      const w = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
      out.push({ x: w.wx, y: w.wy, radius: e.radius, full: p.full ?? p.power });
    }
    return out;
  };
  /** 마법사 동료의 첫 폭발까지 돌린다. */
  const untilBlast = (sim: RaidSim, stats: PartyStats, seconds = 40) => {
    const shots = new Set<number>();
    for (let i = 0; i < seconds / DT && sim.outcome === 'ongoing'; i++) {
      const es = sim.step(stats, DT);
      const blasts = mageBlasts(sim, es, shots);
      if (blasts.length) return { blast: blasts[0], es, shots };
    }
    throw new Error('mage companion never exploded');
  };
  /** 몬스터 하나를 (x, y)에 얼려 세운다. */
  const plant = (m: Monster, x: number, y: number, hp: number) => {
    m.alive = true; m.queued = false; m.wx = x; m.wy = y; m.hp = m.maxHp = hp; m.frozen = 1e9;
    return m;
  };
  /** 첫 폭발 뒤 모두 치우고, 습격이 끝나지 않게 멀리 하나만 얼려 둔다. 남은 몬스터 목록을 돌려준다. */
  const clear = (sim: RaidSim, keep = 0) => {
    const spare = sim.monsters.filter(m => !m.boss);
    for (const m of sim.monsters) m.alive = false;
    plant(spare[0], 0, 225, 1e9);
    return spare.slice(1, 1 + keep);
  };

  it('scorch: a mage companion blast leaves a patch lasting raidScorch seconds with dps 0.25 × launch power', () => {
    const sim = mk(2);
    const { blast } = untilBlast(sim, companionMage({ raidScorch: 3 }));
    expect(sim.patches.length).toBeGreaterThanOrEqual(1);
    const q = sim.patches[0];
    // at the blast, or 0.05 m in front of it when the blast is on a wall face
    expect(Math.hypot(q.x - blast.x, q.y - blast.y)).toBeLessThanOrEqual(.05 + 1e-6);
    expect(q.radius).toBeCloseTo(blast.radius, 6);
    expect(q.dps).toBeCloseTo(0.25 * blast.full, 6);
    expect(q.left).toBeCloseTo(3, 6);
    clear(sim);
    let steps = 0;
    while (sim.patches.length && steps < 10 / DT) { sim.step(idleMage({ raidScorch: 3 }), DT); steps++; }
    expect(steps * DT).toBeCloseTo(3, 1);
  });

  it('scorch: raiders standing in a patch lose about dps × t hp, and keep burning 2 s after the patch ends', () => {
    const sim = mk(2);
    const { blast } = untilBlast(sim, companionMage({ raidScorch: 2 }));
    const [m] = clear(sim, 1);
    plant(m, blast.x, blast.y, 1e6);
    const dps = sim.patches[0].dps, stats = idleMage({ raidScorch: 2 });
    for (let i = 0; i < 1 / DT; i++) sim.step(stats, DT);
    expect((1e6 - m.hp) / dps).toBeCloseTo(1, 2);
    for (let i = 0; i < 1 / DT; i++) sim.step(stats, DT);
    expect(sim.patches).toHaveLength(0);
    expect(sim.burnOf(m).left).toBeGreaterThan(1.9);
    expect(sim.burnOf(m).dps).toBeCloseTo(dps, 6);
    // 둘레 밖으로 옮겨도 2초 더 탄다
    m.wx += 50;
    for (let i = 0; i < 2 / DT; i++) sim.step(stats, DT);
    expect((1e6 - m.hp) / dps).toBeCloseTo(4, 1);
    const after = m.hp;
    for (let i = 0; i < 1 / DT; i++) sim.step(stats, DT);
    expect(m.hp).toBe(after);
    expect(sim.burnOf(m).left).toBeLessThanOrEqual(0);
  });

  it('scorch: overlapping patches don\'t stack', () => {
    const sim = mk(2);
    const stats = companionMage({ raidScorch: 30 }, 6);
    const shots = new Set<number>();
    let blasts: Blast[] = [];
    // 두 패치가 겹치는 자리를 찾는다
    let spot: { x: number; y: number } | null = null;
    for (let i = 0; i < 60 / DT && !spot; i++) {
      blasts = blasts.concat(mageBlasts(sim, sim.step(stats, DT), shots));
      for (let a = 0; a < blasts.length && !spot; a++) for (let b = a + 1; b < blasts.length && !spot; b++) {
        const A = blasts[a], B = blasts[b];
        if (Math.hypot(A.x - B.x, A.y - B.y) < Math.min(A.radius, B.radius) * .5) spot = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      }
    }
    expect(spot).not.toBeNull();
    const [m] = clear(sim, 1);
    plant(m, spot!.x, spot!.y, 1e6);
    const idle = idleMage({ raidScorch: 30 });
    sim.step(idle, DT);
    const inside = sim.patches.filter(q => Math.hypot(q.x - spot!.x, q.y - spot!.y) <= q.radius);
    expect(inside.length).toBeGreaterThanOrEqual(2);
    const strongest = Math.max(...inside.map(q => q.dps));
    const hp = m.hp;
    for (let i = 0; i < 1 / DT; i++) sim.step(idle, DT);
    expect((hp - m.hp) / strongest).toBeCloseTo(1, 2);
    expect(sim.burnOf(m).dps).toBeCloseTo(strongest, 6);
  });

  it('scorch: never more than 64 patches; oldest dropped first', () => {
    const sim = mk(2);
    const stats = companionMage({ raidScorch: 1000 }, 20);
    const shots = new Set<number>();
    const all: Blast[] = [];
    for (let i = 0; i < 120 / DT && all.length < 80; i++) {
      all.push(...mageBlasts(sim, sim.step(stats, DT), shots));
      expect(sim.patches.length).toBeLessThanOrEqual(64);
    }
    expect(all.length).toBeGreaterThan(64);
    expect(sim.patches).toHaveLength(64);
    const last = all.slice(-64);
    sim.patches.forEach((q, i) => { expect(q.x).toBeCloseTo(last[i].x, 6); expect(q.y).toBeCloseTo(last[i].y, 6); });
  });

  it('scorch: player\'s own mage raid shot leaves no patch; raidScorch 0 leaves no patch', () => {
    const sim = mk(2);
    const own = mkStats(['mage'], 'mage');
    own.mage = { ...own.mage, raidScorch: 3 };
    let exploded = false;
    for (let k = 0; k < 20 && !exploded; k++) {
      const m = sim.monsters.find(q => q.alive && !q.queued)!;
      sim.fire(own, { ox: 0, oy: 0, bearing: Math.atan2(m.wx, m.wy), chargeRatio: 1, pitch: 0 });
      for (let i = 0; i < 3 / DT && !exploded; i++) for (const e of sim.step(own, DT)) if (e.type === 'explode') exploded = true;
    }
    expect(exploded).toBe(true);
    expect(sim.patches).toHaveLength(0);
    const zero = mk(2);
    untilBlast(zero, companionMage({ raidScorch: 0 }));
    expect(zero.patches).toHaveLength(0);
  });

  it('burn kill: one kill event with normal gold, even if a hit lands the same step', () => {
    const sim = mk(2);
    const stats = companionMage({ raidScorch: 3 }, 4);
    untilBlast(sim, stats);
    // 모든 몸을 약하게 만들어 불과 계속 날아오는 불덩이(포탑처럼 한 줄로 날아온다)가 같이 잡게 한다
    for (const m of sim.monsters) if (m.alive && !m.boss) m.hp = m.maxHp = 2 + (m.id % 3) * 4;
    const kills = new Map<number, Extract<SimEvent, { type: 'kill' }>[]>();
    let burnKills = 0, together = 0, gold = 0;
    for (let i = 0; i < 4 / DT && sim.outcome === 'ongoing'; i++) {
      const burning = new Set(sim.monsters.filter(m => m.alive && sim.burnOf(m).left > 0).map(m => m.id));
      const es = sim.step(stats, DT);
      const hit = new Set(es.flatMap(e => (e.type === 'hit' ? [e.monsterId] : [])));
      let burned = 0;
      for (const e of es) {
        if (e.type !== 'kill') continue;
        kills.set(e.monsterId, [...(kills.get(e.monsterId) ?? []), e]);
        gold += e.gold;
        if (burning.has(e.monsterId) && !hit.has(e.monsterId)) {
          // 불에 쓰러진 몸: 마법사 몫으로 보통 금화
          expect(e.by).toBe('mage');
          expect(e.gold).toBeCloseTo(sim.monsters[e.monsterId].gold, 9);
          burned++;
        }
      }
      burnKills += burned;
      if (burned && es.some(e => e.type === 'hit' || e.type === 'explode')) together++;
    }
    expect(burnKills).toBeGreaterThan(0);
    expect(together).toBeGreaterThan(0);
    for (const list of kills.values()) expect(list).toHaveLength(1);
    expect(sim.result().kills).toBe(kills.size);
    expect(sim.result().gold).toBeCloseTo(gold, 6);
  });

  it('wildfire: a burning raider\'s death sets raiders within raidWildfire m burning next step, not the same step', () => {
    const sim = mk(2);
    const { blast } = untilBlast(sim, companionMage({ raidScorch: 5 }));
    const [a, b, c] = clear(sim, 3);
    const R = blast.radius, reach = R + 3;
    const stats = idleMage({ raidScorch: 5, raidWildfire: reach });
    plant(a, blast.x, blast.y, 1e-6);
    plant(b, blast.x + R + 1.5, blast.y, 1e6);
    plant(c, blast.x + R + 6, blast.y, 1e6);
    const dps = sim.patches[0].dps;
    const es = sim.step(stats, DT);
    expect(es.some(e => e.type === 'kill' && e.monsterId === a.id && e.by === 'mage')).toBe(true);
    expect(sim.burnOf(b).left).toBeLessThanOrEqual(0);
    sim.step(stats, DT);
    expect(sim.burnOf(b).left).toBeGreaterThan(1.9);
    expect(sim.burnOf(b).dps).toBeCloseTo(dps, 6);
    expect(sim.burnOf(c).left).toBeLessThanOrEqual(0);
  });

  it('wildfire: a raider killed by its last burn tick still spreads its fire', () => {
    const sim = mk(2);
    const { blast } = untilBlast(sim, companionMage({ raidScorch: 5 }));
    const [a, b] = clear(sim, 2);
    const R = blast.radius, reach = 3;
    const stats = idleMage({ raidScorch: 5, raidWildfire: reach });
    plant(a, blast.x, blast.y, 1e6);
    sim.step(stats, DT);
    expect(sim.burnOf(a).left).toBeGreaterThan(1.9);
    // Walk it out of the patch and let its burn run down to the last tick.
    const fx = blast.x + R + 20;
    a.wx = fx; a.wy = blast.y;
    plant(b, fx + 1, blast.y, 1e6);
    while (sim.burnOf(a).left > DT + 1e-6) sim.step(stats, DT);
    expect(sim.burnOf(a).left).toBeGreaterThan(0);
    expect(sim.burnOf(b).left).toBeLessThanOrEqual(0);
    a.hp = 1e-9;
    const es = sim.step(stats, DT);
    expect(es.some(e => e.type === 'kill' && e.monsterId === a.id && e.by === 'mage')).toBe(true);
    sim.step(stats, DT);
    expect(sim.burnOf(b).left).toBeGreaterThan(1.9);
    expect(sim.burnOf(a).left).toBeLessThanOrEqual(0);
  });

  it('wildfire: a 200-raider clump all burning and dying finishes a step in under 50 ms and each death jumps once', () => {
    const sim = mk(2, 600);
    const { blast } = untilBlast(sim, companionMage({ raidScorch: 1 }));
    const clump = clear(sim, 201);
    const witness = clump.pop()!;
    expect(clump).toHaveLength(200);
    clump.forEach((m, i) => plant(m, blast.x + Math.cos(i) * .5 * (i % 3) / 3, blast.y + Math.sin(i) * .5 * (i % 3) / 3, 1e-6));
    const R = blast.radius;
    plant(witness, blast.x + R + 1.5, blast.y, 1e9);
    const stats = idleMage({ raidScorch: 1, raidWildfire: R + 3 });
    let worst = 0, deaths = 0;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      const es = sim.step(stats, DT);
      worst = Math.max(worst, performance.now() - t0);
      deaths += es.filter(e => e.type === 'kill').length;
    }
    expect(deaths).toBe(200);
    expect(worst).toBeLessThan(50);
    expect(sim.burnOf(witness).left).toBeGreaterThan(1.9);
    // 한 번씩만 번졌다: 2초 남짓 뒤 불이 꺼지고 다시 붙지 않는다
    let lit = 0;
    for (let i = 0; i < 4 / DT; i++) { sim.step(stats, DT); if (i > 2.1 / DT && sim.burnOf(witness).left > 0) lit++; }
    expect(sim.patches).toHaveLength(0);
    expect(lit).toBe(0);
    expect(sim.burnOf(witness).left).toBeLessThanOrEqual(0);
  });
});

describe('Heavy Lullaby and Judgment (raid priest companion)', () => {
  /** 성직자가 동료(주인공은 궁수, 직접 쏘지 않는다). extra: 함께 놓을 다른 동료 */
  const withPriest = (priest: Partial<PartyStats['priest']> = {}, extra: ClassId[] = []) => {
    const s = mkStats(['archer', ...extra, 'priest'], 'archer');
    return { ...s, priest: { ...s.priest, ...priest } };
  };
  /** 몬스터 하나만 남겨 (x, y)에 세운다(얼리지 않는다). */
  const only = (sim: RaidSim, m: Monster, x: number, y: number, hp = 1e6) => {
    for (const q of sim.monsters) if (q !== m) q.alive = false;
    m.alive = true; m.queued = false; m.wx = x; m.wy = y; m.hp = m.maxHp = hp;
    return m;
  };
  /** 성직자 자리에서 집 반대쪽으로 dist m 떨어진 곳 */
  const nearPriest = (sim: RaidSim, dist: number) => {
    const p = sim.positionOf('priest'), r = Math.hypot(p.x, p.y);
    return { x: p.x + p.x / r * dist, y: p.y + p.y / r * dist };
  };

  it('lullaby: priestZone grows radius ×1.1^lv and factor ×0.93^lv; raiders inside move slower than at level 0', () => {
    const R = data.balance.raid;
    const lv = 3, heavy = withPriest({ raidSlowRadius: 1.1 ** lv, raidSlowFactor: 0.93 ** lv }), plain = withPriest();
    expect(priestZone(heavy, data).radius).toBeCloseTo(R.slowRadius * 1.1 ** lv, 9);
    expect(priestZone(heavy, data).factor).toBeCloseTo(R.slowFactor * 0.93 ** lv, 9);
    expect(priestZone(plain, data)).toEqual({ radius: R.slowRadius, factor: R.slowFactor });
    const walked = (stats: PartyStats) => {
      const sim = mk(3);
      const at = nearPriest(sim, 4);
      const m = only(sim, sim.monsters.find(q => !q.boss)!, at.x, at.y);
      for (let i = 0; i < .5 / DT; i++) sim.step(stats, DT);
      return Math.hypot(m.wx - at.x, m.wy - at.y);
    };
    const slow = walked(heavy), base = walked(plain);
    expect(base).toBeGreaterThan(0);
    expect(slow / base).toBeCloseTo(0.93 ** lv, 1);
  });

  it('judgment: a raider inside the zone loses (1 + raidJudgment) × the hp of an identical hit outside it (companion hit, spike tick, burn tick)', () => {
    const J = 0.12;
    // 동료 검사의 적중: 같은 씨앗의 두 판(심판 있음/없음)은 체력만 다르다. 단계 시작 때 영역 안이던 몸만 1.12배.
    {
      // 검사는 포탑처럼 한 줄로만 쏜다: 그 줄이 영역 안팎을 다 지나게 영역을 줄인다
      const zone = { raidSlowRadius: 0.55 };
      const a = mk(3), b = mk(3);
      const sa = withPriest({ ...zone, raidJudgment: J }, ['sword']), sb = withPriest(zone, ['sword']);
      const radius = priestZone(sa, data).radius, p = a.positionOf('priest');
      let inside = 0, outside = 0;
      for (let i = 0; i < 20 / DT; i++) {
        const before = a.monsters.map(m => ({ hp: m.hp, in: m.alive && !m.queued && Math.hypot(m.wx - p.x, m.wy - p.y) < radius }));
        const hpB = b.monsters.map(m => m.hp);
        a.step(sa, DT); b.step(sb, DT);
        for (const m of b.monsters) {
          const lossB = hpB[m.id] - m.hp;
          if (lossB <= 0) continue;
          const lossA = before[m.id].hp - a.monsters[m.id].hp;
          expect(lossA / lossB).toBeCloseTo(before[m.id].in ? 1 + J : 1, 6);
          if (before[m.id].in) inside++; else outside++;
        }
      }
      expect(inside).toBeGreaterThan(0);
      expect(outside).toBeGreaterThan(0);
    }
    // 가시 울타리: 성직자 쪽 울타리에 붙은 몸 대 반대쪽 몸
    {
      const spikes = (j: number, side: 1 | -1) => {
        const sim = mk(3);
        const p = sim.positionOf('priest'), r = Math.hypot(p.x, p.y), Y = data.balance.yardRadius + .05;
        const m = only(sim, sim.monsters.find(q => !q.boss)!, side * p.x / r * Y, side * p.y / r * Y);
        const stats = withPriest({ raidJudgment: j });
        stats.house = { ...stats.house, fence: 1, spikes: .01 };
        for (let i = 0; i < 1 / DT; i++) sim.step(stats, DT);
        return 1e6 - m.hp;
      };
      expect(spikes(0, 1)).toBeGreaterThan(0);
      expect(spikes(J, 1) / spikes(0, 1)).toBeCloseTo(1 + J, 6);
      expect(spikes(J, -1) / spikes(0, -1)).toBeCloseTo(1, 6);
    }
    // 불길: 영역 안에서 타는 몸 대 밖에서 타는 몸
    {
      const burn = (j: number, dist: number) => {
        const sim = mk(3);
        const at = nearPriest(sim, dist);
        const m = only(sim, sim.monsters.find(q => !q.boss)!, at.x, at.y);
        m.frozen = 1e9;
        (sim as unknown as { ignite(m: Monster, dps: number): void }).ignite(m, 100);
        for (let i = 0; i < 1 / DT; i++) sim.step(withPriest({ raidJudgment: j }), DT);
        return 1e6 - m.hp;
      };
      expect(burn(0, 3)).toBeCloseTo(100, 0);
      expect(burn(J, 3) / burn(0, 3)).toBeCloseTo(1 + J, 6);
      expect(burn(J, 60) / burn(0, 60)).toBeCloseTo(1, 6);
    }
  });

  it('judgment: bosses are amplified too', () => {
    const J = 0.3;
    const burn = (j: number) => {
      const sim = new RaidSim(data, 0, 5, 'dragon', undefined, undefined, { count: 50, map: 'pine_fork', bearing: 0 });
      const boss = sim.monsters.find(m => m.boss)!;
      const at = nearPriest(sim, 3);
      only(sim, boss, at.x, at.y);
      boss.frozen = 1e9;
      (sim as unknown as { ignite(m: Monster, dps: number): void }).ignite(boss, 100);
      const stats = withPriest({ raidJudgment: j });
      sim.step(stats, DT);
      if (j > 0) expect(boss.vulnerable).toBeCloseTo(1 + J, 9);
      for (let i = 1; i < 1 / DT; i++) sim.step(stats, DT);
      return 1e6 - boss.hp;
    };
    expect(burn(J) / burn(0)).toBeCloseTo(1 + J, 6);
  });

  it('judgment: without a placed priest, or at raidJudgment 0, no raider has vulnerable set', () => {
    const none = (sim: RaidSim) => sim.monsters.every(m => m.vulnerable === undefined);
    const run = (sim: RaidSim, stats: PartyStats, seconds: number) => {
      for (let i = 0; i < seconds / DT; i++) { sim.step(stats, DT); expect(none(sim)).toBe(true); }
    };
    const noPriest = mkStats(['archer', 'sword'], 'archer');
    run(mk(3), { ...noPriest, priest: { ...noPriest.priest, raidJudgment: .5 } }, 3);
    run(mk(3), withPriest({ raidJudgment: 0, raidSlowRadius: 3 }), 3);
    // the priest as the player's own hero is not placed: no judgment
    const own = mkStats(['archer', 'priest'], 'priest');
    run(mk(3), { ...own, priest: { ...own.priest, raidJudgment: .5, raidSlowRadius: 3 } }, 3);
    // no stale value once judgment stops
    const sim = mk(3);
    const at = nearPriest(sim, 3);
    const m = only(sim, sim.monsters.find(q => !q.boss)!, at.x, at.y);
    m.frozen = 1e9;
    sim.step(withPriest({ raidJudgment: .5 }), DT);
    expect(m.vulnerable).toBeCloseTo(1.5, 9);
    sim.step(withPriest(), DT);
    expect(none(sim)).toBe(true);
    sim.step(withPriest({ raidJudgment: .5 }), DT);
    sim.step(noPriest, DT);
    expect(none(sim)).toBe(true);
  });

  it('judgment: field (non-raid) damage is unchanged', () => {
    const hit = (stats: PartyStats) => {
      const m: Monster = {
        id: 1, key: 'f1', type: 'goblin', d: 12, x: 0, wx: 0, wy: 12, hp: 1e6, maxHp: 1e6, gold: 1, radius: .5, height: 2,
        demonic: false, blocksRoad: false, alive: true, burned: false,
      };
      const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, stats, data.balance, 0);
      const out: SimEvent[] = [];
      for (let i = 0; i < 2 / DT && p.alive; i++) stepProjectile(p, [m], stats, data.balance, DT, 0, out);
      expect(m.vulnerable).toBeUndefined();
      return { loss: 1e6 - m.hp, power: p.power };
    };
    const plain = mkStats(['sword', 'priest'], 'sword');
    const judged = { ...plain, priest: { ...plain.priest, raidJudgment: .5, raidSlowRadius: 2, raidSlowFactor: .5 } };
    const a = hit(plain), b = hit(judged);
    expect(a.loss).toBeGreaterThan(0);
    expect(b.loss).toBe(a.loss);
  });
});
