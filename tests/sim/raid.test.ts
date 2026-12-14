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
    priest: { reach: 0, powerSave: 0.25, demonDps: 0, power: 100, halfWidth: 3, demonMult: 1, range: 1e5 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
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
const launches = (es: SimEvent[]) => es.flatMap((e) => (e.type === 'launch' ? [e.cls] : []));

describe('습격의 크기', () => {
  it('네 번은 counts 그대로, 그 뒤로는 점점 많아지되 countCap까지', () => {
    r.counts.forEach((n, i) => expect(raidSize(i, data).count).toBe(n));
    expect(raidSize(4, data).count).toBe(Math.min(r.countCap, Math.round(r.counts[3] * r.endlessCount)));
    expect(raidSize(50, data).count).toBe(r.countCap);
    expect(raidSize(5, data).hpFactor).toBeCloseTo(r.hpFactors[3] * r.endlessHp ** 2, 6);
  });

  it('몬스터 하나의 체력·골드는 budget 마리 몫을 마릿수로 나눈 것', () => {
    data.zones.gatekeepers.forEach((gate, i) => {
      const sim = new RaidSim(data, i, 3);
      expect(sim.monsters).toHaveLength(r.counts[i]);
      const share = r.budget[i] / r.counts[i];
      const zone = data.zones.zones.find((z) => z.from === gate)!;
      for (const m of sim.monsters.slice(0, 50)) {
        expect(zone.types).toContain(m.type);
        expect(m.maxHp).toBeCloseTo(monsterHp(m.type, gate, data) * r.hpFactors[i] * share, 6);
        expect(m.gold).toBeCloseTo(monsterGold(m.type, gate, data) * share, 6);
      }
    });
  });

  it('씨앗이 같으면 같고 다르면 다르다', () => {
    expect(new RaidSim(data, 2, 77).monsters).toEqual(new RaidSim(data, 2, 77).monsters);
    expect(new RaidSim(data, 2, 77).bearing).not.toBe(new RaidSim(data, 2, 78).bearing);
  });
});

describe('물결', () => {
  it('멀리서 시작하고 중앙과 양쪽을 모두 채운 넓은 전선으로 몰려온다', () => {
    r.counts.forEach((_, i) => {
      const sim = new RaidSim(data, i, 5);
      expect(sim.streams).toHaveLength(r.streams[i]);
      const bins = new Array(8).fill(0);
      for (const m of sim.monsters) {
        expect(range(m)).toBeGreaterThanOrEqual(r.startMin - 1e-6);
        expect(range(m)).toBeLessThanOrEqual(r.startMax + 1e-6);
        const a = off(m, sim.bearing);
        expect(Math.abs(a)).toBeLessThanOrEqual(r.frontHalf);
        bins[Math.floor((a / r.frontHalf + 1) * 4)]++;
      }
      expect(Math.min(...bins)).toBeGreaterThan(sim.monsters.length * .06);
      for (const s of sim.streams) expect(Math.abs(off({ wx: Math.sin(s), wy: Math.cos(s) } as Monster, sim.bearing))).toBeLessThanOrEqual(r.spread + 1e-6);
    });
  });

  it('모두 집 쪽으로 다가오고 바위 속으로 들어가지 않는다', () => {
    const sim = new RaidSim(data, 1, 5);
    const before = sim.monsters.map(range);
    run(sim, mkStats(['sword']), 10);
    const after = sim.monsters.map(range);
    expect(after.every((d, i) => d < before[i])).toBe(true);
    run(sim, mkStats(['sword']), 8);
    expect(sim.rocks.length).toBeGreaterThan(0);
    for (const m of sim.monsters) if (m.alive) for (const k of sim.rocks) {
      expect(Math.hypot(m.wx - k.x, m.wy - k.y)).toBeGreaterThan(k.r - 0.5);
    }
  });

  it('한곳에 겹친 무리는 저절로 옆으로 번진다', () => {
    const sim = new RaidSim(data, 0, 5);
    const w = { x: Math.sin(sim.bearing) * 150, y: Math.cos(sim.bearing) * 150 };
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
    const sim = new RaidSim(data, 0, 6), quiet = new RaidSim(data, 0, 6); // 성문이 열린 중앙을 겨눈다
    const stats = mkStats(['mage'], { main: 'mage', mage: { power: 1e-6, halfWidth: 4, radius: 25, cost: 1 } });
    sim.fire(stats, FULL(sim.bearing));
    run(sim, stats, 1);
    run(quiet, stats, 1);
    const moved = sim.monsters.map((m, i) => Math.hypot(m.wx - quiet.monsters[i].wx, m.wy - quiet.monsters[i].wy));
    expect(Math.max(...moved)).toBeGreaterThan(0.5);
  });

  it('매 단계 뒤 살아 있는 몬스터의 d는 집에서의 거리, x는 0', () => {
    const sim = new RaidSim(data, 0, 4);
    const stats = mkStats(ALL);
    sim.fire(stats, FULL(sim.bearing));
    for (let i = 0; i < 200; i++) {
      sim.step(stats, DT);
      for (const m of sim.monsters) if (m.alive) { expect(m.d).toBeCloseTo(range(m), 9); expect(m.x).toBe(0); }
    }
  });
});

describe('이기고 지기', () => {
  it('가만히 있으면 조금씩 새어 들어 leakShare를 넘을 때 진다', () => {
    const sim = new RaidSim(data, 0, 1);
    const es = run(sim, mkStats(['sword']));
    expect(sim.outcome).toBe('fail');
    const leaks = es.filter((e) => e.type === 'raidLeak').length;
    expect(leaks).toBeGreaterThanOrEqual(r.counts[0] * r.leakShare);
    expect(sim.house).toBe(0);
    expect(es.filter((e) => e.type === 'raidBreach')).toHaveLength(1);
    expect(es[es.length - 1]).toEqual({ type: 'finished' });
    expect(sim.result()).toEqual({ kills: 0, gold: 0 });
  });

  it('몇 마리 새어도 나머지를 다 잡으면 이긴다(집은 그만큼 어질러진다)', () => {
    const sim = new RaidSim(data, 0, 1);
    sim.monsters.slice(0, 5).forEach((m) => { m.wx = 0; m.wy = b.yardRadius; });
    run(sim, wide(), 0.1);
    expect(sim.house).toBeCloseTo(1 - 5 / (r.counts[0] * r.leakShare), 6);
    // 장애물 안쪽까지 다가온 적을 한 번에 정리한다.
    for (const m of sim.monsters) if (m.alive) { m.wx = Math.sin(sim.bearing) * 30; m.wy = Math.cos(sim.bearing) * 30; }
    sim.fire(wide(), FULL(sim.bearing));
    run(sim, wide());
    expect(sim.outcome).toBe('success');
    expect(sim.result().kills).toBe(r.counts[0] - 5);
  });

  it('이기면 골드에 rewardMult를 곱하고 더 움직이지 않는다', () => {
    const sim = new RaidSim(data, 0, 1);
    for (const m of sim.monsters) { m.wx = Math.sin(sim.bearing) * 30; m.wy = Math.cos(sim.bearing) * 30; }
    sim.fire(wide(), FULL(sim.bearing));
    const es = run(sim, wide());
    expect(sim.outcome).toBe('success');
    const gold = es.reduce((s, e) => (e.type === 'kill' ? s + e.gold : s), 0);
    expect(sim.result().gold).toBeCloseTo(gold * r.rewardMult, 6);
    expect(sim.step(wide(), DT)).toEqual([]);
  });
});

describe('발사', () => {
  it('플레이어의 발사에는 주인공만 쏜다', () => {
    for (const main of ALL) {
      const sim = new RaidSim(data, 0, 1);
      const stats = mkStats(ALL, { main });
      sim.fire(stats, FULL(sim.bearing));
      expect(launches(sim.step(stats, DT))).toEqual([main]);
    }
  });

  it('동료는 사거리 안에 적이 오면 자기 자리에서 스스로 쏜다', () => {
    const sim = new RaidSim(data, 0, 1);
    const stats = mkStats(['sword', 'archer']);
    const posts = sim.posts;
    sim.place('archer', 4);
    const es: SimEvent[] = [];
    for (let i = 0; i < 25 / DT && launches(es).length === 0; i++) es.push(...sim.step(stats, DT));
    expect(launches(es)).toEqual(['archer']);
    const p = sim.projectiles[0];
    expect([p.ox, p.oy]).toEqual([posts[4].x, posts[4].y]);
    expect(Math.max(...sim.monsters.map((m) => r.companionRange.archer - Math.hypot(m.wx - p.ox, m.wy - p.oy)))).toBeGreaterThanOrEqual(0);
    expect(p.power).toBeCloseTo(60 * b.minChargeMult * r.companionPower, 6);
  });

  it('동료의 자리는 겹치지 않고, 남의 자리에 놓으면 서로 바꾼다', () => {
    const sim = new RaidSim(data, 0, 1);
    const idx = () => ALL.map((c) => sim.postOf(c));
    expect(new Set(idx()).size).toBe(4);
    const [s, a] = [sim.postOf('sword'), sim.postOf('archer')];
    sim.place('sword', a);
    expect([sim.postOf('sword'), sim.postOf('archer')]).toEqual([a, s]);
    expect(new Set(idx()).size).toBe(4);
  });

  it('성직자의 자리 둘레에서는 적이 느려진다', () => {
    const slow = new RaidSim(data, 0, 1), fast = new RaidSim(data, 0, 1);
    for (const sim of [slow, fast]) {
      const p = sim.posts[sim.postOf('priest')];
      sim.monsters.forEach((m, i) => { if (i > 0) { m.wx *= 0.99; m.wy *= 0.99; } });
      sim.monsters[0].wx = p.x * 1.2; sim.monsters[0].wy = p.y * 1.2;
    }
    const d0 = range(slow.monsters[0]);
    slow.step(mkStats(['sword', 'priest'], { priest: { ...mkStats([]).priest, power: 0.001 } }), DT);
    fast.step(mkStats(['sword']), DT);
    expect(d0 - range(slow.monsters[0])).toBeLessThan((d0 - range(fast.monsters[0])) * 0.8);
  });

  it('합동기는 신수가 보이게 unionSpeed보다 빨리 날지 않는다', () => {
    const sim = new RaidSim(data, 0, 1);
    const stats = mkStats(['sword', 'mage']);
    sim.fire(stats, FULL(sim.bearing), ['sword', 'mage']);
    run(sim, stats, 0.5);
    const p = sim.projectiles.find((x) => x.union)!;
    expect(p.d).toBeCloseTo(r.unionSpeed * 0.5, 3);
  });

  it('끝난 기술은 목록에 쌓이지 않는다', () => {
    const sim = new RaidSim(data, 0, 1);
    const stats = mkStats(['sword']);
    for (let i = 0; i < 20; i++) { sim.fire(stats, FULL(sim.bearing + Math.PI)); run(sim, stats, 0.5); }
    expect(sim.projectiles.length).toBeLessThan(4);
  });
});

describe('집 업그레이드', () => {
  const house = (x: Partial<PartyStats['house']>, active: ClassId[] = ['sword']) => mkStats(active, { house: { ...mkStats([]).house, ...x } });
  const atDoor = (n: number) => {
    const sim = new RaidSim(data, 0, 1);
    sim.monsters.forEach((m, i) => { if (i < n) { m.wx = Math.sin(i) * b.yardRadius; m.wy = Math.cos(i) * b.yardRadius; } });
    return sim;
  };
  const limit = r.counts[0] * r.leakShare;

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
  });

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
      const sim = new RaidSim(data, 3, 1);
      return launches(run(sim, house({ tower }, ['sword', 'archer']), 8)).length;
    };
    expect(count(0.5)).toBeGreaterThan(count(1) * 1.6);
  });
});

describe('습격 장애물', () => {
  /** 첫 바위와 그 뒤의 몬스터 하나만 남긴 습격 */
  const behindRock = () => {
    const sim = new RaidSim(data, 0, 4); // 단독 나무
    const rock = sim.rocks[0];
    const d = Math.hypot(rock.x, rock.y);
    const at = (dist: number) => ({ wx: (rock.x / d) * dist, wy: (rock.y / d) * dist });
    sim.monsters.forEach((m, i) => { if (i > 1) m.alive = false; });
    Object.assign(sim.monsters[0], at(d + 12));
    Object.assign(sim.monsters[1], at(d + 100));
    return { sim, bearing: Math.atan2(rock.x, rock.y), d, rock };
  };
  const strong = { power: 1e9, halfWidth: 2.5 };

  it.each(['sword', 'archer', 'priest'] as const)('%s 기술은 장애물 앞에서 멈춘다', main => {
    const { sim, bearing, d, rock } = behindRock();
    const stats = mkStats(['sword'], { sword: { ...strong, keep: 0 } });
    stats.main = main;
    stats.active = [main];
    stats.flightSpeed = 10000;
    sim.fire(stats, FULL(bearing));
    const end = run(sim, stats, .4).find(e => e.type === 'projEnd');
    expect(end?.reason).toBe('terrain');
    expect(end?.d).toBeCloseTo(d - rock.r);
    expect(sim.monsters[0].alive).toBe(true);
  });

  it('파이어볼은 장애물 앞에서 터지고 뒤편의 적은 보호된다', () => {
    const { sim, bearing, d } = behindRock();
    const stats = { ...mkStats(['mage'], { mage: { power: 1e9, halfWidth: 2, radius: 4, cost: 1 } }), main: 'mage' as const };
    sim.fire(stats, FULL(bearing));
    const boom = run(sim, stats, 0.4).find((e) => e.type === 'explode');
    expect(boom?.d).toBeCloseTo(d - sim.rocks[0].r);
    expect(sim.monsters[0].alive).toBe(true);
  });

  it('동료는 장애물 너머의 몬스터를 노리지 않는다', () => {
    const { sim, rock } = behindRock();
    sim.place('archer', 2);
    const post = sim.posts[2];
    const a = Math.atan2(rock.x - post.x, rock.y - post.y), dist = Math.hypot(rock.x - post.x, rock.y - post.y) + 8;
    for (const m of sim.monsters.slice(0, 2)) { m.wx = post.x + Math.sin(a) * dist; m.wy = post.y + Math.cos(a) * dist; }
    const stats = mkStats(['sword', 'archer']);
    expect(launches(run(sim, stats, .7))).not.toContain('archer');
    Object.assign(sim.monsters[1], { wx: post.x, wy: post.y + 16 });
    expect(launches(run(sim, stats, 1.3))).toContain('archer');
  });

  it('앞에 있는 적은 맞히고 합동기의 마지막 폭발도 장애물에서 멈춘다', () => {
    const { sim, bearing, d, rock } = behindRock();
    const stats = mkStats(['sword'], { sword: { ...strong, keep: 0 } });
    const m = sim.monsters[1];
    m.wx = Math.sin(bearing) * 30;
    m.wy = Math.cos(bearing) * 30;
    sim.fire(stats, FULL(bearing), ['sword', 'archer']);
    const es = run(sim, stats, 1);
    expect(m.alive).toBe(false);
    expect(sim.monsters[0].alive).toBe(true);
    expect(es.find(e => e.type === 'projEnd')?.d).toBeCloseTo(d - rock.r);
    expect(es.some(e => e.type === 'explode')).toBe(true);
  });

  it('바위끼리 겹쳐 오목한 틈을 만들지 않는다', () => {
    for (const index of [0, 1, 2, 3, 9]) {
      const { rocks } = new RaidSim(data, index, 1);
      rocks.forEach((p, i) => rocks.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(p.r + q.r)));
    }
  });

  it('바위 뒤에 끼어 멈추는 몬스터가 없다', () => {
    const left: number[] = [];
    // 예전에 수백 마리가 끼었던 판들
    for (const [index, seed] of [[1, 5], [3, 13]]) {
      const sim = new RaidSim(data, index, seed);
      const stats = mkStats(['sword'], { house: { ...mkStats([]).house, hp: 1e9 } });
      for (let t = 0; t < 90 && sim.outcome === 'ongoing'; t += DT) sim.step(stats, DT);
      left.push(sim.monsters.filter((m) => m.alive).length);
    }
    expect(left).toEqual(left.map(() => 0));
  }, 60000);
});
