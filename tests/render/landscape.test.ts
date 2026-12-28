import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { wildPlant, yardPlant } from '../../src/render/canopy';
import { strataMap, terrainWeights } from '../../src/render/landforms';
import { Weights } from '../../src/render/palettes';
import { outlineGeometry } from '../../src/render/toon';

describe('마당과 들판', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it.each(['roundTree', 'bush'] as const)('%s의 큰 윤곽만 따고 같은 자리에서는 같은 모양이 자란다', (kind) => {
    const tree = yardPlant(kind, 91);
    const points = tree.getAttribute('position').array;
    expect(points).toEqual(yardPlant(kind, 91).getAttribute('position').array);
    expect(points).not.toEqual(yardPlant(kind, 367).getAttribute('position').array);
    const line = outlineGeometry(tree);
    expect(line.index!.count).toBe(tree.userData.silhouetteCount);
    expect(line.index!.count).toBeLessThan(tree.index!.count);
    expect(line.getAttribute('position').count).toBeLessThan(tree.getAttribute('position').count);
    expect(tree.boundingBox!.min.y).toBeLessThanOrEqual(0);
    expect(tree.boundingBox!.max.y).toBeGreaterThan(1);
  });

  it('반복 배치하는 소품은 마당보다 가벼운 형상과 유효한 색·법선을 쓴다', () => {
    for (const kind of [
      'roundTree',
      'roundTree2',
      'bush',
      'pine',
      'pine2',
      'snowPine',
      'autumnTree',
      'grass',
      'flowers',
      'snowdrift',
      'lava',
    ] as const) {
      const m = wildPlant(kind)!;
      expect(m.index!.count / 3).toBeLessThanOrEqual(1200);
      const count = m.getAttribute('position').count;
      expect(m.index!.array.every((i) => i < count)).toBe(true);
      for (const attr of ['position', 'color', 'normal']) {
        expect(m.getAttribute(attr).count).toBe(count);
        expect(m.getAttribute(attr).array.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('지면 무늬는 울타리와 왕국을 피해 기존 테마·지역을 따라간다', () => {
    const w = new Weights(GAME_DATA),
      fence = GAME_DATA.balance.yardRadius;
    function at(x: number, y: number) {
      const channels = new Float32Array(4);
      terrainWeights(channels, 0, w.at(x, y), Math.hypot(x, y), fence);
      return Array.from(channels);
    }
    expect(at(-fence, 0)).toEqual([0, 0, 0, 0]);
    expect(at(-2100, 0)).toEqual([1, 0, 0, 0]);
    expect(at(0, 2380)).toEqual([0, 1, 0, 0]);
    expect(at(0, 5270)).toEqual([0, 0, 1, 0]);
    expect(at(0, 8860)).toEqual([0, 0, 0, 1]);
    expect(at(0, -8860)).toEqual([0, 0, 0, 0]);
    const tile = strataMap();
    expect(strataMap()).toBe(tile);
    expect(tile.generateMipmaps).toBe(true);
  });

  it('개척로는 양쪽 모두 빛을 위에서 받고 울타리 안에 생기지 않는다', async () => {
    vi.stubGlobal('location', { search: '' });
    const { MarchRoads } = await import('../../src/render/march-roads');
    const roads = new MarchRoads(14);
    roads.update([
      { bearing: 1, reach: 14 },
      { bearing: 0, reach: 900 },
    ]);
    expect(roads.mesh.visible).toBe(false);
    roads.update([
      { bearing: 1, reach: 43 },
      { bearing: -1.1, reach: 230 },
    ]);
    expect(roads.mesh.visible).toBe(true);
    const geo = roads.mesh.geometry;
    expect(geo.getAttribute('roadSide').count).toBe(geo.getAttribute('position').count);
    const normal = geo.getAttribute('normal');
    expect(normal.count).toBeGreaterThan(0);
    for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeCloseTo(1);
  });
});
