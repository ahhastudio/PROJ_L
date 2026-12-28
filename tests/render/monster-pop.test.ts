import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import type { Monster } from '../../src/sim/types';
import { MonsterView } from '../../src/render/monster-view';
import { Stage } from '../../src/render/scene';

const goblin = (): Monster => ({
  id: 0, type: 'goblin', key: 'test', wx: 0, wy: 12, d: 12, x: 0,
  hp: 1, maxHp: 1, gold: 1, height: 1, radius: 0.6, burned: false, alive: true, demonic: false, blocksRoad: false,
});
/** 날아가는 몸의 가운데 */
function flungAt(origin: THREE.Group, i = 0): THREE.Vector3 {
  const mesh = origin.getObjectByName('flung-goblin') as THREE.InstancedMesh, m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  return new THREE.Vector3(0, .5, 0).applyMatrix4(m);
}

it('쓰러진 고블린은 굳었다가 튀어 날아가 한 번 흩어지고, 다음 등장 때 배우는 원래 자세다', () => {
  const origin = new THREE.Group();
  const view = new MonsterView({ origin, place: Stage.prototype.place } as Stage, GAME_DATA);
  const m = goblin(), puffs: unknown[][] = [];
  view.onScatter = (...at) => puffs.push(at);
  view.setRun([m]);
  view.update(0, 12, 0.1);
  const body = origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  const originalScale = body.scale.clone();
  m.alive = false;
  view.onEvent({ type: 'kill', monsterId: 0, gold: 1, by: 'mage' });
  // 배우는 바로 물러나고 인스턴스가 이어받는다
  expect(body.visible).toBe(false);
  view.update(0, 12, 0.02);
  const mesh = origin.getObjectByName('flung-goblin') as THREE.InstancedMesh;
  expect(mesh.count).toBe(1);
  expect(flungAt(origin).z).toBeCloseTo(-12, 0);
  for (let i = 0; i < 10; i++) view.update(0, 12, 0.03);
  expect(flungAt(origin).y).toBeGreaterThan(1.5);
  expect(m.wy).toBe(12);
  expect(puffs).toHaveLength(0);
  for (let i = 0; i < 40; i++) view.update(0, 12, 0.03);
  expect(puffs).toHaveLength(1);
  expect(puffs[0][4]).toBe('char');
  expect(mesh.visible).toBe(false);
  view.setRun([{ ...m, alive: true }]);
  view.update(0, 12, 0.25);
  expect(body.visible).toBe(true);
  expect(body.scale).toEqual(originalScale);
  expect(body.position.toArray()).toEqual([0, 0, -12]);
  expect(body.rotation.x).toBe(0);
});

it('자란 검에 베이면 두 조각이 난다', () => {
  const origin = new THREE.Group();
  const view = new MonsterView({ origin, place: Stage.prototype.place } as Stage, GAME_DATA);
  const m = goblin();
  view.setRun([m]);
  view.update(0, 12, 0.1);
  m.alive = false;
  view.onEvent({ type: 'kill', monsterId: 0, gold: 1, by: 'sword' });
  view.update(0, 12, 0.02);
  expect((origin.getObjectByName('flung-goblin') as THREE.InstancedMesh).count).toBe(2);
});

it('맞고 버틴 몸은 번쩍인 뒤 밀려났다가 제자리와 제 색으로 돌아온다', () => {
  const origin = new THREE.Group();
  const view = new MonsterView({ origin, place: Stage.prototype.place } as Stage, GAME_DATA);
  const m = { ...goblin(), hp: 5, maxHp: 5 };
  view.setRun([m]);
  view.update(0, 12, 0.1);
  const body = origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  const skins = () => { const out: THREE.Material[] = []; body.traverse(o => { if (o instanceof THREE.Mesh) out.push(o.material as THREE.Material); }); return out; };
  const before = skins();
  const originalScale = body.scale.clone();
  view.onEvent({ type: 'hit', monsterId: 0, projId: 1, damage: 1 });
  expect(skins().some(x => x instanceof THREE.MeshBasicMaterial && !before.includes(x))).toBe(true);
  view.update(0, 12, 0.03);
  view.update(0, 12, 0.12);
  expect(skins()).toEqual(before);
  expect(body.position.z).toBeLessThan(-12.2);
  for (let i = 0; i < 6; i++) view.update(0, 12, 0.1);
  expect(body.position.z).toBeCloseTo(-12, 5);
  expect(body.scale).toEqual(originalScale);
});

it('첫 결계 문지기는 일반 몬스터 상세 표시 한도 밖에서도 맞고 버티다가 쓰러질 때 통째로 날아간다', () => {
  const origin = new THREE.Group();
  const view = new MonsterView({ origin, place: Stage.prototype.place } as Stage, GAME_DATA, undefined, 0);
  const gate: Monster = {
    id: 1, type: 'gatekeeper', key: 'ward:200', wx: 0, wy: 200, d: 200, x: 0,
    hp: 2, maxHp: 2, gold: 1, height: 10, radius: 1.5, burned: false, alive: true, demonic: true, blocksRoad: true,
  };
  view.setRun([gate]);
  view.update(0, 0, 0.1);
  const body = origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  expect(body.position.z).toBe(-200);
  view.update(0, 200, 0.1);
  view.onEvent({ type: 'hit', monsterId: gate.id, projId: 1, damage: 1 });
  view.update(0, 240, 0.1);
  expect(body.visible).toBe(true);
  gate.alive = false;
  view.onEvent({ type: 'kill', monsterId: gate.id, gold: 1, by: 'archer' });
  // 큰 몸은 배우 대신 통째로 넘어가며, 보통 몸보다 오래 화면에 남는다
  view.update(0, 240, 0.1);
  expect(body.visible).toBe(false);
  const flung = origin.getObjectByName('flung-gatekeeper') as THREE.InstancedMesh;
  expect(flung.count).toBe(1);
  for (let i = 0; i < 9; i++) view.update(0, 240, 0.1);
  expect(flung.visible).toBe(true);
  for (let i = 0; i < 8; i++) view.update(0, 240, 0.1);
  expect(flung.visible).toBe(false);
});
