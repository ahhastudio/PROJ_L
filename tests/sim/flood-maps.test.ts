import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { CELL, FloodGrid, FloodHorde, pickRaidMap, SIDE } from '../../src/sim/flood';
import type { Monster, RaidMapDef } from '../../src/sim/types';

const YARD = GAME_DATA.balance.yardRadius;
const DEG = Math.PI / 180;
const open = (g: FloodGrid, x: number, d: number) => {
  const i = g.index(x, d);
  return i >= 0 && !g.hp[i];
};

/** 뒤에 더한 맵: 세 다리 해자, 말굽 호수, 조각 빙하, 눈 광장 */
const SHAPED = ['maple_moat', 'maple_horseshoe', 'snow_pillars', 'snow_plaza'];

describe('raid maps', () => {
  const variants = GAME_DATA.raidMaps.flatMap(map => [false, true].map(mirror => ({ map, mirror, g: new FloodGrid(map, 0, mirror, YARD) })));

  it('ids are unique: four maps per wild region, two kingdom maps for knights and one has 5 entrances', () => {
    const maps = GAME_DATA.raidMaps;
    expect(new Set(maps.map(m => m.id)).size).toBe(maps.length);
    for (const theme of ['default', 'autumn', 'snow'] as const) expect(maps.filter(m => m.theme === theme)).toHaveLength(4);
    expect(maps.filter(m => m.theme === 'kingdom')).toHaveLength(2);
    expect(maps.filter(m => m.theme === 'kingdom').every(m => m.knights)).toBe(true);
    expect(maps.some(m => m.theme === 'kingdom' && m.entrances.length === 5)).toBe(true);
    // 좁은 목은 6 m까지
    for (const m of maps) expect(Math.min(...m.paths.map(p => p.w)), m.id).toBeGreaterThanOrEqual(6);
    // 동서의 좁은 길목이 있는 맵
    for (const id of SHAPED) expect(maps.some(m => m.id === id), id).toBe(true);
  });

  it('every entrance reaches the yard', () => {
    for (const { map, mirror, g } of variants) {
      const s = mirror ? -1 : 1;
      for (const e of map.entrances) {
        const [x, d] = map.paths[e].pts.reduce((a, b) => (b[1] > a[1] ? b : a));
        expect(d, map.id).toBeGreaterThanOrEqual(g.reservoir);
        const i = g.index(s * x, g.reservoir - 4);
        expect(g.distance[i] < 65535, `${map.id} entrance ${e}`).toBe(true);
      }
      // 먼 쪽 웅덩이 전체가 집으로 이어진다
      expect(g.distance[g.index(0, g.reservoir + 40)] < 65535, map.id).toBe(true);
    }
  });

  it('north is a broad unbroken field while east and west extend across the screen', () => {
    for (const { map, g } of variants) {
      const side = map.theme === 'autumn' ? 1 : map.theme === 'snow' ? -1 : 0;
      expect(g.side).toBe(side);
      expect(g.depth).toBe(side ? 320 : 240);
      expect(g.index(0, g.depth)).toBe(-1);
      if (map.theme !== 'default') continue;
      expect(map.paths).toHaveLength(0);
      for (let d = 32; d < 180; d += CELL) {
        const half = Math.min(58, d * .73);
        for (let x = -half; x <= half; x += CELL) expect(open(g,x,d), map.id).toBe(true);
      }
    }
  });

  it('walls cover 45–70 % of the d 30–170 band', () => {
    for (const { map, g } of variants) {
      if (map.theme === 'default') continue;
      let walls = 0, all = 0;
      for (let i = 0; i < g.hp.length; i++) {
        const d = g.d(i);
        if (d < 30 || d > 170 || Math.abs(g.x(i)) > 116) continue;
        all++;
        if (g.hp[i]) walls++;
      }
      expect(walls / all, map.id).toBeGreaterThanOrEqual(.45);
      expect(walls / all, map.id).toBeLessThanOrEqual(.7);
    }
  });

  it('paths are as wide as they say along their centerlines', () => {
    for (const { map, mirror, g } of variants) {
      const s = mirror ? -1 : 1;
      for (const p of map.paths) for (let k = 1; k < p.pts.length; k++) {
        const [x0, d0] = p.pts[k - 1], [x1, d1] = p.pts[k];
        const len = Math.hypot(x1 - x0, d1 - d0), nx = -(d1 - d0) / len, nd = (x1 - x0) / len;
        for (let t = .25; t < .8; t += .25) {
          const cx = x0 + (x1 - x0) * t, cd = d0 + (d1 - d0) * t;
          if (cd > g.depth - 4 || cd < p.w / 2 + 2 || Math.abs(cx) > 112) continue;
          let span = 0;
          for (const side of [-1, 1]) for (let r = .5; r < 40 && open(g, s * (cx + side * nx * r), cd + side * nd * r); r += .5) span += .5;
          expect(span, `${map.id} at ${cx.toFixed(0)},${cd.toFixed(0)}`).toBeGreaterThanOrEqual(Math.min(11, p.w - 1));
        }
      }
    }
  });

  it('the 70 m placement zone has at least 400 open cells', () => {
    for (const { map, g } of variants) {
      let n = 0;
      for (let i = 0; i < g.hp.length; i++) if (!g.hp[i] && g.x(i) ** 2 + g.d(i) ** 2 < 70 * 70 && g.x(i) ** 2 + g.d(i) ** 2 > YARD * YARD) n++;
      expect(n, map.id).toBeGreaterThanOrEqual(400);
    }
  });

  it('shaped maps have sofa-sized necks inside the placement zone', () => {
    // 뒤에 더한 맵마다: 소파를 놓을 수 있는 구역(집에서 27~70 m)에 너비 다섯 칸 이하인 길목이 있다
    for (const { map, mirror, g } of variants) {
      if (mirror || !SHAPED.includes(map.id)) continue;
      let necks = 0;
      for (let i = 0; i < g.hp.length; i++) {
        const r = Math.hypot(g.x(i), g.d(i));
        if (g.hp[i] || g.surface[i] || r < 27 || r > 70) continue;
        for (const step of [1, SIDE]) {
          // i에서 한 방향으로 벽에서 벽까지 이어진 빈 칸 수
          if (!g.hp[i - step]) continue;
          let n = 0;
          while (n < 8 && !g.hp[i + n * step]) n++;
          if (n >= 3 && n <= 5 && g.hp[i + n * step]) necks++;
        }
      }
      expect(necks, map.id).toBeGreaterThanOrEqual(6);
    }
  });

  it('blocks stand as pillars inside open ground, but never in the yard or the far pool', () => {
    const map: RaidMapDef = {
      id: 'test', theme: 'snow', entrances: [0],
      paths: [{ pts: [[60, 0], [60, 200]], w: 16 }],
      clearings: [{ x: 0, d: 90, r: 50 }],
      blocks: [{ x: 0, d: 90, w: 12, h: 8 }, { x: 0, d: 10, w: 20, h: 20 }, { x: 0, d: 220, w: 20, h: 20 }],
    };
    for (const mirror of [false, true]) {
      const g = new FloodGrid(map, 0, mirror, YARD);
      // 네모 안은 벽, 바로 밖은 빈 땅(가로 12 m, 세로 8 m)
      for (const [x, d] of [[0, 90], [5, 90], [-5, 90], [0, 93], [0, 87]]) expect(open(g, x, d), `${x},${d}`).toBe(false);
      for (const [x, d] of [[9, 90], [-9, 90], [0, 97], [0, 83]]) expect(open(g, x, d), `${x},${d}`).toBe(true);
      // 기둥은 다른 벽처럼 깎인다
      expect(g.hp[g.index(0, 90)]).toBe(g.strength);
      // 마당과 먼 쪽 웅덩이는 막지 않는다
      expect(open(g, 0, 10)).toBe(true);
      expect(open(g, 0, g.reservoir + 40)).toBe(true);
    }
  });

  it('every open cell short of the far pool leads to the yard', () => {
    // 기둥이나 좁은 길 때문에 갇힌 땅이 없다
    for (const { map, mirror, g } of variants) {
      if (mirror) continue;
      let stranded = 0;
      for (let i = 0; i < g.hp.length; i++) if (!g.hp[i] && g.d(i) < g.reservoir && g.distance[i] === 65535) stranded++;
      expect(stranded, map.id).toBe(0);
    }
  });

  it('mirroring flips the map left to right', () => {
    for (const map of GAME_DATA.raidMaps) {
      const a = new FloodGrid(map, 0, false, YARD), b = new FloodGrid(map, 0, true, YARD);
      for (let d = 31; d < 170; d += 6) for (let x = -101; x < 100; x += 6) expect(open(a, x, d), map.id).toBe(open(b, -x, d));
    }
  });

  it('water blocks walking but not shots, and paths cross it on bridges', () => {
    const map = GAME_DATA.raidMaps.find(m => m.id === 'maple_stream')!;
    const g = new FloodGrid(map, 0, false, YARD);
    const water = g.index(-100, 100), bridge = g.index(-8, 102);
    expect(g.surface[water]).toBe(1);
    expect(g.hp[water]).toBeGreaterThan(0);
    expect(g.surface[bridge]).toBe(2);
    expect(g.hp[bridge]).toBe(0);
    // 다리 위로 쏜 사격은 물을 지나 다음 벽에서 멈춘다
    expect(g.raycast(-8, 92, 0)).toBeGreaterThan(14);
  });

  it('carving into a sealed pocket lets its monsters flow out', () => {
    const map: RaidMapDef = {
      id: 'test', theme: 'default', entrances: [0],
      paths: [{ pts: [[0, 0], [0, 200]], w: 16 }],
      clearings: [{ x: 44, d: 100, r: 9 }],
    };
    const g = new FloodGrid(map, 0, false, YARD);
    const monsters = Array.from({ length: 400 }, (_, id) => ({
      id, key: `t:${id}`, type: 'goblin', d: 0, x: 0, wx: 40 + (id % 20) * .4, wy: 96 + Math.floor(id / 20) * .4,
      hp: 1, maxHp: 1, gold: 0, radius: .5, height: 1, demonic: false, blocksRoad: false, alive: true, burned: false,
    } as Monster));
    expect(g.distance[g.index(44, 100)]).toBe(65535);
    for (let x = 34; x >= 8; x -= 2) for (let k = 0; k < 6; k++) g.carve(x, 100, 4);
    const horde = new FloodHorde(monsters, g);
    for (let t = 0; t < 8; t += .05) horde.step(.05, t, () => 8);
    const left = monsters.filter(m => m.wx > 34).length;
    expect(left).toBeLessThan(40);
    for (const m of monsters) expect(g.hp[g.index(m.wx, m.wy)]).toBe(0);
  });

  it('picks maps by region and foe, deterministically', () => {
    const at = (deg: number, foe: Parameters<typeof pickRaidMap>[2], seed: number) => pickRaidMap(GAME_DATA, deg * DEG, foe, seed);
    expect(at(0, null, 1).map.theme).toBe('default');
    expect(at(90, null, 1).map.theme).toBe('autumn');
    expect(at(270, null, 1).map.theme).toBe('snow');
    expect(at(180, 'knights', 1).map.theme).toBe('kingdom');
    expect(at(180, 'allKnights', 3).map.id).toBe('kingdom_gate5');
    expect(at(0, null, 7)).toEqual(at(0, null, 7));
    const seen = new Set<string>();
    for (let s = 0; s < 40; s++) { const p = at(0, null, s); seen.add(`${p.map.id}:${p.mirror}`); }
    // 맵 넷 × 좌우 뒤집기
    expect(seen.size).toBe(8);
    expect(SIDE * CELL).toBe(240);
  });
});
