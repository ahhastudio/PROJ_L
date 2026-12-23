import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Group, Mesh } from 'three';
import { CAT_IDS } from '../../src/sim/cat-skins';
import { CatModel, SEATS, type CatPose } from '../../src/render/cat-model';
import { YardCat } from '../../src/render/yard-cat';
import { newProgress } from '../../src/sim/progress';

it('한 원본에서 갈아입혀도 마당의 털색과 귀는 변하지 않고 발은 번갈아 디딘다', async () => {
  const data = Uint8Array.from(readFileSync('public/assets/cat.glb'));
  const { scene } = await new GLTFLoader().parseAsync(data.buffer, '');
  const cat = new CatModel(scene), other = new CatModel(scene);
  const weights = (m: CatModel, name: string) => (m.group.getObjectByName(name) as Mesh).morphTargetInfluences!;
  cat.setSkin('fold');
  expect(weights(cat, 'head')[2]).toBe(1);
  expect(weights(other, 'head')[2]).toBe(0);
  cat.pose('walk', .1, 'play', .25);
  expect(weights(cat, 'walk')[3]).toBeCloseTo(1);
  expect(weights(cat, 'walk')[1]).toBe(0);
  for (const id of CAT_IDS) {
    cat.setSkin(id);
    for (const pose of Object.keys(SEATS) as CatPose[]) {
      cat.pose(pose, 1.12);
      expect(cat.group.getObjectByName(pose)?.visible).toBe(true);
      expect(cat.group.getObjectByName('ink_' + pose)?.visible).toBe(true);
    }
  }
  const yard = new YardCat(new Group()), p = newProgress();
  Object.assign(yard, { model: cat });
  expect(yard.update(p, true, 9)).toBe(false);
  p.wondersDone.push('bones');
  expect(yard.update(p, true, 2)).toBe(false);
  expect(cat.current).toBe('walk');
  expect(yard.update(p, false, 9)).toBe(false);
  expect(cat.group.visible).toBe(false);
  expect(yard.update(p, true, 3.5)).toBe(true);
  p.cat = { since: 0, skin: 'ginger' };
  // 보고 있는 바로 앞에서는 비켜 걸어가 앉고, 돌아서면 따라온다
  const seat = () => Math.atan2(cat.group.position.x, -cat.group.position.z - 11.5);
  for (const aim of [-.29, 2.6]) {
    expect(yard.update(p, true, .1, aim)).toBe(false);
    expect(cat.current).toBe('walk');
    for (let i = 0; i < 600; i++) yard.update(p, true, 1 / 30, aim, 0, 11.5);
    expect(cat.current).not.toBe('walk');
    const off = Math.abs(Math.atan2(Math.sin(seat() - aim), Math.cos(seat() - aim)));
    expect(off).toBeGreaterThan(.29);
    expect(off).toBeLessThan(.61);
  }
  expect(Math.hypot(cat.group.position.x, cat.group.position.z) - 14).toBeGreaterThan(5);
  yard.reset();
  expect(cat.group.visible).toBe(false);
});
