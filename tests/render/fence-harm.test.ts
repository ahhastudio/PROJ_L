import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { harmRail, RailChips } from '../../src/render/fence-harm';
import { addOutline, toonMaterial } from '../../src/render/toon';

describe('fence damage rendering', () => {
  it('isolates damage between panels while keeping the ink, shadow and fill in sync', () => {
    const make = () => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry().translate(0, .5, -14), toonMaterial(0xffffff));
      addOutline(mesh, .035);
      return mesh;
    };
    const a = make(), b = make();
    const wear = harmRail(a, 0), other = harmRail(b, 1);
    wear.x = .85;
    expect(other.x).toBe(0);
    const outline = a.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    for (const material of [a.material, outline.material, a.customDepthMaterial!]) {
      const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <opaque_fragment>' };
      type Args = Parameters<THREE.Material['onBeforeCompile']>;
      material.onBeforeCompile(shader as Args[0], {} as Args[1]);
      expect(shader.vertexShader).toContain('bendRail(position, transformed)');
      expect(Reflect.get(shader.uniforms, 'uRail').value).toBe(wear);
    }
  });

  it('recycles splinters and clears them when the yard is hidden', () => {
    const chips = new RailChips();
    for (let i = 0; i < 25; i++) chips.breakAt(i * .25, 14, i, true);
    chips.step(1 / 60, false);
    expect(chips.mesh.count).toBe(chips.mesh.instanceMatrix.count);
    expect(chips.mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    chips.step(.8, false);
    expect(chips.mesh.visible).toBe(false);
    chips.breakAt(0, 14, 1, false);
    chips.step(.05, false);
    expect(chips.mesh.count).toBeGreaterThan(0);
    chips.step(0, true);
    expect(chips.mesh.count).toBe(0);
    expect(chips.mesh.visible).toBe(false);
  });
});
