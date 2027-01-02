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

it('공유 형상은 한 삼각형만 예행하고 구간과 무리 수를 돌려놓는다', () => {
  const g = new THREE.InstancedBufferGeometry(), m = new THREE.MeshBasicMaterial();
  g.setDrawRange(6, 300); g.instanceCount = 200;
  const crowd = new THREE.InstancedMesh(new THREE.PlaneGeometry(), m, 100);
  const parts = new THREE.BoxGeometry();
  const scene = new THREE.Scene().add(new THREE.Mesh(g, m), new THREE.Mesh(g, m), crowd, new THREE.Mesh(parts, [m, m]));
  const restore = reveal(scene);
  expect(g.drawRange).toEqual({ start: 6, count: 3 });
  expect([crowd.count, g.instanceCount, parts.drawRange.count]).toEqual([1, 1, Infinity]);
  restore();
  expect(g.drawRange).toEqual({ start: 6, count: 300 });
  expect([crowd.count, g.instanceCount, crowd.geometry.drawRange.count]).toEqual([100, 200, Infinity]);
});

it('하나만 그리는 동안 잰 범위를 남기지 않는다', async () => {
  const THREE = await import('three'), { reveal: show } = await import('../../src/render/reveal');
  const many = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
  many.setMatrixAt(0, new THREE.Matrix4());
  many.setMatrixAt(1, new THREE.Matrix4().setPosition(100, 0, 0));
  const back = show(many);
  many.computeBoundingSphere();
  back();
  many.boundingSphere ?? many.computeBoundingSphere();
  expect(many.count).toBe(2);
  expect(many.boundingSphere!.radius).toBeGreaterThan(50);
});
