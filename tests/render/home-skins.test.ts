import { readFileSync } from 'node:fs';
import { Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { HOUSE_SKINS, isHouseSkin } from '../../src/options';
import { bakedProp, preloadHomes } from '../../src/render/prop-assets';
import { YardRepairs } from '../../src/render/repairs';

it('같은 집과 현관을 유지한 채 지붕과 표정이 파손, 수리, 복구 단계를 따른다', async () => {
  const file = readFileSync('public/assets/homes.glb');
  let requests = 0;
  const load = async () => {
    requests++;
    return new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '');
  };
  await Promise.all([preloadHomes(load), preloadHomes(load)]);
  expect(requests).toBe(1);
  const original = new Group();
  const repairs = new YardRepairs(original);
  for (const id of Object.keys(HOUSE_SKINS)) {
    if (!isHouseSkin(id) || id === 'original') continue;
    for (const part of ['wall_', 'roof_']) {
      const geo = bakedProp(part + id)!;
      expect(geo.getAttribute('color').count).toBe(geo.getAttribute('position').count);
      geo.computeBoundingBox();
      expect(geo.boundingBox!.max.y).toBeLessThan(9);
    }
    repairs.update(10, 10, 0);
    expect(repairs.setSkin(id)).toBe(true);
    expect(original.visible).toBe(false);
    const house = repairs.cottage.getObjectByName('home_' + id)!;
    expect(house.getObjectByName('homeWreck')?.visible).toBe(true);
    const roof = house.getObjectByName('roof_' + id)!;
    expect(roof.rotation.x).not.toBe(0);
    repairs.update(4, 10, 0);
    expect(house.getObjectByName('homePatch')?.visible).toBe(true);
    expect(roof.rotation.x).toBe(0);
    repairs.update(0, 10, 1);
    expect(house.getObjectByName('homeIntact')?.visible).toBe(true);
    expect(house.children.filter(o => o.visible)).toHaveLength(3);
  }
  repairs.setSkin('original');
  expect(repairs.cottage.children.filter(o => o.visible)).toEqual([original]);
});
