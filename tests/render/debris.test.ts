import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Debris } from '../../src/render/debris';

const spawn = { x: 0, y: 1, z: 0, vx: 1, vy: 3, vz: 0, size: 1, color: 0xff0000, life: 1 };

describe('Debris (파편 풀)', () => {
  it('살아 있는 조각은 상한을 넘지 않고(가장 오래된 것을 다시 쓴다), 수명이 다하면 모두 사라진다', () => {
    const parent = new THREE.Group();
    const d = new Debris(parent, 50);
    for (let i = 0; i < 400; i++) d.emit(spawn);
    expect(d.live).toBe(50);
    d.update(0.5);
    expect(d.live).toBe(50);
    d.update(0.6);
    expect(d.live).toBe(0);
    const m = new THREE.Matrix4();
    d.mesh.getMatrixAt(7, m);
    expect(m.determinant()).toBe(0);
  });

  it('나무, 집, 돌은 서로 다른 형상을 그리며 한도를 공유한다', () => {
    const parent = new THREE.Group();
    const shapes = ['chunk', 'leaf', 'beam', 'log', 'brick', 'tile', 'bough'] as const;
    const d = new Debris(parent, shapes.length);
    for (const shape of shapes) d.emit({ ...spawn, shape });
    d.update(0.01);
    const batches = parent.children as THREE.InstancedMesh[];
    expect(batches.filter(m => m.visible)).toHaveLength(shapes.length);
    expect(new Set(batches.map(m => m.geometry)).size).toBe(shapes.length);
    d.emit({ ...spawn, shape: 'leaf' });
    d.update(0.02);
    expect(d.mesh.visible).toBe(false);
    expect(batches.find(m => m.name === 'leaf')?.count).toBe(2);
    expect(batches.reduce((sum, m) => sum + m.count, 0)).toBe(shapes.length);
    d.clear();
    expect(batches.every(m => !m.visible && m.count === 0)).toBe(true);
  });

  it('같은 높이에서 날아간 나뭇잎은 통나무보다 천천히 떨어진다', () => {
    const parent = new THREE.Group();
    const d = new Debris(parent, 2);
    for (const shape of ['log', 'leaf'] as const) d.emit({ ...spawn, shape, y: 3, vy: 0, life: 2 });
    for (let i = 0; i < 30; i++) d.update(0.02);
    const height = (name: string) => {
      const mat = new THREE.Matrix4();
      (parent.getObjectByName(name) as THREE.InstancedMesh).getMatrixAt(0, mat);
      return mat.elements[13];
    };
    expect(height('leaf')).toBeGreaterThan(height('log') + 1);
    d.update(2);
    expect(d.live).toBe(0);
    expect(parent.children.every(m => !m.visible)).toBe(true);
  });

  it('clear는 모든 조각을 거둔다', () => {
    const d = new Debris(new THREE.Group(), 10);
    d.emit(spawn);
    d.clear();
    expect(d.live).toBe(0);
  });
});

it('기와와 통나무는 크기에 맞춰 바닥 위에 멈추고 첫 충돌에만 먼지를 낸다', () => {
  const parent = new THREE.Group(), d = new Debris(parent, 2);
  const impacts: string[] = [];
  d.onLand = (_x, _z, _size, shape) => impacts.push(shape);
  for (const shape of ['log', 'tile'] as const) d.emit({ ...spawn, shape, y: 3, size: 2, life: 4, tilt: .24 });
  for (let i=0; i<120; i++) d.update(1/60);
  expect(impacts.sort()).toEqual(['log','tile']);
  for (const [name, h] of [['log',.34],['tile',.16]] as const) {
    const mat = new THREE.Matrix4();
    (parent.getObjectByName(name) as THREE.InstancedMesh).getMatrixAt(0,mat);
    expect(mat.elements[13]).toBeCloseTo(h,2);
  }
});
