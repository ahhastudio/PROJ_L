import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { RaidSim, raidSize } from '../../src/sim/raid';
import { monsterGold, monsterHp } from '../../src/sim/spawn';
import type { ClassId, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const r = b.raid;
const DT = 1 / b.simHz;
const ALL: ClassId[] = ['sword', 'archer', 'mage', 'priest'];
const FULL = (bearing: number) => ({ ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0 });
const range = (m: Monster) => Math.hypot(m.wx, m.wy);
const off = (m: Monster, bearing: number) => {
  const a = Math.atan2(m.wx, m.wy) - bearing;
  return Math.atan2(Math.sin(a), Math.cos(a));
};

function mkStats(active: ClassId[], over: Partial<PartyStats> = {}): PartyStats {
  return {
    active, main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}
const wide = (): PartyStats => mkStats(['sword'], { sword: { power: 1e12, halfWidth: 1000, keep: 0 } });

function run(sim: RaidSim, stats: PartyStats, seconds = 200): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < seconds / DT && sim.outcome === 'ongoing'; i++) all.push(...sim.step(stats, DT));
  return all;
}
/** 작은 습격(단위 테스트용). 전체 체력과 누수 한도는 마릿수에 비례해 같다. */
const N = 3000;
const firstLeakLimit = N * (r.difficulty[0].leakShare ?? r.leakShare);
const mk = (index: number, seed: number, over: { count?: number; map?: string; bearing?: number; mirror?: boolean } = {}) =>
  new RaidSim(data, index, seed, null, undefined, undefined, { count: N, ...over });
const cellOf = (sim: RaidSim, x: number, y: number) => { const l = sim.grid.local(x, y); return sim.grid.index(l.x, l.d); };
/** 동료(포탑처럼 한 방향으로 쏜다)를 몬스터 쪽으로 돌려 세운다 */
const aimAt = (sim: RaidSim, m: { wx: number; wy: number }, key: ClassId = 'archer') => {
  const p = sim.positionOf(key);
  expect(sim.turn(key, Math.atan2(m.wx - p.x, m.wy - p.y))).toBe(true);
};
/** 동료가 바라보는 쪽 dist m 앞에 멈춘(죽지 않는) 몬스터 하나만 남긴다 */
const ahead = (sim: RaidSim, dist: number, key: ClassId = 'archer') => {
  const p = sim.positionOf(key), f = sim.facingOf(key), m = sim.monsters[0];
  dist = Math.min(dist, sim.shotLimit(p.x, p.y, f) - 2);
  sim.monsters.forEach((o, i) => { o.alive = i === 0; });
  m.wx = p.x + Math.sin(f) * dist; m.wy = p.y + Math.cos(f) * dist; m.frozen = 1e9; m.hp = m.maxHp = 1e12; m.queued = false;
  return m;
};
const launches = (es: SimEvent[]) => es.flatMap((e) => (e.type === 'launch' ? [e.cls] : []));

describe('습격의 크기', () => {
  it('난이도별 규모를 적용하고 이후 물량은 countCap까지 증가한다', () => {
    const n = r.difficulty.length, last = r.difficulty[n - 1];
    r.difficulty.forEach(({ count }, i) => expect(raidSize(i, data).count).toBe(count));
    expect(raidSize(n, data).count).toBe(Math.min(r.countCap, Math.round(last.count * r.countGrowth)));
    expect(raidSize(50, data).count).toBe(r.countCap);
    expect(raidSize(50, data).hpFactor).toBe(r.hpFactorCap);
    expect(raidSize(n + 1, data).hpFactor).toBeCloseTo(last.hpFactor * r.hpGrowth ** 2, 6);
  });

  it('몬스터 하나의 체력·골드는 budget 마리 몫을 마릿수로 나눈 것', () => {
    r.difficulty.forEach((stage, i) => {
      const gate = data.zones.gatekeepers[stage.gateIndex];
      const sim = new RaidSim(data, i, 3);
      expect(sim.monsters).toHaveLength(stage.count);
      const share = stage.budget / stage.count;
      const zone = data.zones.zones.find((z) => z.from === gate)!;
      for (const m of sim.monsters.slice(0, 50)) {
        expect(zone.types).toContain(m.type);
        expect(m.maxHp).toBeCloseTo(monsterHp(m.type, gate, data) * stage.hpFactor * share, 6);
        expect(m.gold).toBeCloseTo(monsterGold(m.type, data) * share, 6);
      }
    });
  });

  it('씨앗이 같으면 같고 다르면 다르다', () => {
    expect(mk(2, 77).monsters).toEqual(mk(2, 77).monsters);
    expect(mk(2, 77).bearing).not.toBe(mk(2, 78).bearing);
  });
});

describe('물결', () => {
  it('먼 쪽 웅덩이와 길의 빈 땅에서 출발하고, 모두 집까지 이어진다', () => {
    r.difficulty.forEach((_, i) => {
      const sim = mk(i, 5);
      for (const m of sim.monsters) {
        const at = sim.grid.local(m.wx, m.wy), c = sim.grid.index(at.x, at.d);
        expect(at.d).toBeGreaterThan(100);
        // 처음 자리에 다 들어가지 않으면 맵 밖에 줄을 선다
        if (m.queued) { expect(c).toBe(-1); continue; }
        expect(sim.grid.hp[c]).toBe(0);
        expect(sim.grid.distance[c]).toBeLessThan(65535);
      }
    });
  });

  it('집 쪽으로 다가오고 벽 속으로 들어가지 않는다', () => {
    const sim = mk(1, 5);
    const mean = () => sim.monsters.reduce((a, m) => a + range(m), 0) / sim.monsters.length;
    const before = mean();
    for (let k = 0; k < 18 * 20; k++) {
      sim.step(mkStats(['sword']), 1 / 20);
      if (k % 10 === 0) expect(sim.monsters.filter(m => m.alive && sim.grid.hp[cellOf(sim, m.wx, m.wy)]).length).toBe(0);
    }
    expect(mean()).toBeLessThan(before - 40);
  });

  it('한곳에 겹친 무리는 저절로 옆으로 번진다', () => {
    const sim = mk(0, 5);
    const w = { x: Math.sin(sim.bearing) * 210, y: Math.cos(sim.bearing) * 210 };
    // 웨이브 규모와 관계없이 2m 사각형 한곳에 겹쳐 둔다.
    sim.monsters.forEach((m, i) => { m.wx = w.x + (i % 10) * 0.2; m.wy = w.y + (Math.floor(i / 10) % 10) * 0.2; });
    const spread = () => {
      const xs = sim.monsters.map((m) => m.wx), ys = sim.monsters.map((m) => m.wy);
      return (Math.max(...xs) - Math.min(...xs)) + (Math.max(...ys) - Math.min(...ys));
    };
    const s0 = spread();
    run(sim, mkStats(['sword']), 5);
    expect(spread()).toBeGreaterThan(s0 * 1.5);
  });

  it('폭발은 살아남은 무리를 바깥으로 민다', () => {
    const sim = mk(0, 6), quiet = mk(0, 6);
    // 집에서 곧게 트인 길 위에 모아 두고 그 한가운데를 터뜨린다
    let a = sim.bearing;
    for (let k = 0; sim.shotLimit(0, 0, a) < 70; k++) a = sim.bearing + (k % 2 ? 1 : -1) * k * .005;
    for (const s of [sim, quiet]) s.monsters.forEach((m, i) => { m.wx = Math.sin(a) * (45 + (i % 30) * .1); m.wy = Math.cos(a) * (45 + (i % 30) * .1); });
    const stats = mkStats(['mage'], { main: 'mage', mage: { power: 1e-6, halfWidth: 4, radius: 25, cost: 1 } });
    sim.fire(stats, FULL(a), ['mage']);
    run(sim, stats, 1);
    run(quiet, stats, 1);
    const moved = sim.monsters.map((m, i) => Math.hypot(m.wx - quiet.monsters[i].wx, m.wy - quiet.monsters[i].wy));
    expect(Math.max(...moved)).toBeGreaterThan(0.5);
  });

  it('매 단계 뒤 살아 있는 몬스터의 d는 집에서의 거리, x는 0', () => {
    const sim = mk(0, 4);
    const stats = mkStats(ALL);
    sim.fire(stats, FULL(sim.bearing), ['sword']);
    for (let i = 0; i < 40; i++) {
      sim.step(stats, 1 / 20);
      expect(sim.monsters.filter(m => m.alive && (Math.abs(m.d - range(m)) > 1e-9 || m.x !== 0)).length).toBe(0);
    }
  });
});

describe('이기고 지기', () => {
  it('방어자가 없으면 조금씩 새어 들어 leakShare를 넘을 때 진다', () => {
    const sim = mk(0, 1);
    const es = run(sim, mkStats([]));
    expect(sim.outcome).toBe('fail');
    const leaks = es.filter((e) => e.type === 'raidLeak').length;
    expect(leaks).toBeGreaterThanOrEqual(firstLeakLimit);
    expect(sim.house).toBe(0);
    expect(es.filter((e) => e.type === 'raidBreach')).toHaveLength(1);
    expect(es[es.length - 1]).toEqual({ type: 'finished' });
    expect(sim.result()).toEqual({ kills: 0, gold: 0 });
  });

  it('몇 마리 새어도 나머지를 다 잡으면 이긴다(집은 그만큼 어질러진다)', () => {
    const sim = mk(0, 1);
    sim.monsters.slice(0, 5).forEach((m) => { m.wx = 0; m.wy = b.yardRadius; });
    run(sim, wide(), 0.1);
    expect(sim.house).toBeCloseTo(1 - 5 / firstLeakLimit, 6);
    // 장애물 안쪽까지 다가온 적을 한 번에 정리한다.
    for (const m of sim.monsters) if (m.alive) { m.wx = Math.sin(sim.bearing) * 25; m.wy = Math.cos(sim.bearing) * 25; }
    sim.fire(wide(), FULL(sim.bearing), ['sword']);
    run(sim, wide());
    expect(sim.outcome).toBe('success');
    expect(sim.result().kills).toBe(N - 5);
  });

  it('이기면 골드에 rewardMult를 곱하고 더 움직이지 않는다', () => {
    const sim = mk(0, 1);
    for (const m of sim.monsters) { m.wx = Math.sin(sim.bearing) * 25; m.wy = Math.cos(sim.bearing) * 25; }
    sim.fire(wide(), FULL(sim.bearing), ['sword']);
    const es = run(sim, wide());
    expect(sim.outcome).toBe('success');
    const gold = es.reduce((s, e) => (e.type === 'kill' ? s + e.gold : s), 0);
    expect(sim.result().gold).toBeCloseTo(gold * r.rewardMult, 6);
    expect(sim.step(wide(), DT)).toEqual([]);
  });
});

describe('발사', () => {
  it('마당 주인공에 관계없이 매 주기 검사·궁수·마법사가 한 번씩 발사하고 성직자는 축복한다', () => {
    for (const main of ALL) {
      const sim = mk(0, 1);
      const stats = mkStats(ALL, { main });
      expect(launches(run(sim, stats, 2 * r.companionInterval))).toEqual(['sword', 'archer', 'mage', 'sword', 'archer', 'mage']);
      // 던질 상대가 없으면 유탄을 든 채 기다린다
      expect(sim.secondsToShot('priest')).toBe(0);
    }
  });

  it('배치된 궁수는 자기 자리에서 스스로 쏜다', () => {
    const sim = mk(0, 1);
    const stats = mkStats(['archer']);
    sim.step(stats, DT);
    const post = sim.positionOf('archer');
    ahead(sim, 60);
    const es: SimEvent[] = [];
    for (let i = 0; i < 25 / DT && launches(es).length === 0; i++) es.push(...sim.step(stats, DT));
    expect(launches(es)).toEqual(['archer']);
    const p = sim.projectiles[0];
    expect([p.ox, p.oy]).toEqual([post.x, post.y]);
    expect(Math.max(...sim.monsters.map((m) => r.companionRange.archer - Math.hypot(m.wx - p.ox, m.wy - p.oy)))).toBeGreaterThanOrEqual(0);
    // 바라보는 쪽으로 곧게 쏘고 조준 덤이 붙는다
    expect(p.bearing).toBeCloseTo(sim.facingOf('archer'), 9);
    expect(p.power).toBeCloseTo(60 * b.minChargeMult * r.companionPower * r.aim.power, 6);
  });

  it('성직자의 자리 둘레에서는 적이 느려진다', () => {
    const slow = mk(0, 1), fast = mk(0, 1);
    for (const sim of [slow, fast]) {
      const p = sim.positionOf('priest');
      sim.monsters[0].wx = p.x; sim.monsters[0].wy = p.y;
    }
    const d0 = range(slow.monsters[0]);
    slow.step(mkStats(['sword', 'priest'], { priest: { ...mkStats([]).priest, power: 0.001 } }), DT);
    fast.step(mkStats(['sword']), DT);
    expect(d0 - range(slow.monsters[0])).toBeLessThan((d0 - range(fast.monsters[0])) * 0.8);
  });

  it('합동기는 신수가 보이게 unionSpeed보다 빨리 날지 않는다', () => {
    const sim = mk(0, 1);
    const stats = mkStats(['sword', 'mage']);
    sim.fire(stats, FULL(sim.bearing), ['sword', 'mage']);
    run(sim, stats, 0.5);
    const p = sim.projectiles.find((x) => x.union)!;
    expect(p.d).toBeCloseTo(r.unionSpeed * 0.5, 3);
  });

  it('끝난 기술은 목록에 쌓이지 않는다', () => {
    const sim = mk(0, 1);
    const stats = mkStats(['sword']);
    for (let i = 0; i < 20; i++) { sim.fire(stats, FULL(sim.bearing + Math.PI), ['sword']); run(sim, stats, 0.5); }
    expect(sim.projectiles.length).toBeLessThan(4);
  });
});

describe('집 업그레이드', () => {
  const house = (x: Partial<PartyStats['house']>, active: ClassId[] = ['sword']) => mkStats(active, { house: { ...mkStats([]).house, ...x } });
  const atDoor = (n: number) => {
    const sim = mk(0, 1);
    sim.monsters.forEach((m, i) => { if (i < n) { m.wx = Math.sin(i) * b.yardRadius; m.wy = Math.cos(i) * b.yardRadius; } });
    return sim;
  };
  const limit = firstLeakLimit;

  it('벽이 튼튼할수록 같은 수가 새어도 덜 어질러진다', () => {
    const sim = atDoor(5);
    sim.step(house({ hp: 2 }), DT);
    expect(sim.house).toBeCloseTo(1 - 5 / (limit * 2), 6);
    expect(sim.fence).toBeNull();
  });

  it('울타리가 버티는 동안은 아무도 새지 않고, 무너지면 샌다', () => {
    const sim = atDoor(40);
    const stats = house({ fence: 1 });
    const es = run(sim, stats, 0.2);
    expect(es.some((e) => e.type === 'raidLeak')).toBe(false);
    expect(sim.house).toBe(1);
    expect(sim.fence).toBeGreaterThan(0);
    expect(sim.fence).toBeLessThan(1);
    // 40마리가 갉으면 limit × fenceSeconds ÷ 40초에 무너진다
    run(sim, stats, (limit * r.fenceSeconds) / 40 + 0.5);
    expect(sim.fence).toBe(0);
    expect(sim.house).toBeLessThan(1);
  }, 20_000);

  it('가시 울타리는 매달린 몬스터를 초당 최대 체력의 spikes만큼 찌른다(울타리가 있을 때만)', () => {
    const sim = atDoor(3);
    run(sim, house({ fence: 50, spikes: 0.5 }), 1);
    expect(sim.monsters[0].hp).toBeCloseTo(sim.monsters[0].maxHp * 0.5, 1);
    expect(sim.monsters[10].hp).toBe(sim.monsters[10].maxHp);
    run(sim, house({ fence: 50, spikes: 0.5 }), 1.2);
    expect(sim.monsters[0].alive).toBe(false);
    expect(sim.result().kills).toBe(3);
  });

  it('망루가 있으면 동료가 더 자주 쏜다', () => {
    const count = (tower: number) => {
      const sim = mk(3, 1), stats = house({ tower }, ['sword', 'archer']);
      sim.step(stats, DT);
      ahead(sim, 60);
      return launches(run(sim, stats, 8)).length;
    };
    expect(count(0.5)).toBeGreaterThan(count(1) * 1.6);
  });
});

describe('습격 미로', () => {
  /** 집에서 벽까지 곧게 쏠 수 있는 방향과 그 벽 뒤의 몬스터 하나 */
  const behindWall = () => {
    const sim = mk(0, 4, { map: 'pine_fork', bearing: 0 });
    let bearing = 0, d = Infinity;
    for (let a = -1.2; a < 1.2 && !(d > 32 && d < 90); a += .01) { bearing = a; d = sim.shotLimit(0, 0, a); }
    const at = (dist: number) => ({ wx: Math.sin(bearing) * dist, wy: Math.cos(bearing) * dist });
    sim.monsters.forEach((m, i) => { if (i > 1) m.alive = false; });
    Object.assign(sim.monsters[0], at(d + 8));
    Object.assign(sim.monsters[1], at(d + 100));
    return { sim, bearing, d };
  };
  const strong = { power: 1e9, halfWidth: 2.5 };

  it.each(['sword', 'archer'] as const)('%s 기술은 벽 앞에서 멈추고 벽을 깎는다', main => {
    const { sim, bearing, d } = behindWall();
    const stats = mkStats(['sword'], { sword: { ...strong, keep: 0 } });
    stats.main = main;
    stats.active = [main];
    stats.flightSpeed = 10000;
    const hp = sim.grid.hp.reduce((a, v) => a + (v < 255 ? v : 0), 0);
    sim.fire(stats, FULL(bearing), [main]);
    const end = run(sim, stats, .4).find(e => e.type === 'projEnd');
    expect(end?.reason).toBe('terrain');
    expect(end?.d).toBeCloseTo(d, 0);
    expect(sim.monsters[0].alive).toBe(true);
    expect(sim.grid.hp.reduce((a, v) => a + (v < 255 ? v : 0), 0)).toBeLessThan(hp);
  });

  it('같은 곳을 계속 쏘면 벽이 뚫려 뒤의 적도 맞는다', () => {
    const { sim, bearing } = behindWall();
    const stats = mkStats(['sword'], { sword: { ...strong, keep: 0 }, flightSpeed: 10000 });
    for (let k = 0; k < 40 && sim.monsters[0].alive; k++) { sim.fire(stats, FULL(bearing), ['sword']); run(sim, stats, .3); }
    expect(sim.monsters[0].alive).toBe(false);
  });

  it('파이어볼은 벽 앞에서 터지고 뒤편의 적은 보호된다', () => {
    const { sim, bearing, d } = behindWall();
    const stats = { ...mkStats(['mage'], { mage: { power: 1e9, halfWidth: 2, radius: 4, cost: 1 } }), main: 'mage' as const };
    sim.fire(stats, FULL(bearing), ['mage']);
    const boom = run(sim, stats, 0.4).find((e) => e.type === 'explode');
    expect(boom?.d).toBeCloseTo(d, 0);
    expect(sim.monsters[0].alive).toBe(true);
  });

  it('동료는 적이 벽 너머에만 있어도 발사하며 벽을 관통하지 않는다', () => {
    const sim = mk(0, 4, { map: 'pine_fork', bearing: 0 });
    const post = sim.positionOf('archer');
    let a = 0, wall = Infinity;
    for (let k = -3; k < 3 && !(wall > 6 && wall < 60); k += .01) { a = k; wall = sim.shotLimit(post.x, post.y, a); }
    sim.monsters.forEach((m, i) => { if (i > 1) m.alive = false; });
    for (const m of sim.monsters.slice(0, 2)) { m.wx = post.x + Math.sin(a) * (wall + 8); m.wy = post.y + Math.cos(a) * (wall + 8); m.frozen = 1e9; }
    expect(sim.turn('archer', a)).toBe(true);
    const stats = mkStats(['sword', 'archer']);
    const es = run(sim, stats, .7);
    expect(launches(es)).toContain('archer');
    expect(es.some(e => e.type === 'hit')).toBe(false);
    const near = sim.monsters[1];
    near.wx = post.x + Math.sin(a) * Math.min(4, wall / 2); near.wy = post.y + Math.cos(a) * Math.min(4, wall / 2);
    expect(launches(run(sim, stats, 1.3))).toContain('archer');
  });

  it('기본 자리는 어느 맵에서나 빈 땅이다', () => {
    for (const map of data.raidMaps) for (const seed of [1, 2]) {
      const sim = mk(0, seed, { map: map.id, count: 10 });
      for (const p of sim.posts) expect(sim.grid.hp[cellOf(sim, p.x, p.y)], map.id).toBe(0);
    }
  });

  it('지키지 않으면 끼어 멈추는 몬스터 없이 모두 집에 닿는다', () => {
    for (const map of ['pine_ring', 'kingdom_gate3']) {
      const sim = mk(1, 5, { map });
      const stats = mkStats(['sword'], { house: { ...mkStats([]).house, hp: 1e9 } });
      for (let t = 0; t < 120 && sim.monsters.some(m => m.alive); t += .05) sim.step(stats, .05);
      expect(sim.monsters.filter((m) => m.alive).length, map).toBe(0);
    }
  }, 60000);
});

describe('자유 배치', () => {
  const at = (sim: RaidSim, x: number, d: number) => sim.grid.world(sim.grid.mirror ? -x : x, d);
  it('전장의 먼 빈 땅에 놓고, 벽·맵 밖·집 안·다른 것 바로 옆은 거절한다', () => {
    const sim = mk(0, 1, { map: 'pine_fork', bearing: 0, count: 10 });
    const g = sim.grid;
    const open = at(sim, 0, 40), wall = at(sim, 40, 40);
    expect(g.hp[g.index(0, 40)]).toBe(0);
    expect(g.hp[g.index(40, 40)]).toBeGreaterThan(0);
    expect(sim.placeAt('archer', open.wx, open.wy)).toBe(false); // 베개의 기본 자리 바로 옆
    expect(sim.placeAt('archer', open.wx, open.wy, ['archer', 'mage'])).toBe(true);
    expect(sim.positionOf('archer')).toEqual({ x: open.wx, y: open.wy });
    expect(sim.placeAt('mage', wall.wx, wall.wy)).toBe(false);
    const far = at(sim, 0, 110);
    expect(sim.placeAt('mage', far.wx, far.wy)).toBe(true);
    expect(sim.placeAt('mage', 0, g.depth + 1)).toBe(false);
    expect(sim.placeAt('mage', NaN, 100)).toBe(false);
    expect(sim.placeAt('mage', 0, b.yardRadius - 1)).toBe(false);
    expect(sim.placeAt('mage', open.wx + 1, open.wy)).toBe(false);
    expect(sim.placeAt('mage', open.wx + 1, open.wy, ['mage', 'sword'])).toBe(true);
  });

  it.each(['pine_fork', 'maple_stream', 'snow_canyon'])('%s 전장 끝에 놓은 주인공과 장치의 자리를 뒤집힌 맵에서도 복원한다', map => {
    const sim = mk(0, 1, { map, bearing: 0, count: 10 });
    const d = sim.grid.depth - 12;
    expect(sim.placeAt('sword', 21, d)).toBe(true);
    expect(sim.placeAt('pillow', -37, d)).toBe(true);
    const other = new RaidSim(data, 0, 2, null, sim.layout(), undefined, { map, bearing: 1.3, mirror: true, count: 10 });
    expect(other.layout().sword).toEqual([21, d]);
    expect(other.layout().pillow).toEqual([-37, d]);
  });

  it('기본 자리는 어느 맵·뒤집기에서도 놓을 수 있는 서로 떨어진 빈 땅이다', () => {
    for (const map of data.raidMaps) for (const mirror of [false, true]) {
      const sim = mk(0, 1, { map: map.id, count: 10, mirror });
      const keys = ['sword', 'archer', 'mage', 'priest', 'pillow', 'clock', 'fan'] as const;
      for (const k of keys) { const p = sim.positionOf(k); expect(sim.canPlace(k, p.x, p.y), `${map.id} ${k}`).toBe(true); }
    }
  });

  it('배치는 맵 좌표로 저장되고 좌우가 뒤집힌 같은 맵에서는 뒤집힌 자리로 돌아온다', () => {
    const a = mk(0, 1, { map: 'maple_bends', bearing: 0.4, count: 10 });
    const w = at(a, -18, 34);
    expect(a.placeAt('archer', w.wx, w.wy)).toBe(true);
    const layout = a.layout();
    expect(layout.archer![0]).toBeCloseTo(-18, 1);
    expect(layout.archer![1]).toBeCloseTo(34, 1);
    const b2 = new RaidSim(data, 0, 2, null, layout, undefined, { map: 'maple_bends', bearing: 2.1, count: 10, mirror: true });
    const p = b2.positionOf('archer'), l = b2.grid.local(p.x, p.y);
    expect(l.x).toBeCloseTo(18, 1);
    expect(l.d).toBeCloseTo(34, 1);
  });

  it('없는 영웅의 기본 자리 옆에 둔 물건도 다음 습격에 그 자리로 돌아온다', () => {
    const present = ['sword', 'pillow'] as const;
    const a = mk(0, 1, { map: 'pine_fork', bearing: 0, count: 10 });
    const arch = a.positionOf('archer');
    let spot: { x: number; y: number } | null = null;
    for (let t = 0; t < 6.28 && !spot; t += .2) {
      const x = arch.x + 1.5 * Math.sin(t), y = arch.y + 1.5 * Math.cos(t);
      if (a.placeAt('pillow', x, y, [...present])) spot = { x, y };
    }
    expect(spot).not.toBeNull();
    const b2 = new RaidSim(data, 0, 2, null, undefined, undefined, { map: 'pine_fork', bearing: 0, count: 10 });
    b2.applyLayout(a.layout(), [...present]);
    expect(b2.positionOf('pillow').x).toBeCloseTo(spot!.x, 1);
    expect(b2.positionOf('pillow').y).toBeCloseTo(spot!.y, 1);
  });

  it('놓을 수 없는 저장 자리는 기본 자리로 돌아간다', () => {
    const fresh = mk(0, 1, { map: 'pine_fork', bearing: 0, count: 10 }).layout();
    const bad = new RaidSim(data, 0, 1, null, { sword: [40, 40], fan: [0, 500], archer: [NaN, 3] } as never, undefined, { map: 'pine_fork', bearing: 0, count: 10 });
    expect(bad.layout()).toEqual(fresh);
  });

  it('벽 바로 옆에 둔 동료도 앞의 적을 쏜다', () => {
    const sim = mk(0, 1, { map: 'pine_fork', bearing: 0, count: 2 });
    const g = sim.grid;
    // 길 가장자리(오른쪽이 벽)인 칸
    let edge = { x: 0, d: 40 };
    while (!g.hp[g.index(edge.x + 2, edge.d)]) edge = { x: edge.x + 2, d: edge.d };
    const w = at(sim, edge.x, edge.d);
    expect(sim.placeAt('archer', w.wx, w.wy, ['archer'])).toBe(true);
    const m = sim.monsters[0];
    sim.monsters[1].alive = false;
    const f = at(sim, edge.x - 3, edge.d + 12);
    m.wx = f.wx; m.wy = f.wy; m.frozen = 1e9;
    aimAt(sim, m);
    expect(launches(run(sim, mkStats(['sword', 'archer']), 2))).toContain('archer');
  });
});

describe('습격 종류', () => {
  it('모든 습격이 지역 미로를 쓴다: 기사단은 왕국, 총공격은 다섯 갈래 왕국', () => {
    const sector = (i: number, seed: number) => mk(i, seed, { count: 10 });
    for (let seed = 1; seed < 12; seed++) {
      const sim = sector(seed % 4, seed);
      expect(sim.grid.theme).toBe(data.raidMaps.find(m => m.id === sim.mapId)!.theme);
    }
    const knights = new RaidSim(data, 0, 1, 'knights', undefined, undefined, { count: 10 });
    expect(knights.grid.theme).toBe('kingdom');
    const all = new RaidSim(data, 0, 1, 'allKnights', undefined, undefined, { count: 10 });
    expect(all.mapId).toBe('kingdom_gate5');
  });

  it('용은 벽 위로 날아온다', () => {
    const sim = new RaidSim(data, 0, 1, 'dragon', undefined, undefined, { count: 10 });
    const boss = sim.monsters.find(m => m.boss)!;
    const d0 = range(boss);
    run(sim, mkStats(['sword'], { house: { ...mkStats([]).house, hp: 1e9 } }), 5);
    expect(d0 - range(boss)).toBeGreaterThan(5 * r.walkSpeed * .9);
  });
});
