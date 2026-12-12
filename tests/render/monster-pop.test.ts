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
  expect(body.visible).toBe(false);
  view.setRun([{ ...m, alive: true }]);
  view.update(0, 12, 0.25);
  expect(body.visible).toBe(true);
  expect(body.scale.toArray()).toEqual([1, 1, 1]);
  expect(body.position.toArray()).toEqual([0, 0, -12]);
  expect(body.rotation.x).toBe(0);
});
