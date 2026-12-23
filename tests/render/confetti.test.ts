import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Confetti } from '../../src/render/confetti';

describe('꽃가루', () => {
  it('상한을 넘지 않고, 땅 아래로 꺼지지 않으며, 8초 안에 모두 사라진다', () => {
    const parent = new THREE.Group(), c = new Confetti(parent, 60);
    c.burst(0, 3, 0, 200, 12, .3, 1, .3);
    expect(c.live).toBe(60);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 240; i++) {
      c.update(1 / 30);
      expect(c.meshes[0].count + c.meshes[1].count).toBe(c.live);
      for (const mesh of c.meshes) for (let j = 0; j < mesh.count; j++) {
        mesh.getMatrixAt(j, m);
        expect(m.elements[13]).toBeGreaterThan(0);
      }
    }
    expect(c.live).toBe(0);
    expect(c.meshes.some(mesh => mesh.visible)).toBe(false);
  });
  it('튀어 오른 뒤 천천히 내려앉고, 치우면 바로 사라진다', () => {
    const c = new Confetti(new THREE.Group(), 40);
    c.burst(0, 10, 0, 40, 10, 1, 1, 0);
    const height = () => { const m = new THREE.Matrix4(); let y = 0; for (let j = 0; j < c.meshes[0].count; j++) { c.meshes[0].getMatrixAt(j, m); y += m.elements[13]; } return y / c.meshes[0].count; };
    for (let i = 0; i < 6; i++) c.update(1 / 30);
    const top = height();
    expect(top).toBeGreaterThan(10);
    for (let i = 0; i < 60; i++) c.update(1 / 30);
    expect(height()).toBeLessThan(top);
    expect(height()).toBeGreaterThan(top - 8);
    c.clear();
    expect(c.live).toBe(0);
    expect(c.meshes[0].visible).toBe(false);
  });
});
