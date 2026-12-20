import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RaidSim } from '../../src/sim/raid';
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
