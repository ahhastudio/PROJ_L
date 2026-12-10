import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { createProjectile, explodeAt, projectileHeight, stepProjectile } from '../../src/sim/projectiles';
import { RunSim } from '../../src/sim/run';
import type { ClassId, Launch, Monster, PartyStats, SimEvent } from '../../src/sim/types';

const data = GAME_DATA;
const b = data.balance;
const DEG = Math.PI / 180;
const h0 = b.shot.launchHeight;

function mkStats(over: Partial<PartyStats> = {}): PartyStats {
  return {
    active: ['sword'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 1000, goldMult: 1, autoFire: false,
    sword: { power: 30, halfWidth: 2.5, keep: 0 },
    archer: { power: 60, halfWidth: 2.5, pierceKeep: 0.5 },
    mage: { power: 50, halfWidth: 2, radius: 4, cost: 6 },
    priest: { reach: 150, powerSave: 0.25, demonDps: 1, power: 100, halfWidth: 3, demonMult: 1, range: 1e5 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
    union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
    ...over,
  };
}
let nextId = 1;
function mk(d: number, hp: number, height: number, over: Partial<Monster> = {}): Monster {
  return {
    id: nextId++, key: `p${nextId}`, type: 't', d, x: 0, wx: 0, wy: 0, hp, maxHp: hp, gold: 3, radius: 0.5, height,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}
const launch = (pitch: number): Launch => ({ ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch });

function playAll(stats: PartyStats, ms: Monster[], l: Launch) {
  const sim = new RunSim(data, stats, ms, l);
  const events: SimEvent[] = [];
  for (let i = 0; i < 1e6 && !sim.finished; i++) events.push(...sim.step(1 / b.simHz));
  return { sim, events };
}

describe('세로 조준 탄도(직선)', () => {
  it('balance.shot: 발사 높이는 가슴께, 천장은 수십 m', () => {
    expect(h0).toBeGreaterThan(0.8);
    expect(h0).toBeLessThan(1.8);
    expect(b.shot.ceiling).toBeGreaterThanOrEqual(15);
    expect(b.shot.ceiling).toBeLessThanOrEqual(90);
  });

  it('높이 = 발사 높이 + 날아간 거리 × tan(pitch)', () => {
    const p = createProjectile(1, 'sword', launch(10 * DEG), mkStats(), b, 0);
    expect(projectileHeight(p, 0)).toBeCloseTo(h0);
    expect(projectileHeight(p, 50)).toBeCloseTo(h0 + 50 * Math.tan(10 * DEG));
    const flat = createProjectile(1, 'sword', launch(0), mkStats(), b, 0);
    expect(projectileHeight(flat, 9000)).toBe(h0);
  });

  it('아래로 쏘면 땅에 닿은 자리에서 끝난다(reason ground), 결과 거리는 그 수평 거리', () => {
    const pitch = -5 * DEG;
    const ground = h0 / Math.tan(5 * DEG);
    const { sim, events } = playAll(mkStats({ flightSpeed: 40 }), [], launch(pitch));
    const end = events.find((e) => e.type === 'projEnd');
    expect(end).toMatchObject({ type: 'projEnd', reason: 'ground' });
    expect(end && end.type === 'projEnd' && end.d).toBeCloseTo(ground, 6);
    expect(sim.result().distance).toBeCloseTo(ground, 6);
  });

  it('위로 쏘면 천장을 넘는 자리에서 끝난다(reason sky)', () => {
    const pitch = 20 * DEG;
    const sky = (b.shot.ceiling - h0) / Math.tan(pitch);
    const { sim, events } = playAll(mkStats({ flightSpeed: 40 }), [], launch(pitch));
    const end = events.find((e) => e.type === 'projEnd');
    expect(end).toMatchObject({ type: 'projEnd', reason: 'sky' });
    expect(sim.result().distance).toBeCloseTo(sky, 6);
  });

  it('누가 주인공이든 같은 높낮이로 쏘면 같은 자리에서 끝난다', () => {
    const active: ClassId[] = ['sword', 'archer', 'mage', 'priest'];
    const ends = active.flatMap((main) =>
      playAll(mkStats({ flightSpeed: 40, active, main }), [], launch(-3 * DEG)).events.filter((e) => e.type === 'projEnd'));
    expect(ends).toHaveLength(4);
    for (const e of ends) expect(e).toMatchObject({ reason: 'ground', d: ends[0].type === 'projEnd' ? ends[0].d : 0 });
  });

  it('높이가 몬스터 키 밖이면 지나치고, 키 안이면 맞는다', () => {
    const pitch = 4 * DEG;           // d=60에서 약 h0 + 4.2m
    const low = mk(60, 10, 1.3);
    const tall = mk(61, 10, 8);
    const p = createProjectile(1, 'sword', launch(pitch), mkStats(), b, 0);
    const out: SimEvent[] = [];
    stepProjectile(p, [low, tall], mkStats(), b, 0.1, 0, out);
    expect(low.alive).toBe(true);
    expect(tall.alive).toBe(false);
  });

  it('파이어볼도 키 밖의 몬스터는 지나친다', () => {
    const s = mkStats({ active: ['mage'] });
    const low = mk(60, 10, 1.3);
    const p = createProjectile(1, 'mage', launch(4 * DEG), s, b, 0);
    const out: SimEvent[] = [];
    stepProjectile(p, [low], s, b, 0.1, 0, out);
    expect(low.alive).toBe(true);
    expect(out.some((e) => e.type === 'explode')).toBe(false);
  });

  it('길을 막는 결계(키 큼)는 높이 날아도 막는다', () => {
    const gate = mk(60, 1e6, data.monsters.gatekeeper.height, { blocksRoad: true, x: 9 });
    const p = createProjectile(1, 'sword', launch(4 * DEG), mkStats(), b, 0);
    const out: SimEvent[] = [];
    stepProjectile(p, [gate], mkStats(), b, 0.1, 0, out);
    expect(p.alive).toBe(false);
    expect(out.some((e) => e.type === 'hit')).toBe(true);
  });

  it('결계 고리·마왕령 결계는 천장 아래 어느 높이에서도 막는다(위로 쏜 기술도 수평과 똑같이 멈춘다)', () => {
    for (const type of ['gatekeeper', 'barrier'] as const) {
      const def = data.monsters[type];
      const at = 100;
      const pitch = Math.atan((b.shot.ceiling - 5 - h0) / at);      // 결계 자리에서 천장 5m 아래, 키보다 높다
      const run = (pt: number) => {
        const ward = mk(at, 1e9, def.height, { type, blocksRoad: true, x: 7, radius: def.radius });
        const { sim, events } = playAll(mkStats({ flightSpeed: 40 }), [ward], launch(pt));
        return { dist: sim.result().distance, hit: events.some((e) => e.type === 'hit'), end: events.find((e) => e.type === 'projEnd') };
      };
      const level = run(0), up = run(pitch);
      expect(up.hit, type).toBe(true);
      expect(up.dist, type).toBeCloseTo(level.dist, 9);
      expect(up.end, type).toMatchObject({ type: 'projEnd', d: at });
      expect(up.end && up.end.type === 'projEnd' ? up.end.reason : 'x', type).toBeUndefined();
    }
  });

  it('폭발은 몬스터 키에서 반지름보다 높이 떨어져 있으면 닿지 않는다', () => {
    const m = mk(10, 10, 1.3);
    const out: SimEvent[] = [];
    explodeAt(10, 0, 4, 100, 'mage', 1, [m], mkStats(), out, 1.3 + 4.5);
    expect(m.alive).toBe(true);
    explodeAt(10, 0, 4, 100, 'mage', 1, [m], mkStats(), out, 1.3 + 3.5);
    expect(m.alive).toBe(false);
  });

  it('높낮이 0이면 모든 몬스터 종류가 키 안에 든다(오늘과 같은 판)', () => {
    for (const [id, def] of Object.entries(data.monsters)) {
      expect(def.height, id).toBeGreaterThan(0);
      expect(h0 - b.shot.halfHeight, id).toBeLessThanOrEqual(def.height);
    }
  });
});
