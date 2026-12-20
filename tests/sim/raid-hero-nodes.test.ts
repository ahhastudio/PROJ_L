import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RaidSim, companionRange } from '../../src/sim/raid';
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

describe('Bleeding Edge (raid sword companion)', () => {
  it('bleed: a sword companion hit leaves the monster losing hp for 3 s afterwards', () => {
    const sim = mk();
    const { hit, m } = untilSwordHit(sim, companionSword({ raidBleed: 0.5 }));
    expect(m.alive).toBe(true);
    const hp0 = m.hp;
    const later: SimEvent[] = [];
    let hpAt1 = 0;
    for (let i = 0; i < 4 / DT; i++) {
      later.push(...sim.step(idle({ raidBleed: 0.5 }), DT));
      if (i === Math.round(1 / DT)) hpAt1 = m.hp;
    }
    // 그사이 다른 적중은 없었다
    expect(later.some(e => e.type === 'hit' && e.monsterId === m.id)).toBe(false);
    expect(hpAt1).toBeLessThan(hp0);
    const lost = hp0 - m.hp, expected = 0.5 * hit.damage * 3;
    expect(Math.abs(lost - expected) / expected).toBeLessThan(0.05);
    // 3초 뒤에는 멈춘다
    const hpEnd = m.hp;
    for (let i = 0; i < 1 / DT; i++) sim.step(idle({ raidBleed: 0.5 }), DT);
    expect(m.hp).toBe(hpEnd);
    expect(sim.bleedOf(m)).toEqual({ dps: 0, left: 0 });
  });

  it('bleed does not stack; a new hit refreshes to the stronger bleed', () => {
    const sim = mk();
    const strong = companionSword({ raidBleed: 0.5 });
    const { hit, m, shots } = untilSwordHit(sim, strong);
    expect(sim.bleedOf(m)).toEqual({ dps: hit.damage * 0.5, left: 3 });
    // 약한 검으로 같은 몬스터를 다시 벤다: 검사 바로 앞에 세워 가장 가까운 과녁이 되게 한다
    const post = sim.positionOf('sword'), f = sim.facingOf('sword');
    m.wx = post.x + Math.sin(f) * 3; m.wy = post.y + Math.cos(f) * 3;
    const weak = companionSword({ power: 3, raidBleed: 0.5 });
    let second: { damage: number } | null = null;
    for (let i = 0; i < 20 / DT && !second; i++) {
      const hits = swordHits(sim.step(weak, DT), shots).filter(e => e.monsterId === m.id);
      if (hits.length) second = hits[0];
    }
    expect(second).not.toBeNull();
    expect(second!.damage).toBeLessThan(hit.damage);
    const now = sim.bleedOf(m);
    expect(now.dps).toBeCloseTo(hit.damage * 0.5, 6);
    expect(now.left).toBeCloseTo(3, 6);
  });

  it('bleed kill gives the monster\'s gold once', () => {
    const sim = mk();
    const { m } = untilSwordHit(sim, companionSword({ raidBleed: 0.5 }));
    m.hp = 1;
    const es: SimEvent[] = [];
    for (let i = 0; i < 4 / DT; i++) es.push(...sim.step(idle({ raidBleed: 0.5 }), DT));
    const kills = es.filter(e => e.type === 'kill' && e.monsterId === m.id);
    expect(kills).toHaveLength(1);
    expect(kills[0]).toMatchObject({ gold: m.gold, by: 'sword' });
    expect(m.alive).toBe(false);
  });

  it('no bleed when raidBleed is 0', () => {
    const sim = mk();
    const { m } = untilSwordHit(sim, companionSword());
    const hp0 = m.hp;
    for (let i = 0; i < 2 / DT; i++) sim.step(idle(), DT);
    expect(m.hp).toBe(hp0);
    expect(sim.bleedOf(m).dps).toBe(0);
  });

  it('the player\'s own raid shot does not bleed', () => {
    const sim = mk();
    const stats = mkStats(['sword'], 'sword', { raidBleed: 0.5, raidShove: 5 });
    const hit = new Set<number>();
    for (let i = 0; i < 30 / DT && hit.size === 0; i++) {
      if (i % 30 === 0) sim.fire(stats, { ox: 0, oy: 0, bearing: sim.bearing, chargeRatio: 1, pitch: 0 });
      for (const e of sim.step(stats, DT)) if (e.type === 'hit') hit.add(e.monsterId);
    }
    expect(hit.size).toBeGreaterThan(0);
    for (const id of hit) expect(sim.bleedOf(sim.monsters[id]).dps).toBe(0);
  });
});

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
      return sim;
    };
    const push = mkBoss(), still = mkBoss();
    const boss = push.monsters.find(m => m.boss)!;
    const a = untilSwordHit(push, companionSword({ raidShove: 10, raidBleed: 0.1 }), 120);
    const b = untilSwordHit(still, companionSword({ raidBleed: 0.1 }), 120);
    expect(a.m.id).toBe(boss.id);
    expect(b.m.id).toBe(boss.id);
    // 우두머리도 피는 흘린다
    expect(push.bleedOf(boss).dps).toBeGreaterThan(0);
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
      if (w > 10 && w < 60 && slanted(k) && found++ >= skip) { a = k; wall = w; break; }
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
    const segs: Seg[] = [], hits: SimEvent[] = [];
    let end: Extract<SimEvent, { type: 'projEnd' }> | null = null, step = 0, lastD = 0;
    for (let i = 0; i < seconds / DT && !end; i++) {
      const es = sim.step(stats, DT);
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
    return { id, segs, hits, end, step };
  };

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

  it('ricochet: the player\'s own raid arrow does not bounce', () => {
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
    expect(segs).toHaveLength(1);
    expect(end?.reason).toBe('terrain');
    expect(end!.d).toBeCloseTo(wall, 3);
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
    const shots = (sim: RaidSim, stats: PartyStats) => {
      let n = 0;
      for (let i = 0; i < 2 / DT; i++) for (const e of sim.step(stats, DT)) if (e.type === 'launch' && e.cls === 'archer') n++;
      return n;
    };
    expect(shots(mkFar(), companionArcher())).toBe(0);
    expect(shots(mkFar(), tower)).toBeGreaterThan(0);
  });
});
