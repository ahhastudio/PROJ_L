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
function party(items: Partial<Record<ItemId, number>> = {}, active: ClassId[] = ['archer']): PartyStats {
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

describe('영웅의 조준(포탑처럼 한 방향)', () => {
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
  it('보는 쪽 줄 위의 먼 적을 바라보는 방향으로 더 세게 쏜다', () => {
    const { sim, spot } = posted(), stats = party();
    lone(sim, ...spot(0, 90));
    const got = shots(sim, stats, 3);
    expect(got.length).toBeGreaterThan(0);
    for (const p of got) expect(p).toBeCloseTo(base(stats) * r.aim.power, 6);
  });
  it('등 뒤에만 적이 있어도 정면으로 재장전마다 쏜다', () => {
    const { sim, spot } = posted(), stats = party();
    // 궁수 뒤(집 쪽)로 near보다 멀리: 맵의 옆쪽 먼 곳
    lone(sim, ...spot(-80, 30));
    expect(Math.hypot(sim.monsters[0].wx - sim.positionOf('archer').x, sim.monsters[0].wy - sim.positionOf('archer').y)).toBeGreaterThan(r.aim.near);
    expect(shots(sim, stats, 2)).toHaveLength(2);
    expect(sim.secondsToShot('archer')).toBeGreaterThan(0);
  });
  it('정면이 비어도 발사하고 줄 밖의 적에게는 피해를 주지 않는다', () => {
    const { sim, spot } = posted(), stats = party();
    // 궁수 옆으로 15 m, 멈춰 있다
    lone(sim, ...spot(15, 40)).frozen = 1e9;
    expect(shots(sim, stats, 1)).toHaveLength(1);
    expect(sim.monsters[0].hp).toBe(1e12);
  });
  it('쏜 화살은 과녁이 아니라 바라보는 쪽으로 날아간다', () => {
    const { sim, spot } = posted(), stats = party();
    lone(sim, ...spot(0, 90));
    for (let i = 0; i < 3 / DT && !sim.projectiles.length; i++) sim.step(stats, DT);
    expect(sim.projectiles.length).toBeGreaterThan(0);
    expect(sim.projectiles[0].bearing).toBeCloseTo(sim.facingOf('archer'), 9);
  });
  it('돌려 세우면 그쪽의 먼 적을 쏜다', () => {
    const { sim, at, spot } = posted(), stats = party();
    const m = lone(sim, ...spot(-80, 30));
    m.frozen = 1e9;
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
  it('마당에서 선택한 검사도 배치 방향과 동료의 위력 배율을 따른다', () => {
    const { sim, spot } = posted(), stats = party({}, ['sword']);
    lone(sim, ...spot(-80, 30));
    sim.turn('sword', 1);
    const at = sim.positionOf('sword');
    for (let i = 0; i < 1 / DT && !sim.projectiles.length; i++) sim.step(stats, DT);
    expect(sim.projectiles).toHaveLength(1);
    const p = sim.projectiles[0];
    expect([p.ox, p.oy, p.bearing]).toEqual([at.x, at.y, 1]);
    expect(p.power).toBeCloseTo(stats.sword.power * chargeMult(0, data.balance) * r.companionPower * r.aim.power, 6);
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
  /** 선풍기에서 맵 좌표 (dx, dd)만큼 떨어진 몬스터를 seconds 동안 쏜 발 수 */
  function shots(turnTo: number | null, dx: number, dd: number): number {
    const sim = raid(3), stats = party({ fan: 1 }, ['sword']);
    const spot = (x: number, d: number): [number, number] => { const w = sim.grid.world(x, d); return [w.wx, w.wy]; };
    sim.equip(['sword', 'fan'], stats.items!);
    expect(sim.placeAt('fan', ...spot(0, 40))).toBe(true);
    if (turnTo !== null) { const v = spot(Math.sin(turnTo), Math.cos(turnTo)); expect(sim.turn('fan', Math.atan2(v[0], v[1]))).toBe(true); }
    const m = lone(sim, ...spot(dx, 40 + dd));
    m.hp = m.maxHp = 1e9;
    let n = 0;
    for (let i = 0; i < 1 / DT; i++) n += sim.step(stats, DT).filter(e => e.type === 'item' && e.item === 'fan').length;
    return n;
  }
  it('적이 옆에 있어도 정면으로 같은 횟수를 쏜다', () => {
    const count = shots(null, 0, 15);
    expect(count).toBeGreaterThan(0);
    expect(shots(null, 15, 0)).toBe(count);
    expect(shots(Math.PI / 2, 15, 0)).toBe(count);
    expect(shots(Math.PI / 2, 0, 15)).toBe(count);
  });
});
