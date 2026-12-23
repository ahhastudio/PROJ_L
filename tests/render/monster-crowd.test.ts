import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import type { Visitor } from '../../src/sim/yard-visitors';
import type { Monster, Projectile } from '../../src/sim/types';
import { createActor } from '../../src/render/assets';
import { MonsterView } from '../../src/render/monster-view';
import { Stage } from '../../src/render/scene';

function monster(id: number, wy: number): Monster {
  return {
    id, key: 'crowd' + id, type: 'goblin', wx: 0, wy, d: wy, x: 0, hp: 1, maxHp: 1, gold: 1,
    height: 1.3, radius: .5, burned: false, alive: true, demonic: false, blocksRoad: false,
  };
}

function stageForTest(): Stage {
  const camera = new THREE.PerspectiveCamera(60, 1, .1, 1000);
  camera.position.y = 1;
  return { camera, origin: new THREE.Group(), place: Stage.prototype.place } as Stage;
}

function actorIndices(): number {
  let count = 0;
  createActor('goblin').object.traverseVisible(o => {
    if (o instanceof THREE.Mesh && o.material.side !== THREE.BackSide) {
      count += (o.geometry.index ?? o.geometry.attributes.position).count;
    }
  });
  return count;
}

it('원거리 무리는 표시할 수에 맞춰 늘어나며 카메라만 돌려도 같은 원본 모델을 쓴다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([...Array.from({ length: 300 }, (_, i) => monster(i, 80 + i)), monster(300, -15)]);
  view.update(0, 0, .01);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.geometry.index?.count).toBe(actorIndices());
  expect(mesh.count).toBe(300);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(-80);
  stage.camera.rotation.y = Math.PI;
  view.update(0, 0, .01);
  expect(mesh.count).toBe(1);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(15);
  view.setHidden(true);
  view.update(0, 0, .01);
  expect(mesh.visible).toBe(false);
});

it('초점이 멀리 이동하면 화면 원점을 옮겨도 보이는 무리만 남긴다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([monster(0, 2020), monster(1, 1980)]);
  view.update(0, 2000, .01);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.count).toBe(1);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(-2020);
});

it('마당이 커지면 기존 배우를 재등록하지 않고 새 손님도 그린다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  const guest = (id: number): Visitor => ({
    monster: { ...monster(id, 20 + id), visitor: true }, pose: 'wait',
    phase: 0, yaw: 0, speed: 0, hop: 0, alertTime: 0,
  });
  const guests = [guest(0)];
  view.setVisitors(guests);
  view.update(0, 0, .1);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.count).toBe(1);
  guests.push(guest(1), guest(2));
  view.update(0, 0, .1);
  expect(mesh.count).toBe(3);
  view.setVisitors([]);
  view.update(0, 0, .1);
  expect(mesh.visible).toBe(false);
});

it('각성 판정은 카메라 안의 배우와 무리를 함께 읽고 화면 밖과 숨겨진 적은 뺀다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 1);
  const front = monster(0, 2010), crowd = monster(1, 2100), behind = monster(2, 1990);
  const side = { ...monster(3, 2020), wx: 32 };
  view.setRun([front, crowd, behind, side]);
  view.update(0, 2000, .01);
  expect(view.screenTargets()).toEqual([front, crowd]);
  stage.camera.rotation.y = Math.PI;
  view.update(0, 2000, .01);
  expect(view.screenTargets()).toEqual([behind]);
  view.setHidden(true);
  expect(view.screenTargets()).toEqual([]);
});

it('기술이 스치면 묶어 그리는 무리도 들썩였다가 제자리로 돌아온다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([{ ...monster(0, 80), wx: 4 }]);
  view.update(0, 0, .01);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh, matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  const still = matrix.clone();
  const shot = { id: 3, cls: 'sword', ox: 0, oy: 0, bearing: 0, d: 70, x: 0, alive: true } as Projectile;
  view.followShots([shot]);
  view.update(0, 0, .05);
  shot.d = 90;
  view.update(0, 0, .1);
  mesh.getMatrixAt(0, matrix);
  const middle = new THREE.Vector3(0, .65, 0).applyMatrix4(matrix);
  expect(middle.x).toBeGreaterThan(4.1);
  expect(middle.y).toBeGreaterThan(.8);
  view.followShots([]);
  for (let i = 0; i < 40; i++) view.update(0, 0, .05);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBeCloseTo(still.elements[12], 5);
  expect(matrix.elements[13]).toBeCloseTo(still.elements[13], 5);
});
