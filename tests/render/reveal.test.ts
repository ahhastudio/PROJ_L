import * as THREE from 'three';
import { expect, it } from 'vitest';
import { reveal } from '../../src/render/reveal';

it('리허설 동안 숨은 것과 빈 무리까지 그려지게 했다가 그대로 되돌린다', () => {
  const root = new THREE.Group(), hidden = new THREE.Group(), mesh = new THREE.Mesh(), crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
  const lamp = new THREE.Group();
  hidden.visible = false; crowd.count = 0; lamp.visible = false;
  lamp.add(new THREE.DirectionalLight());
  hidden.add(mesh, crowd); root.add(hidden, lamp);
  const back = reveal(root);
  expect([hidden.visible, mesh.frustumCulled, crowd.count]).toEqual([true, false, 1]);
  // 꺼 둔 빛이 켜지면 그 장면의 셰이더가 모두 달라진다
  expect(lamp.visible).toBe(false);
  back();
  expect([hidden.visible, mesh.frustumCulled, crowd.count]).toEqual([false, true, 0]);
});
