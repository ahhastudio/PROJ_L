import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createActor } from '../../src/render/assets';
import { FACES } from '../../src/render/face';
import { flungModel } from '../../src/render/flung-pose';
import { countTriangles, liteReady, triangles } from '../../src/render/lite-model';
import { distantMonsterModel, farMonsterModel, mergeMonsterParts, monsterModel, posedPart } from '../../src/render/monster-model';
import { toonMaterial } from '../../src/render/toon';

it.each(['wolf', 'spider'])('%s 무리와 날아가는 몸은 각각 한 번에 그린다', async type => {
  await liteReady;
  const original = countTriangles(createActor(type).object);
  const idle = monsterModel(type), far = farMonsterModel(type)!, struck = flungModel(type);
  expect(triangles(idle.geometry)).toBe(original);
  expect(triangles(far.geometry)).toBeLessThan(original);
  expect(triangles(struck.geometry)).toBe(original);
  for (const { geometry, materials } of [idle, far, struck]) {
    expect(materials).toHaveLength(1);
    expect(materials[0].vertexColors).toBe(true);
    expect(geometry.groups).toEqual([{ start: 0, count: geometry.index!.count, materialIndex: 0 }]);
  }
  const attrs = struck.geometry.attributes;
  expect(attrs.aPose.count).toBe(attrs.position.count);
  expect(attrs.aPoseN.count).toBe(attrs.normal.count);
});

it('떨어진 부품을 같은 구간으로 옮겨도 원래 색, 두 번째 자세와 얼굴을 보존한다', () => {
  const red = toonMaterial(0xff0000), face = toonMaterial(0xffffff), tinted = toonMaterial(0x00ffff, { vertexColors: true });
  face.name = 'Face';
  face.map = new THREE.Texture();
  face.map.offset.x = .5;
  const paints = [red, face, tinted];
  const parts = paints.map((m, i) => {
    const g = new THREE.PlaneGeometry();
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(.25), 3));
    const part = posedPart(new THREE.Mesh(g, m));
    part.setAttribute('aPose', new THREE.Float32BufferAttribute(new Float32Array(12).fill(i), 3));
    return part;
  });
  const { geometry, materials } = mergeMonsterParts(parts, paints, 'hurt');
  expect(geometry.groups).toEqual([
    { start: 0, count: 12, materialIndex: 0 },
    { start: 12, count: 6, materialIndex: 1 },
  ]);
  const { color, aPose } = geometry.attributes;
  expect(new THREE.Vector3().fromBufferAttribute(color, 0).toArray()).toEqual([1, 0, 0]);
  expect(new THREE.Vector3().fromBufferAttribute(color, 4).toArray()).toEqual([0, .25, .25]);
  expect([0, 6, 12].map(i => aPose.getX(geometry.index!.getX(i)))).toEqual([0, 2, 1]);
  expect(materials[1].map!.offset.x).toBe(FACES.indexOf('hurt') / FACES.length);
  expect(face.map.offset.x).toBe(.5);
  expect(red.vertexColors).toBe(false);
  expect(red.color.getHex()).toBe(0xff0000);
});

it('질감, 발광, 앞뒷면, 투명도나 텍스처가 다른 부품은 묶지 않는다', () => {
  const paints = Array.from({ length: 7 }, () => toonMaterial(0xffffff));
  paints[1].defines!.INK_METAL = 1;
  paints[2].emissive.setHex(0xfe9900);
  paints[3].side = THREE.DoubleSide;
  paints[4].transparent = true;
  paints[5].map = new THREE.Texture();
  paints[6].map = new THREE.Texture();
  const parts = paints.map(m => posedPart(new THREE.Mesh(new THREE.PlaneGeometry(), m)));
  const model = mergeMonsterParts(parts, paints, 'sleepy');
  expect(model.geometry.groups).toHaveLength(paints.length);
  expect(model.materials[1].defines!.INK_METAL).toBe(1);
});

it.each(['wolf', 'spider'])('%s 최원경도 입체와 재질을 유지하며 같은 형상을 재사용한다', async type => {
  await liteReady;
  const base = farMonsterModel(type)!, original = triangles(base.geometry);
  const tiny = distantMonsterModel(base);
  expect(triangles(tiny.geometry)).toBeLessThan(original * .8);
  expect(triangles(tiny.geometry)).toBeGreaterThan(100);
  expect(triangles(base.geometry)).toBe(original);
  expect(tiny.materials).toBe(base.materials);
  expect(tiny.geometry.groups.map(g => g.materialIndex)).toEqual(base.geometry.groups.map(g => g.materialIndex));
  expect(distantMonsterModel(base)).toBe(tiny);
});
