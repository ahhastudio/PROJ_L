import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import type { Monster } from '../../src/sim/types';
import { MonsterView } from '../../src/render/monster-view';
import { Stage } from '../../src/render/scene';

it('고블린은 눌렸다가 뒤로 튀고 다음 등장 때 원래 자세로 돌아온다', () => {
  const origin = new THREE.Group();
  const view = new MonsterView({ origin, place: Stage.prototype.place } as Stage, GAME_DATA);
  const m: Monster = {
    id: 0, type: 'goblin', key: 'test', wx: 0, wy: 12, d: 12, x: 0,
    hp: 1, maxHp: 1, gold: 1, height: 1, radius: 0.6, burned: false, alive: true, demonic: false, blocksRoad: false,
  };
  const puffs: number[][] = [];
  view.onScatter = (...at) => puffs.push(at);
  view.setRun([m]);
  view.update(0, 12, 0.1);
  const body = origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  m.alive = false;
  view.onEvent({ type: 'kill', monsterId: 0, gold: 1, by: 'mage' });
  view.update(0, 12, 0.045);
  expect(body.scale.y).toBeLessThan(0.7);
  view.update(0, 12, 0.2);
  expect(body.position.y).toBeGreaterThan(1);
  expect(body.position.z).toBeLessThan(-12);
  expect(m.wy).toBe(12);
  view.update(0, 12, 0.3);
  expect(body.visible).toBe(true);
  expect(body.scale.x).toBeLessThan(0.6);
  expect(puffs).toHaveLength(1);
  const center = new THREE.Vector3(0, body.scale.y * m.height / 2, 0).applyQuaternion(body.quaternion).add(body.position);
  expect(puffs[0].slice(0, 3)).toEqual([center.x, -center.z, center.y]);
  expect(puffs[0][1]).toBeGreaterThan(12);
  view.update(0, 12, 0.17);
  expect(puffs).toHaveLength(1);
  expect(body.visible).toBe(false);
  view.setRun([{ ...m, alive: true }]);
  view.update(0, 12, 0.25);
  expect(body.visible).toBe(true);
  expect(body.scale.toArray()).toEqual([1, 1, 1]);
  expect(body.position.toArray()).toEqual([0, 0, -12]);
  expect(body.rotation.x).toBe(0);
});

it('첫 결계 문지기는 일반 몬스터 상세 표시 한도 밖에서도 피격 전후 같은 배우를 쓴다', () => {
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
  view.onEvent({ type: 'kill', monsterId: gate.id, gold: 1, by: 'sword' });
  view.update(0, 260, 0.7);
  expect(body.visible).toBe(true);
  expect(body.scale.toArray()).toEqual([1, 1, 1]);
  view.update(0, 270, 0.3);
  expect(body.visible).toBe(false);
});
