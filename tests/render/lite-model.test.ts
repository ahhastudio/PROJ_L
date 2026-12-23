import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { countTriangles, liteReady, makeLite, simplify, triangles } from '../../src/render/lite-model';

beforeAll(() => liteReady);

it('삼각형을 목표 가까이 줄이고, 원본은 건드리지 않으며, 크기는 거의 그대로다', () => {
  const ball = new THREE.SphereGeometry(1, 64, 48), before = triangles(ball), less = simplify(ball, 400);
  expect(triangles(less)).toBeLessThanOrEqual(400);
  expect(triangles(less)).toBeGreaterThan(250);
  expect(triangles(ball)).toBe(before);
  // 남은 삼각형이 쓰는 꼭짓점만으로 잰 크기
  const box = new THREE.Box3(), p = new THREE.Vector3(), used = less.index!;
  for (let i = 0; i < used.count; i++) box.expandByPoint(p.fromBufferAttribute(less.attributes.position, used.getX(i)));
  for (const side of box.getSize(p).toArray()) { expect(side).toBeGreaterThan(1.9); expect(side).toBeLessThanOrEqual(2.001); }
});

it('재질이 여럿인 형상은 나뉜 구역을 지키고, 작은 부품도 사라지지 않는다', () => {
  const ball = new THREE.SphereGeometry(1, 48, 32), half = Math.floor(ball.index!.count / 6) * 3;
  ball.clearGroups(); ball.addGroup(0, half, 0); ball.addGroup(half, ball.index!.count - half, 1);
  const less = simplify(ball, 300);
  expect(less.groups.map(g => g.materialIndex)).toEqual([0, 1]);
  expect(less.groups[1].start).toBe(less.groups[0].count);
  expect(less.groups[0].count + less.groups[1].count).toBe(less.index!.count);

  const root = new THREE.Group(), skin = new THREE.MeshBasicMaterial(), shell = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), skin), bead = new THREE.Mesh(new THREE.SphereGeometry(.1, 16, 12), skin);
  body.add(new THREE.Mesh(body.geometry.clone(), shell));
  root.add(body, bead);
  const all = countTriangles(root);
  makeLite(root, 600);
  expect(countTriangles(root)).toBeLessThan(all * .15);
  expect(triangles(bead.geometry)).toBeGreaterThan(20);
  // 외곽선 껍질도 몸과 같은 삼각형만 남긴다
  expect(triangles((body.children[0] as THREE.Mesh).geometry)).toBe(triangles(body.geometry));
});
