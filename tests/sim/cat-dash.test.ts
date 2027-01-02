import { describe, expect, it } from 'vitest';
import { CAT_POUNCE, CAT_WIDTH, CatRunner, catBarred, catReach, dashSeconds, dashShare } from '../../src/sim/cat-dash';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters, toWorld } from '../../src/sim/field';
import { newCat } from '../../src/sim/cat-skins';
import { GoldRate } from '../../src/sim/gold-rate';
import { Population } from '../../src/sim/population';
import { applyRunResult, newProgress } from '../../src/sim/progress';
import { RunSim, shotCorridorHalf } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { Launch, Progress, SimEvent } from '../../src/sim/types';

const data = GAME_DATA, dt = 1 / data.balance.simHz;
const grown = (): Progress => ({ ...newProgress(), bestDistance: 8000, wondersDone: ['bones'], cat: newCat() });

function run(bearing: number, chargeRatio = 1, p = grown(), steer = 0) {
  const launch: Launch = { ox: 0, oy: 11.5, bearing, chargeRatio, pitch: 0, dash: { d: 30, x: 7, reach: catReach(p, chargeRatio, data), hop: chargeRatio < 1 || undefined } };
  const stats = computeStats(p, data), half = Math.max(shotCorridorHalf(data, stats, []), data.balance.steer.limit + CAT_WIDTH + 12);
  const field = new Population(data);
  const load = (from: number, until: number) => corridorMonsters(1, 0, 11.5, bearing, data, p, [], field, from, until, half);
  const sim = new RunSim(data, stats, load(0, 220), launch);
  sim.stream(220, load);
  sim.steer = steer;
  const events: SimEvent[] = [];
  for (let i = 0; i < 1200 && !sim.finished; i++) events.push(...sim.step(dt));
  return { sim, events, p, launch };
}
const bearingTo = (x: number, y: number): number => Math.atan2(x, y - 11.5);

describe('고양이가 달리는 거리', () => {
  it('가득 모으면 최고 기록의 60%, 덜 모으면 마당 앞까지다', () => {
    expect(catReach({ bestDistance: 8000 }, 1, data)).toBeCloseTo(4800);
    expect(catReach({ bestDistance: 0 }, 1, data)).toBeGreaterThan(300);
    expect(catReach({ bestDistance: 1e9 }, 1, data)).toBeLessThanOrEqual(data.balance.roadLength);
    expect(catReach({ bestDistance: 8000 }, .9, data)).toBeLessThan(130);
    expect(catReach({ bestDistance: 8000 }, .9, data)).toBeGreaterThan(catReach({ bestDistance: 8000 }, .1, data));
  });

  it('가장 먼 길도 7초 안에 끝나고, 뒤로 가지 않는다', () => {
    expect(dashSeconds(6000, false)).toBeLessThan(7);
    expect(dashShare(0, false)).toBe(0);
    expect(dashShare(1, false)).toBeCloseTo(1);
    for (let u = 0; u < 1; u += .05) expect(dashShare(u + .05, false)).toBeGreaterThan(dashShare(u, false));
  });

  it('정북으로 닿을 거리까지 달려 길 위의 무리를 밟고 골드를 번다', () => {
    const { sim, events } = run(0);
    expect(sim.finished).toBe(true);
    expect(sim.leadDistance()).toBeCloseTo(4800, 0);
    const r = sim.result();
    expect(r.kills).toBeGreaterThan(100);
    expect(r.gold).toBeGreaterThan(0);
    const kills = events.filter(e => e.type === 'kill');
    expect(kills.every(e => e.type === 'kill' && e.by === 'cat')).toBe(true);
    expect(new Set(kills.map(e => e.type === 'kill' && e.monsterId)).size).toBe(kills.length);
    // 지나간 폭 안에는 남은 무리가 없다(출발선 곁에서 줄로 들어서는 앞부분은 뺀다)
    const left = sim.monsters.filter(m => m.alive && m.d > 400 && m.d < 4700 && Math.abs(m.x) < CAT_WIDTH - 1 && !/^(landmark|ward|wonder|lord|castle)/.test(m.key) && m.type !== 'portal');
    expect(left).toHaveLength(0);
  });

  it('폴짝 뛸 때는 내려앉은 자리만 밟는다', () => {
    const { sim } = run(0, .5);
    expect(sim.leadDistance()).toBeLessThan(130);
    for (const m of sim.monsters) if (!m.alive) expect(Math.abs(m.d - sim.leadDistance())).toBeLessThan(CAT_POUNCE);
  });

  it('꺾으면 휘지만 발사선에서 정해진 폭을 벗어나지 않는다', () => {
    const { sim } = run(0, 1, grown(), .5);
    expect(sim.cat!.x).toBeCloseTo(data.balance.steer.limit);
  });
});

describe('영웅의 몫은 건드리지 않는다', () => {
  it.each(data.wonders.map(w => [w.id, w.x, w.y] as const))('%s 앞에서 멈추고 아무 일도 없다', (_id, x, y) => {
    const p = { ...grown(), bestDistance: 1e5, wondersDone: [] };
    const { sim } = run(bearingTo(x, y), 1, p), at = sim.cat!.at;
    expect(sim.leadDistance()).toBeLessThan(Math.hypot(x, y) - 250);
    expect(catBarred(at.wx, at.wy, data)).toBe(false);
    expect(Object.keys(sim.result().wonders ?? {})).toHaveLength(0);
  });

  it('인간 성 앞에서 멈춘다', () => {
    const { sim } = run(Math.PI, 1, { ...grown(), bestDistance: 1e5 });
    expect(sim.leadDistance()).toBeLessThan(data.zones.humanCastleAt - 250);
    expect(sim.result()).toMatchObject({ castle: undefined, ward: undefined });
  });

  it.each(data.landmarks.filter(l => l.r < 5500).map(l => [l.id, l.bearingDeg, l.r] as const))('%s 쪽으로 달려도 보스, 상자, 결계, 마왕은 그대로다', (id, deg, r) => {
    const { sim } = run(deg * Math.PI / 180, 1, { ...grown(), bestDistance: (r + 300) / .6 }), got = sim.result();
    expect(got.landmarksKilled, id).toHaveLength(0);
    expect(got.demonLordKilled).toBe(false);
    expect(got.sealBlocked).toBeFalsy();
    for (const m of sim.monsters) if (/^(landmark|ward|wonder|lord|castle)/.test(m.key)) expect(m.hp).toBe(m.maxHp);
  });

  it('정산하면 골드와 발사 수만 늘고 기록과 구역은 그대로다', () => {
    const { sim, p } = run(1.2), before = structuredClone(p);
    const got = applyRunResult(p, sim.result(), data);
    expect(got).toEqual({ bestBonus: 0, newBest: false, regions: [], regionBonus: 0 });
    expect(p).toEqual({ ...before, runs: before.runs + 1, gold: before.gold + sim.result().gold });
  });
});

it('막힌 자리에서는 그 앞에 멈춘다', () => {
  const w = data.wonders[0], b = Math.atan2(w.x, w.y), r = Math.hypot(w.x, w.y);
  const cat = new CatRunner({ d: 30, x: 0, reach: r }, { ox: 0, oy: 0, bearing: b }, data);
  for (let i = 0; i < 2000 && !cat.done; i++) cat.step(dt, 0);
  const at = toWorld(cat.d, cat.x, 0, 0, b);
  expect(catBarred(at.wx, at.wy, data)).toBe(false);
  expect(cat.d).toBeGreaterThan(r - 380);
});

it('고양이가 번 골드는 고양이 칸에만 적힌다', () => {
  const g = new GoldRate();
  g.tick(1); g.add('cat', 60);
  expect(g.rates()).toMatchObject({ cat: 60, sword: 0, archer: 0, mage: 0, priest: 0 });
});
