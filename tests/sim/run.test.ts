import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters, maxShotDistance, monstersNear } from '../../src/sim/field';
import { createProjectile, killMonster, stepProjectile } from '../../src/sim/projectiles';
import { ArcherRun } from '../../src/sim/archer';
import { castleAim } from '../../src/sim/unions';
import { RelicCombat } from '../../src/sim/relic-combat';
import { RunSim, protectedTarget } from '../../src/sim/run';
import { computeStats, ARCHER_DEFAULTS } from '../../src/sim/stats';
import { newProgress } from '../../src/sim/progress';
import { CLASS_ORDER } from '../../src/sim/types';
import type { Attacker, ClassId, Launch, Monster, PartyStats, Projectile, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const FULL: Launch = { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 };
const road = (seed: number, bearing = 0, ox = 0, oy = 0): Monster[] =>
  corridorMonsters(seed, ox, oy, bearing, data, newProgress());

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { ...ARCHER_DEFAULTS, power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { power: 100, halfWidth: 3 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}
const withActive = (active: ClassId[], over: Partial<PartyStats> = {}): PartyStats => mkStats({ active, ...over });

let nextId = 1;
function mk(d: number, hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, key: `t${nextId}`, type: 't', d, x: 0, wx: 0, wy: 0, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}

interface Played { sim: RunSim; events: SimEvent[]; launchTimes: { cls: Attacker; time: number }[]; steps: number }
function play(stats: PartyStats, monsters: Monster[], launch: Launch = FULL, members: ClassId[] = []): Played {
  const sim = new RunSim(data, stats, monsters, launch, members);
  const events: SimEvent[] = [];
  const launchTimes: { cls: Attacker; time: number }[] = [];
  let steps = 0;
  const dt = 1 / b.simHz;
  const limit = Math.ceil(b.maxRunSimSeconds * b.simHz) + 10;
  while (!sim.finished && steps < limit) {
    const out = sim.step(dt);
    steps++;
    for (const e of out) {
      events.push(e);
      if (e.type === 'launch') launchTimes.push({ cls: e.cls, time: sim.time });
    }
  }
  return { sim, events, launchTimes, steps };
}
const count = (events: SimEvent[], type: SimEvent['type']): number => events.filter((e) => e.type === type).length;

describe('RunSim', () => {
  it('finishes a new-game run aimed at the nearest pack', () => {
    const stats = computeStats(newProgress(), data);
    const yard = monstersNear(1, 0, 0, data.zones.gatekeepers[0], data);
    expect(yard.length).toBeGreaterThan(0);
    const first = yard.reduce((a, m) => (Math.hypot(m.wx, m.wy) < Math.hypot(a.wx, a.wy) ? m : a));
    const bearing = Math.atan2(first.wx, first.wy);
    const { sim, steps } = play(stats, road(1, bearing), { ...FULL, bearing });
    expect(sim.finished).toBe(true);
    expect(steps).toBeLessThan(b.maxRunSimSeconds * b.simHz + 10);
    const r = sim.result();
    expect(r.distance).toBeGreaterThan(15);
    expect(r.distance).toBeLessThan(b.roadLength);
    expect(r.kills).toBeGreaterThanOrEqual(1);
    expect(r.gold).toBeGreaterThan(0);
  });

  it('is deterministic for the same input', () => {
    const stats = computeStats(newProgress(), data);
    const a = play(stats, road(1));
    const c = play(stats, road(1));
    expect(c.sim.result()).toEqual(a.sim.result());
    expect(c.events.length).toBe(a.events.length);
  });

  it.each(CLASS_ORDER)('with a full party only the main hero (%s) fires', (main) => {
    const { events, launchTimes, sim } = play(withActive([...CLASS_ORDER], { main }), [mk(5000, 1)]);
    expect(launchTimes.map((l) => l.cls)).toEqual([main]);
    expect(launchTimes[0].time).toBeLessThanOrEqual(1 / b.simHz + 1e-9);
    expect(sim.finished).toBe(true);
    expect(count(events, 'launch')).toBe(1);
  });

  it('ends at the road length on an empty road, finished emitted once and last', () => {
    const { sim, events } = play(mkStats(), []);
    expect(sim.result().distance).toBe(b.roadLength);
    expect(count(events, 'finished')).toBe(1);
    expect(events[events.length - 1].type).toBe('finished');
    expect(sim.step(1 / b.simHz)).toEqual([]);
  });

  it('blocks even an overwhelming solo shot at the Demon Lord', () => {
    const stats = withActive(['sword'], { sword: { power: 1e12, halfWidth: 2.5, keep: 0 } });
    const { sim } = play(stats, road(1, 0));
    const r = sim.result();
    expect(r.sealBlocked).toBe(true);
    expect(r.demonLordKilled).toBe(false);
    expect(Number.isFinite(r.gold)).toBe(true);
  });

  it('breaks the seal from the south edge with four awakened heroes', () => {
    const stats = withActive(['sword'], { sword: { power: 1e12, halfWidth: 2.5, keep: 0 } });
    const launch = { ...FULL, oy: -b.yardRadius };
    stats.union.beasts = CLASS_ORDER;
    stats.active = CLASS_ORDER;
    const { sim } = play(stats, road(1, 0, 0, -b.yardRadius), launch, CLASS_ORDER);
    expect(sim.result().demonLordKilled).toBe(true);
  });

  it('a shot due south from the north edge flies to roadLength + yardRadius, distance capped at roadLength', () => {
    const stats = withActive(['sword'], { sword: { power: 1e12, halfWidth: 2.5, keep: 0 } });
    const launch = { ...FULL, oy: b.yardRadius, bearing: Math.PI };
    const { sim, events } = play(stats, road(1, Math.PI, 0, b.yardRadius), launch);
    const end = events.find((e) => e.type === 'projEnd');
    expect(maxShotDistance(b)).toBe(b.roadLength + b.yardRadius);
    expect(end && end.type === 'projEnd' && end.d).toBeGreaterThanOrEqual(maxShotDistance(b));
    expect(end && end.type === 'projEnd' && end.d).toBeLessThan(maxShotDistance(b) + stats.flightSpeed / b.simHz + 1e-6);
    expect(sim.result().distance).toBe(b.roadLength);
  });

  it('due south misses the demon lord and ends at the road length', () => {
    const stats = withActive(['sword'], { sword: { power: 1e12, halfWidth: 2.5, keep: 0 } });
    const launch = { ...FULL, bearing: Math.PI };
    const { sim } = play(stats, road(1, Math.PI), launch);
    const r = sim.result();
    expect(r.demonLordKilled).toBe(false);
    expect(r.distance).toBe(b.roadLength);
  });

  it('reports a landmark killed by aiming at its bearing', () => {
    const def = data.landmarks[0];
    const bearing = (def.bearingDeg * Math.PI) / 180;
    const stats = withActive(['sword'], { sword: { power: 1e12, halfWidth: 2.5, keep: 0 } });
    const { sim } = play(stats, road(1, bearing), { ...FULL, bearing });
    expect(sim.result().landmarksKilled).toEqual([def.id]);
    expect(play(stats, road(1, Math.PI), { ...FULL, bearing: Math.PI }).sim.result().landmarksKilled).toEqual([]);
  });

  it('stops near the barrier ring when power falls just short of it', () => {
    const ms = road(1);
    const barrier = ms.find((m) => m.key === `ward:${data.zones.barrierAt}`)!;
    const before = ms
      .filter((m) => m.d < barrier.d && (m.blocksRoad || Math.abs(m.x) <= 2.5 + m.radius))
      .reduce((s, m) => s + m.hp, 0);
    const stats = withActive(['sword'], { sword: { power: before + barrier.hp * 0.9, halfWidth: 2.5, keep: 0 } });
    const { sim } = play(stats, ms);
    const r = sim.result();
    expect(r.demonLordKilled).toBe(false);
    expect(r.distance).toBeGreaterThan(barrier.d - 50);
    expect(r.distance).toBeLessThanOrEqual(barrier.d + 1);
  });
});

/** RunSim.step과 같은 간격 진행을 몬스터 창 없이 전체 목록으로 돌리는 기준 구현. */
function referenceRun(stats: PartyStats, monsters: Monster[], launch: Launch): SimEvent[][] {
  const flying = [stats.main];
  const effects = new RelicCombat();
  const projectiles = [] as ReturnType<typeof createProjectile>[];
  const dt = 1 / b.simHz;
  const steps: SimEvent[][] = [];
  let time = 0, launched = 0, nextId = 1;
  // 단독 궁수 판의 보너스 효과(잔상·박힌 화살·Ricochet)도 RunSim과 같은 순서로
  const archer = stats.main === 'archer' ? new ArcherRun(() => nextId++) : undefined;
  // 손으로 쏜 풀차지: 튕긴 화살은 보호 대상을 빼고 고르고 맞힌다(RunSim과 같게)
  const open = monsters.filter((m) => !protectedTarget(m, data));
  if (archer) archer.targets = () => open;
  for (;;) {
    const out: SimEvent[] = [];
    effects.tick(dt, projectiles, stats, out);
    const byId = (id: number) => monsters.find((m) => m.id === id);
    const hurt = (m: Monster, damage: number, projId?: number) => {
      const dealt = Math.min(damage, m.hp);
      m.hp -= dealt;
      if (projId !== undefined) out.push({ type: 'hit', projId, monsterId: m.id, damage: dealt });
      if (m.hp <= 0) killMonster(m, 'archer', stats, out);
    };
    archer?.tick(dt, byId, hurt);
    while (launched < flying.length && time + 1e-9 >= launched * b.launchGap) {
      const p = createProjectile(nextId++, flying[launched], launch, stats, b, 0);
      projectiles.push(p);
      launched++;
      out.push({ type: 'launch', cls: p.cls, projId: p.id });
    }
    const bounced: Projectile[] = [];
    for (const p of projectiles) {
      const r = stepProjectile(p, p.extra === 'ricochet' ? open : monsters, stats, b, dt, 0, out, effects, undefined, archer);
      if (!r) continue;
      bounced.push(r);
      const toD = r.until ?? r.d;
      out.push({ type: 'ricochet', projId: r.id, fromD: p.d, fromX: p.x, toD, toX: p.x + (r.spread ?? 0) * (toD - p.d) });
    }
    projectiles.push(...bounced);
    if (archer && launched >= flying.length && !projectiles.some((p) => p.alive)) archer.settle(byId, hurt);
    time += dt;
    const spent = !effects.pending && !archer?.pending && launched >= flying.length && !projectiles.some((p) => p.alive);
    if (spent || time >= b.maxRunSimSeconds) out.push({ type: 'finished' });
    steps.push(out);
    if (out.some((e) => e.type === 'finished')) return steps;
  }
}

describe('RunSim monster window', () => {
  const p = newProgress();
  for (const n of data.nodes) p.levels[n.id] = Math.round(n.maxLevel * 0.8);

  it.each([[7, 0, 'sword'], [8, 2.0, 'archer'], [9, 4.1, 'mage']] as [number, number, ClassId][])('matches the windowless reference (seed %i, bearing %f, main %s)', (seed, bearing, main) => {
    const strong = computeStats({ ...p, main }, data);
    expect(strong.main).toBe(main);
    expect(strong.active).toEqual(['sword', 'archer', 'mage', 'priest']);
    const launch: Launch = { ox: 4, oy: -6, bearing, chargeRatio: 1, pitch: 0 };
    const want = referenceRun(strong, corridorMonsters(seed, 4, -6, bearing, data, newProgress()), launch);
    const sim = new RunSim(data, strong, corridorMonsters(seed, 4, -6, bearing, data, newProgress()), launch);
    const got: SimEvent[][] = [];
    while (!sim.finished) got.push(sim.step(1 / b.simHz));
    expect(got).toEqual(want);
    expect(want.flat().filter((e) => e.type === 'kill').length).toBeGreaterThan(20);
    // 파이어볼만 터진다(불화살 연계는 없앴다). 궁수는 Deadeye 5 치명타 별만
    const star = (e: SimEvent) => main === 'archer' && e.type === 'explode' && e.radius === strong.archer.critBurst;
    expect(want.flat().some((e) => e.type === 'explode' && !star(e))).toBe(main === 'mage');
  }, 60_000);

  it('still burns a monster the fireball already passed when the blast reaches back', () => {
    // 파이어볼(폭 0.5)은 옆으로 2m 떨어진 A를 지나치고, 2m 앞의 B에서 터진다. 폭발(반지름 4)이 뒤의 A에 닿는다.
    const stats = withActive(['mage'], { main: 'mage', flightSpeed: 40, mage: { power: 50, halfWidth: 0.5, radius: 4, cost: 6 } });
    const make = () => [mk(10, 100, { x: 2 }), mk(12, 100)];
    const want = referenceRun(stats, make(), FULL);
    const ms = make();
    const sim = new RunSim(data, stats, ms, FULL);
    const got: SimEvent[][] = [];
    while (!sim.finished) got.push(sim.step(1 / b.simHz));
    expect(got).toEqual(want);
    expect(ms[0].hp).toBe(50);
  });
});

describe('Demon Castle', () => {
  const lord = () => mk(100, 1, { type: 'demonLord', demonic: true });
  it('requires both the fourth beast and the fourth participant', () => {
    const stats = withActive(CLASS_ORDER);
    stats.union.beasts = CLASS_ORDER.slice(0, 3);
    expect(play(stats, [lord()], FULL, CLASS_ORDER).sim.result().sealBlocked).toBe(true);
    stats.union.beasts = CLASS_ORDER;
    expect(play(stats, [lord()], FULL, CLASS_ORDER.slice(0, 3)).sim.result().sealBlocked).toBe(true);
    expect(play(stats, [lord()], FULL, CLASS_ORDER).sim.result().demonLordKilled).toBe(true);
  });

  it('rejects an indirect explosion', () => {
    const stats = withActive(CLASS_ORDER, { main: 'mage' });
    const m = lord();
    const hit = play(stats, [mk(98, 1e6), m]);
    expect(m.hp).toBe(1);
    expect(hit.sim.result().sealBlocked).toBeFalsy();
    expect(play(stats, [lord()]).sim.result().sealBlocked).toBe(true);
  });

  it('centers a narrow cone on the castle from the current yard position', () => {
    const aim = castleAim({ ...FULL, ox: -9, bearing: 2 * Math.PI - .014, pitch: .01 }, 10000)!;
    expect(Math.tan(aim.bearing) * 10000).toBeCloseTo(9);
    expect(aim.pitch).toBe(0);
    expect(castleAim({ ...FULL, bearing: .04 }, 10000)).toBeNull();
    expect(castleAim({ ...FULL, pitch: -.1 }, 10000)).toBeNull();
  });
  it('leaves no lord at a fallen castle', () => {
    expect(corridorMonsters(1, 0, 0, 0, data, { ...newProgress(), demonLordDefeated: true }).some(m => m.type === 'demonLord')).toBe(false);
  });
});

describe('영웅별 기술', () => {
  it('검기는 한 번만 맞으며 중앙과 비행 거리 보너스를 더한다', () => {
    const s = computeStats({ ...newProgress(), levels: { sword_master: 1, sword_center: 10, sword_distance: 5 } }, data);
    expect(s.sword.power).toBeCloseTo(data.classes.sword.power * 1.52);
    const full = createProjectile(1, 'sword', FULL, s, b, 0).power;
    for (const [d, x, mult] of [[60, 1, 1.575], [60, 1.1, 1.225], [120, 0, 1.8], [180, 0, 1.8]]) {
      const target = mk(d, full * 3, { x, wx: x, wy: d });
      const { events, sim } = play(s, [target]);
      expect(sim.projectiles).toHaveLength(1);
      expect(count(events, 'hit')).toBe(1);
      expect(target.hp).toBeCloseTo(full * (3 - mult));
    }
  });

  it('궁수의 범위를 키워도 직선으로 한 발만 쏘고 범위 밖으로 튕기지 않는다', () => {
    const s = computeStats({ ...newProgress(), main: 'archer', levels: { archer_unlock: 1, archer_wide: 10 } }, data);
    expect(s.archer.halfWidth).toBeCloseTo(3.3);
    const line = [-3, 0, 3, 4].map(x => mk(80, 1, { x, wx: x, wy: 80 }));
    const { events, sim } = play(s, line);
    expect(sim.projectiles).toHaveLength(1);
    expect(count(events, 'kill')).toBe(3);
    expect(line[3].alive).toBe(true);
    expect(sim.projectiles[0].x).toBe(0);
  });

  it('화살의 위력, 관통, 완충과 구조물 강화는 한 발에 적용된다', () => {
    const s = computeStats({ ...newProgress(), main: 'archer', levels: {
      archer_unlock: 1, archer_fletch: 2, archer_keep: 2, archer_overcharge: 10, archer_breaker: 10,
    } }, data);
    expect(s.archer.power).toBeCloseTo(data.classes.archer.power * 1.183 ** 2);
    expect(s.archer.pierceKeep).toBeCloseTo(data.classes.archer.pierceKeep + .084);
    const full = createProjectile(1, 'archer', FULL, s, b, 0).power;
    expect(full).toBeCloseTo(s.archer.power * 1.5);
    const wall = mk(10, 2 * full, { blocksRoad: true, wy: 10 });
    const { sim } = play(s, [wall]);
    expect(sim.projectiles).toHaveLength(1);
    expect(wall.hp).toBeCloseTo(full * .4);
  });

  it('폭발 이후 파편 두 쌍이 날아가고 쓰러진 적은 한 번만 유폭된다', () => {
    const s = withActive(['mage'], { main: 'mage' });
    Object.assign(s.mage, { chain: 5, split: .4, fragments: .25 });
    const { events } = play(s, [mk(12, 1, { wy: 12 }), mk(12, 1, { x: 5, wx: 5, wy: 12 })]);
    expect(count(events, 'kill')).toBe(2);
    expect(events.filter(e => e.type === 'relic' && e.kind === 'cinder')).toHaveLength(4);
    expect(events.filter(e => e.type === 'relic' && e.kind === 'eruption')).toHaveLength(5);
  });

  it('화염구가 멈춰도 바닥의 화염은 정확히 세 번 남는다', () => {
    const s = withActive(['mage'], { main: 'mage' });
    s.mage.burn = .09;
    const full = createProjectile(1, 'mage', FULL, s, b, 0).power;
    const target = mk(12, 2 * full, { wy: 12 });
    play(s, [target]);
    expect(target.hp).toBeCloseTo(.73 * full);
  });
});
