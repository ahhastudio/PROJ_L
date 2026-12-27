import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Group, Mesh } from 'three';
import { CAT_IDS } from '../../src/sim/cat-skins';
import { CatModel, SEATS, type CatPose } from '../../src/render/cat-model';
import { YardCat } from '../../src/render/yard-cat';
import { newProgress } from '../../src/sim/progress';

it('한 원본에서 갈아입혀도 마당의 털색과 귀는 변하지 않고 마당을 걸어 다닌다', async () => {
  const data = Uint8Array.from(readFileSync('public/assets/cat.glb'));
  const { scene } = await new GLTFLoader().parseAsync(data.buffer, '');
  const cat = new CatModel(scene), other = new CatModel(scene);
  const weights = (m: CatModel, name: string) => (m.group.getObjectByName(name) as Mesh).morphTargetInfluences!;
  cat.setSkin('fold');
  expect(weights(cat, 'head')[2]).toBe(1);
  expect(weights(other, 'head')[2]).toBe(0);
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
  // 고르면 영웅처럼 앞뒤와 옆으로 걷고, 모으면 멈춰 웅크린다. 마당에는 들어가지 않는다
  const lead = (seconds: number, aim: number, ready: number, x: number, y: number) => { for (let t = 0; t < seconds; t += 1 / 30) yard.update(p, true, 1 / 30, aim, 0, 11.5, ready, { x, y }); };
  yard.reset();
  // 돌아선 뒤 잠깐 서 있다가 앉는다
  lead(4, 0, 0, 0, 0);
  expect(cat.current).toBe('sit');
  const from = yard.spot;
  lead(2, 0, 0, 0, 1);
  expect(cat.current).toBe('walk');
  expect(yard.spot.wy - from.wy).toBeGreaterThan(15);
  expect(yard.spot.wx).toBeCloseTo(from.wx, 3);
  const ahead = yard.spot;
  lead(1, 0, 0, 1, 0);
  expect(yard.spot.wx - ahead.wx).toBeGreaterThan(8);
  // 뒤로 가면 돌아서서 카메라 쪽(+z)을 보며 걸어오고, 멈춰도 그대로 본다
  const looks = () => { const r = cat.group.rotation.y; return [Math.sin(r), Math.cos(r)]; };
  for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, -1]]) {
    yard.settle(0, 300);
    lead(2, 0, 0, x, y);
    const n = Math.hypot(x, y);
    expect(looks()[0]).toBeCloseTo(x / n, 1); expect(looks()[1]).toBeCloseTo(-y / n, 1);
    lead(4, 0, 0, 0, 0);
    expect(looks()[1]).toBeCloseTo(-y / n, 1);
  }
  yard.settle(0, 40);
  // 마당은 끼고 돌고, 막힌 자리에는 들어가지 않는다
  for (let i = 0; i < 20; i++) { lead(1, 0, 0, 0, -1); expect(Math.hypot(yard.spot.wx, yard.spot.wy)).toBeGreaterThan(20.9); }
  yard.barred = (_x, wy) => wy > 500;
  yard.settle(0, 480);
  lead(5, .5, 0, 0, 1);
  expect(yard.spot.wy).toBeLessThanOrEqual(500);
  expect(yard.spot.wx).toBeGreaterThan(20);
  yard.barred = undefined;
  // 모으면 멈춘다. 울타리 밖으로는 얼마든지 멀리 간다
  lead(.5, 0, .5, 0, 1);
  const still = yard.spot;
  lead(.5, 0, 1, 0, 1);
  expect(cat.current).toBe('crouch');
  expect(Math.hypot(yard.spot.wx - still.wx, yard.spot.wy - still.wy)).toBeLessThan(1e-6);
  lead(60, 0, 0, 0, 1);
  expect(yard.spot.wy).toBeGreaterThan(1200);
  // 놓아주면 집이 보이는 데서부터 걸어서 울타리 곁으로 돌아온다
  yard.comeHome();
  expect(Math.hypot(yard.spot.wx, yard.spot.wy)).toBeLessThan(80);
  for (let i = 0; i < 900; i++) yard.update(p, true, 1 / 30, 0, 0, 11.5);
  expect(Math.hypot(yard.spot.wx, yard.spot.wy)).toBeCloseTo(34, 0);
  // 길목의 나무를 뚫지 않고 끼고 돈다
  const trees = [{ wx: 0, wy: 34, radius: 2 }, { wx: 30, wy: -14, radius: 3 }, { wx: -33, wy: 3, radius: 2.5 }];
  yard.trees = trees;
  const clear = () => Math.min(...trees.map(t => Math.hypot(yard.spot.wx - t.wx, yard.spot.wy - t.wy) - t.radius));
  for (let i = 0; i < 300; i++) yard.update(p, true, 1 / 30, 1, 0, 0);
  for (const aim of [1.8, 3.1, 4.4, 5.6, .2, 2.6]) for (let i = 0; i < 700; i++) { yard.update(p, true, 1 / 30, aim, 0, 0); expect(clear()).toBeGreaterThan(3); }
  // 똑바로 들이받아도 한쪽으로 돌아 지나간다
  yard.trees = [{ wx: 0, wy: 100, radius: 2 }];
  yard.settle(0, 80);
  lead(6, 0, 0, 0, 1);
  expect(yard.spot.wy).toBeGreaterThan(110);
  yard.trees = [];
  yard.reset();
  expect(cat.group.visible).toBe(false);
});
