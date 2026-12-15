import { describe, expect, it } from 'vitest';
import { chargeMult } from '../../src/sim/aim';
import { GAME_DATA as data } from '../../src/sim/data';
import { hasFacing } from '../../src/sim/instances';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, ItemId, Monster, PartyStats, RaidLayout, RaidMapDef } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
const r = data.balance.raid;
const OPEN: RaidMapDef = { id: 'open', theme: 'default', paths: [{ pts: [[0, 0], [0, 240]], w: 240 }], entrances: [0] };
const D = { ...data, raidMaps: [...data.raidMaps, OPEN] };
const raid = (seed: number, layout?: RaidLayout) => new RaidSim(D, 0, seed, null, layout, undefined, { map: 'open', count: 200 });
const NONE: Record<ItemId, number> = { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 };
/** 주인공은 검사, 동료는 궁수 하나 */
function party(items: Partial<Record<ItemId, number>> = {}, active: ClassId[] = ['sword', 'archer']): PartyStats {
  return { ...computeStats(newProgress(), data), active, main: 'sword', items: { ...NONE, ...items } };
}
function lone(sim: RaidSim, x: number, y: number): Monster {
  sim.monsters.forEach((m, i) => { m.alive = i === 0; });
  const m = sim.monsters[0];
  m.wx = x; m.wy = y; m.hp = m.maxHp = 1e12;
  return m;
}
/** 궁수를 맵 좌표 (0, 40)에 세우고 무리 쪽(d가 커지는 쪽)을 보게 한 습격 */
function posted(seed = 3): { sim: RaidSim; at: { x: number; y: number }; spot: (x: number, d: number) => [number, number] } {
  const sim = raid(seed);
  const spot = (x: number, d: number): [number, number] => { const w = sim.grid.world(x, d); return [w.wx, w.wy]; };
  sim.equip(['sword', 'archer'], NONE);
  expect(sim.placeAt('archer', ...spot(0, 40))).toBe(true);
  return { sim, at: sim.positionOf('archer'), spot };
}
/** seconds 동안 돌려 동료가 쏜 것들 */
function shots(sim: RaidSim, stats: PartyStats, seconds: number) {
  const seen = new Map<number, number>();
  for (let i = 0; i < seconds / DT && sim.outcome === 'ongoing'; i++) {
    sim.step(stats, DT);
    for (const p of sim.projectiles) if (!seen.has(p.id)) seen.set(p.id, p.power);
  }
  return [...seen.values()];
}
const base = (stats: PartyStats) => stats.archer.power * chargeMult(0, data.balance) * r.companionPower;

describe('영웅의 조준(열쇠 구멍 모양)', () => {
  it('방향이 있는 것: 영웅 넷, 선풍기, 소파', () => {
    expect(['sword', 'archer', 'mage', 'priest', 'fan', 'fan:1', 'sofa:2'].every(hasFacing)).toBe(true);
    expect(['pillow', 'clock:1', 'sprinkler'].some(hasFacing)).toBe(false);
  });
  it('기본으로 집 바깥쪽을 본다', () => {
    const { sim, at } = posted();
    expect(sim.facingOf('archer')).toBeCloseTo(Math.atan2(at.x, at.y), 6);
  });
  it('옮겨 볼 자리에서의 방향: 돌려 둔 적 없으면 그 자리의 집 바깥쪽, 돌려 뒀으면 그 방향 그대로', () => {
    const { sim } = posted();
    expect(sim.facingAt('archer', 30, 30)).toBeCloseTo(Math.PI / 4, 6);
    expect(sim.turn('archer', 1.2)).toBe(true);
    expect(sim.facingAt('archer', 30, 30)).toBeCloseTo(1.2, 6);
  });
  it('보는 쪽 부채꼴 안의 먼 적은 더 세게 쏜다', () => {
    const { sim, spot } = posted(), stats = party();
    lone(sim, ...spot(0, 90));
    const got = shots(sim, stats, 3);
    expect(got.length).toBeGreaterThan(0);
    for (const p of got) expect(p).toBeCloseTo(base(stats) * r.aim.power, 6);
  });
  it('등 뒤의 먼 적은 쏘지 않는다', () => {
    const { sim, spot } = posted(), stats = party();
    // 궁수 뒤(집 쪽)로 near보다 멀리: 맵의 옆쪽 먼 곳
    lone(sim, ...spot(-80, 30));
    expect(Math.hypot(sim.monsters[0].wx - sim.positionOf('archer').x, sim.monsters[0].wy - sim.positionOf('archer').y)).toBeGreaterThan(r.aim.near);
    expect(shots(sim, stats, 2)).toHaveLength(0);
  });
  it('가까운 둘레 안이면 등 뒤라도 쏘지만 덤은 없다', () => {
    const { sim, spot } = posted(), stats = party();
    // 궁수 옆(부채꼴 밖)으로 15 m
    lone(sim, ...spot(15, 40));
    const got = shots(sim, stats, 1);
    expect(got.length).toBeGreaterThan(0);
    expect(got[0]).toBeCloseTo(base(stats), 6);
  });
  it('돌려 세우면 그쪽의 먼 적을 쏜다', () => {
    const { sim, at, spot } = posted(), stats = party();
    const m = lone(sim, ...spot(-80, 30));
    expect(sim.turn('archer', Math.atan2(m.wx - at.x, m.wy - at.y))).toBe(true);
    expect(shots(sim, stats, 2).length).toBeGreaterThan(0);
  });
  it('뒤집힌 맵에서 저장한 방향은 안 뒤집힌 맵에서 좌우가 바뀐 쪽을 본다(맵에서는 같은 쪽)', () => {
    const make = (mirror: boolean, layout?: RaidLayout) => {
      const sim = new RaidSim(D, 0, 3, null, layout, undefined, { map: 'open', count: 200, mirror });
      sim.equip(['sword', 'archer'], NONE);
      return sim;
    };
    const a = make(true);
    expect(a.grid.mirror).toBe(true);
    // 맵에서 '앞쪽 오른편 45도': 뒤집힌 격자에서는 가로가 반대다
    const side = a.grid.world(-1, 0), ahead = a.grid.world(0, 1);
    expect(a.turn('archer', Math.atan2(side.wx + ahead.wx, side.wy + ahead.wy))).toBe(true);
    const saved = a.layout();
    expect(saved.archer![2]).toBeCloseTo(Math.PI / 4, 2);
    const b = make(false, saved);
    expect(b.grid.mirror).toBe(false);
    const right = b.grid.world(1, 0), front = b.grid.world(0, 1);
    expect(b.facingOf('archer')).toBeCloseTo(Math.atan2(right.wx + front.wx, right.wy + front.wy), 2);
    expect(b.layout().archer![2]).toBeCloseTo(Math.PI / 4, 2);
  });
  it('주인공이 직접 쏘는 것은 방향도 덤도 상관없다', () => {
    const { sim, spot } = posted(), stats = party({}, ['sword']);
    lone(sim, ...spot(-80, 30));
    const me = sim.positionOf('sword');
    sim.fire(stats, { ox: me.x, oy: me.y, bearing: 1, chargeRatio: 1, pitch: 0 });
    sim.step(stats, DT);
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.projectiles[0].power).toBeCloseTo(stats.sword.power * chargeMult(1, data.balance), 6);
  });
  it('바라보는 방향도 배치에 저장되고, 뒤집힌 맵에서도 같은 쪽을 본다', () => {
    for (const seed of [3, 4, 5, 6]) {
      const a = raid(seed);
      a.equip(['sword', 'archer'], NONE);
      const side = a.grid.world(a.grid.mirror ? -1 : 1, 0), ahead = a.grid.world(0, 1);
      // 맵에서 '앞쪽 오른편 45도'
      expect(a.turn('archer', Math.atan2(side.wx + ahead.wx, side.wy + ahead.wy))).toBe(true);
      const saved = a.layout();
      expect(saved.archer).toHaveLength(3);
      expect(saved.archer![2]).toBeCloseTo(Math.PI / 4, 2);
      expect(saved.sword).toHaveLength(2);
      for (const other of [7, 8, 9, 10]) {
        const b = raid(other, saved);
        b.equip(['sword', 'archer'], NONE);
        expect(b.layout().archer![2]).toBeCloseTo(Math.PI / 4, 2);
      }
    }
  });
});

describe('선풍기의 방향', () => {
  /** 선풍기에서 맵 좌표 (dx, dd)만큼 떨어진 몬스터가 seconds 동안 걸은 거리 */
  function walked(level: number, turnTo: number | null, dx: number, dd: number, second?: [number, number]): number {
    const sim = raid(3), stats = party({ fan: level }, ['sword']);
    const spot = (x: number, d: number): [number, number] => { const w = sim.grid.world(x, d); return [w.wx, w.wy]; };
    sim.equip(['sword', ...(second ? ['fan', 'fan:1'] : ['fan'])], stats.items!);
    expect(sim.placeAt('fan', ...spot(0, 40))).toBe(true);
    if (second) expect(sim.placeAt('fan:1', ...spot(...second))).toBe(true);
    if (turnTo !== null) { const v = spot(Math.sin(turnTo), Math.cos(turnTo)); expect(sim.turn('fan', Math.atan2(v[0], v[1]))).toBe(true); }
    const m = lone(sim, ...spot(dx, 40 + dd)), x0 = m.wx, y0 = m.wy;
    for (let i = 0; i < 0.5 / DT; i++) sim.step(stats, DT);
    return Math.hypot(m.wx - x0, m.wy - y0);
  }
  it('돌린 쪽으로 바람이 분다', () => {
    const free = walked(0, null, 15, 0);
    // 기본(앞쪽)에서는 옆의 몬스터가 바람 밖, 옆으로 돌리면 바람 안
    expect(walked(1, null, 15, 0)).toBeCloseTo(free, 3);
    expect(walked(1, Math.PI / 2, 15, 0)).toBeLessThan(free * 0.8);
    // 옆으로 돌리면 앞쪽은 바람 밖이 된다
    expect(walked(1, null, 0, 15)).toBeLessThan(walked(0, null, 0, 15) * 0.8);
    expect(walked(1, Math.PI / 2, 0, 15)).toBeCloseTo(walked(0, null, 0, 15), 3);
  });
  it('두 대의 바람이 겹쳐도 한 번만 느려진다', () => {
    const one = walked(3, null, 0, 12);
    const two = walked(3, null, 0, 12, [0, 44]);
    expect(two).toBeCloseTo(one, 3);
    expect(one).toBeLessThan(walked(0, null, 0, 12) * 0.8);
  });
});
