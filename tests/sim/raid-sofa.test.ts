import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { RaidSim } from '../../src/sim/raid';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, ItemId, Monster, PartyStats, RaidMapDef } from '../../src/sim/types';

const DT = 1 / data.balance.simHz;
const r = data.balance.raid;
const OPEN: RaidMapDef = { id: 'open', theme: 'default', paths: [{ pts: [[0, 0], [0, 240]], w: 240 }], entrances: [0] };
/** 집에서 웅덩이까지 세 칸 안팎의 좁은 길 하나뿐인 맵 */
const LANE: RaidMapDef = { id: 'lane', theme: 'default', paths: [{ pts: [[1, 0], [1, 240]], w: 4.5 }], entrances: [0] };
const D = { ...data, raidMaps: [...data.raidMaps, OPEN, LANE] };
const raid = (map: string, seed = 3) => new RaidSim(D, 0, seed, null, undefined, undefined, { map, count: 300 });
const NONE: Record<ItemId, number> = { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 };
function party(items: Partial<Record<ItemId, number>>, active: ClassId[] = ['sword']): PartyStats {
  return { ...computeStats(newProgress(), data), active, main: 'sword', items: { ...NONE, ...items } };
}
const spot = (sim: RaidSim, x: number, d: number): [number, number] => { const w = sim.grid.world(x, d); return [w.wx, w.wy]; };
/** 맵에서 무리 쪽(d가 커지는 쪽), 옆쪽(x가 커지는 쪽)을 보는 세계 방위 */
const ahead = (sim: RaidSim) => { const w = sim.grid.world(0, 1); return Math.atan2(w.wx, w.wy); };
const sideways = (sim: RaidSim) => { const w = sim.grid.world(1, 0); return Math.atan2(w.wx, w.wy); };
const furniture = (sim: RaidSim) => [...sim.grid.surface.keys()].filter(i => sim.grid.surface[i] === 4);
function lone(sim: RaidSim, x: number, y: number): Monster {
  sim.monsters.forEach((m, i) => { m.alive = i === 0; });
  const m = sim.monsters[0];
  m.wx = x; m.wy = y; m.hp = m.maxHp = 1e12;
  return m;
}

describe('소파 바리케이드', () => {
  it('바라보는 쪽과 직각으로 칸을 막는다: 레벨 1은 3칸, 3은 4칸, 5는 5칸', () => {
    for (const [level, cells] of [[1, 3], [2, 3], [3, 4], [4, 4], [5, 5]] as const) {
      const sim = raid('open');
      sim.equip(['sofa'], { ...NONE, sofa: level });
      expect(sim.placeAt('sofa', ...spot(sim, 1, 41))).toBe(true);
      expect(sim.turn('sofa', ahead(sim))).toBe(true);
      const got = furniture(sim);
      expect(got).toHaveLength(cells);
      // 앞을 보면 가로로 눕는다: 모두 같은 줄(d)
      expect(new Set(got.map(i => sim.grid.d(i))).size).toBe(1);
      for (const i of got) expect(sim.grid.hp[i]).toBeGreaterThan(0);
      expect(sim.turn('sofa', sideways(sim))).toBe(true);
      const turned = furniture(sim);
      expect(turned).toHaveLength(cells);
      expect(new Set(turned.map(i => sim.grid.x(i))).size).toBe(1);
    }
  });
  it('옮기면 예전 칸은 다시 열린다', () => {
    const sim = raid('open');
    sim.equip(['sofa'], { ...NONE, sofa: 1 });
    expect(sim.placeAt('sofa', ...spot(sim, 1, 41))).toBe(true);
    const before = furniture(sim);
    expect(sim.placeAt('sofa', ...spot(sim, 21, 51))).toBe(true);
    const after = furniture(sim);
    expect(after).toHaveLength(3);
    for (const i of before) { expect(after).not.toContain(i); expect(sim.grid.hp[i]).toBe(0); expect(sim.grid.surface[i]).toBe(0); }
  });
  it('몬스터는 소파 칸에 들어가지 않고 돌아서 간다', () => {
    const sim = raid('open'), stats = party({ sofa: 5 });
    sim.equip(['sword', 'sofa', 'sofa:1', 'sofa:2'], stats.items!);
    expect(sim.placeAt('sofa', ...spot(sim, 1, 41))).toBe(true);
    expect(sim.turn('sofa', ahead(sim))).toBe(true);
    const far = sim.grid.index(1, 45), was = (() => { const bare = raid('open'); return bare.grid.distance[far]; })();
    expect(sim.grid.distance[far]).toBeGreaterThan(was);
    const blocked = new Set(furniture(sim));
    expect(blocked.size).toBe(15);
    let seen = 0;
    for (let i = 0; i < 20 / DT && sim.outcome === 'ongoing'; i++) {
      sim.step(stats, DT);
      for (const m of sim.monsters) {
        if (!m.alive || m.queued) continue;
        const l = sim.grid.local(m.wx, m.wy);
        seen++;
        expect(blocked.has(sim.grid.index(l.x, l.d))).toBe(false);
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });
  it('공격은 소파 위로 넘어간다', () => {
    const sim = raid('open'), stats = party({ sofa: 1 }, ['sword', 'archer']);
    sim.equip(['sword', 'archer', 'sofa'], stats.items!);
    expect(sim.placeAt('archer', ...spot(sim, 1, 35))).toBe(true);
    expect(sim.placeAt('sofa', ...spot(sim, 1, 41))).toBe(true);
    expect(sim.turn('sofa', ahead(sim))).toBe(true);
    expect(sim.turn('archer', ahead(sim))).toBe(true);
    lone(sim, ...spot(sim, 1, 80));
    const me = sim.positionOf('archer');
    expect(sim.grid.raycast(me.x, me.y, ahead(sim), 100)).toBe(Infinity);
    let fired = 0;
    for (let i = 0; i < 2 / DT; i++) { sim.step(stats, DT); fired = Math.max(fired, sim.projectiles.length); }
    expect(fired).toBeGreaterThan(0);
  });
  it('집 가까이, 벽 위, 남의 자리에는 놓을 수 없다', () => {
    const sim = raid('open');
    sim.equip(['sword', 'sofa'], { ...NONE, sofa: 1 });
    const min = r.items.sofa.minHouse;
    expect(sim.canPlace('sofa', ...spot(sim, 1, min - 4))).toBe(false);
    expect(sim.canPlace('sofa', ...spot(sim, 1, min + 2))).toBe(true);
    // 영웅이 선 칸을 덮지 못한다
    expect(sim.placeAt('sword', ...spot(sim, 3, 41))).toBe(true);
    expect(sim.turn('sofa', ahead(sim))).toBe(true);
    expect(sim.canPlace('sofa', ...spot(sim, 1, 41))).toBe(false);
    expect(sim.canPlace('sofa', ...spot(sim, 1, 51))).toBe(true);
    // 다른 것은 소파 칸에 못 선다
    expect(sim.placeAt('sofa', ...spot(sim, 1, 51))).toBe(true);
    expect(sim.canPlace('sword', ...spot(sim, 3, 51))).toBe(false);
    // 좁은 길 맵: 벽에 걸치면 안 된다
    const lane = raid('lane');
    lane.equip(['sofa'], { ...NONE, sofa: 5 });
    expect(lane.turn('sofa', ahead(lane))).toBe(true);
    expect(lane.canPlace('sofa', ...spot(lane, 1, 45))).toBe(false);
  });
  it('집으로 가는 길을 완전히 막는 자리는 거절한다', () => {
    const sim = raid('lane'), g = sim.grid;
    sim.equip(['sofa'], { ...NONE, sofa: 1 });
    // 길이 딱 세 칸인 줄을 찾는다
    let row = -1;
    for (let d = 35; d < 68 && row < 0; d += 2) {
      const open = [-5, -3, -1, 1, 3, 5, 7].filter(x => !g.hp[g.index(x, d)]);
      if (open.length === 3 && open.join() === '-1,1,3') row = d;
    }
    expect(row).toBeGreaterThan(0);
    const reach = g.distance[g.index(1, row + 20)];
    expect(sim.canPlace('sofa', ...spot(sim, 1, row), undefined, ahead(sim))).toBe(false);
    expect(sim.placeAt('sofa', ...spot(sim, 1, row), undefined, ahead(sim))).toBe(false);
    expect(furniture(sim)).not.toContain(g.index(1, row));
    expect(g.distance[g.index(1, row + 20)]).toBe(reach);
    // 길을 따라 세로로 놓으면 막지 않는다
    expect(sim.canPlace('sofa', ...spot(sim, 1, row), undefined, sideways(sim))).toBe(true);
    // 놓인 뒤 가로로 돌려 막는 것도 거절
    expect(sim.placeAt('sofa', ...spot(sim, 1, row), undefined, sideways(sim))).toBe(true);
    expect(sim.turn('sofa', ahead(sim))).toBe(false);
    expect(new Set(furniture(sim).map(i => g.x(i))).size).toBe(1);
  });
  it('레벨이 올라 길어진 소파가 저장된 자리에 안 맞으면 가까운 자리로 옮긴다', () => {
    const a = raid('lane');
    a.equip(['sofa'], { ...NONE, sofa: 1 });
    expect(a.placeAt('sofa', ...spot(a, 1, 45), undefined, sideways(a))).toBe(true);
    const b = new RaidSim(D, 0, 3, null, a.layout(), undefined, { map: 'lane', count: 300 });
    b.equip(['sofa'], { ...NONE, sofa: 5 });
    expect(furniture(b)).toHaveLength(5);
    const p = b.positionOf('sofa');
    expect(b.canPlace('sofa', p.x, p.y)).toBe(true);
  });
  it('돌려 놓은 소파는 다음 습격에도 그 자리에 그 방향으로 있다(좁은 길에 세로로 놓은 것)', () => {
    const a = raid('lane');
    a.equip(['sofa'], { ...NONE, sofa: 1 });
    expect(a.placeAt('sofa', ...spot(a, 1, 45), undefined, sideways(a))).toBe(true);
    const cells = furniture(a);
    // 게임 순서(equip 뒤 applyLayout)와 생성자에 넘기는 순서 둘 다
    const b = raid('lane');
    b.equip(['sofa'], { ...NONE, sofa: 1 });
    b.applyLayout(a.layout());
    const c = new RaidSim(D, 0, 3, null, a.layout(), undefined, { map: 'lane', count: 300 });
    c.equip(['sofa'], { ...NONE, sofa: 1 });
    for (const sim of [b, c]) {
      const p = sim.positionOf('sofa'), want = spot(sim, 1, 45);
      expect(p.x).toBeCloseTo(want[0], 6);
      expect(p.y).toBeCloseTo(want[1], 6);
      expect(furniture(sim)).toEqual(cells);
    }
  });
  it('저장한 자리가 소파의 기본 자리와 겹쳐도 저장한 대로 불러온다', () => {
    const items = { ...NONE, sofa: 3 }, who = ['sword', 'archer', 'sofa', 'sofa:1'];
    const a = raid('open');
    a.equip(who, items);
    const first = a.positionOf('sofa'), second = a.positionOf('sofa:1');
    // 둘째 소파를 치우고, 첫 소파를 둘째의 기본 자리에, 궁수를 첫 소파의 기본 자리에 둔다
    expect(a.placeAt('sofa:1', ...spot(a, 40, 50))).toBe(true);
    expect(a.placeAt('sofa', second.x, second.y)).toBe(true);
    expect(a.placeAt('archer', first.x, first.y)).toBe(true);
    const b = raid('open');
    b.equip(who, items);
    b.applyLayout(a.layout());
    for (const k of who) {
      // 저장은 소수 둘째 자리까지
      expect(b.positionOf(k).x).toBeCloseTo(a.positionOf(k).x, 1);
      expect(b.positionOf(k).y).toBeCloseTo(a.positionOf(k).y, 1);
    }
  });
  it('네 칸 소파는 뒤집힌 맵에서도 맵의 같은 칸을 막는다', () => {
    const mapX = (mirror: boolean) => {
      const sim = new RaidSim(D, 0, 3, null, undefined, undefined, { map: 'open', count: 300, mirror });
      sim.equip(['sofa'], { ...NONE, sofa: 3 });
      const flip = mirror ? -1 : 1;
      expect(sim.placeAt('sofa', ...spot(sim, flip * 11, 41), undefined, ahead(sim))).toBe(true);
      return furniture(sim).map(i => flip * sim.grid.x(i)).sort((p, q) => p - q);
    };
    expect(mapX(false)).toHaveLength(4);
    expect(mapX(true)).toEqual(mapX(false));
  });
  it('100m 밖에서도 소파가 차지한 칸과 실제로 막아 버린 길을 구분한다', () => {
    const sim = raid('open');
    sim.equip(['sofa'], { ...NONE, sofa: 1 });
    expect(sim.placeAt('sofa', ...spot(sim, 1, 101), undefined, ahead(sim))).toBe(true);
    expect(sim.placeAt('sofa', ...spot(sim, 17, 101), undefined, ahead(sim))).toBe(true);
    const lane = raid('lane');
    lane.equip(['sofa'], { ...NONE, sofa: 1 });
    expect(lane.canPlace('sofa', ...spot(lane, 1, 101), undefined, ahead(lane))).toBe(false);
  });

  it('대열 속에 소파를 세워 몬스터를 가두지 않는다', () => {
    const sim = raid('open');
    sim.equip(['sofa'], { ...NONE, sofa: 1 });
    const m = sim.monsters.find(m => !m.queued && Math.abs(sim.grid.local(m.wx, m.wy).x) < 90)!;
    expect(sim.canPlace('sofa', m.wx, m.wy, undefined, ahead(sim))).toBe(false);
  });

  it('놓을 자리가 하나도 없으면 소파는 아무 칸도 막지 않고, 벽도 그대로다', () => {
    // 집에서 떨어져야 하는 거리가 놓을 수 있는 구역보다 멀다: 어디에도 못 놓는다
    const items = { ...data.balance.raid.items, sofa: { ...data.balance.raid.items.sofa, minHouse: 500 } };
    const none = { ...D, balance: { ...data.balance, raid: { ...r, items } } };
    const make = () => new RaidSim(none, 0, 3, null, undefined, undefined, { map: 'pine_fork', count: 300 });
    const walls = [...make().grid.hp];
    const sim = make();
    sim.equip(['sword', 'sofa', 'sofa:1', 'sofa:2'], { ...NONE, sofa: 5 });
    const p = sim.positionOf('sofa');
    expect(sim.canPlace('sofa', p.x, p.y)).toBe(false);
    expect(furniture(sim)).toEqual([]);
    // 다시 자리를 잡고 소파를 빼도 벽이 지워지지 않는다
    sim.equip(['sword'], NONE);
    expect([...sim.grid.hp]).toEqual(walls);
  });
});
