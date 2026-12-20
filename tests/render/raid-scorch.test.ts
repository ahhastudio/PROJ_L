import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { RaidScorchView, scorchFade } from '../../src/render/raid-scorch';
import { SCORCH_CAPACITY } from '../../src/sim/raid';

const patch = (x: number, y: number, radius = 4, left = 3) => ({ x, y, radius, left });

describe('Scorched Ground discs', () => {
  it('draws one disc per patch at the patch point, sized to its radius', () => {
    const root = new THREE.Group(), view = new RaidScorchView(root);
    expect(root.children).toContain(view.mesh);
    view.update([patch(10, 20, 4), patch(-5, 7, 2.5)]);
    expect(view.mesh.count).toBe(2);
    expect(view.mesh.visible).toBe(true);
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    view.mesh.getMatrixAt(1, m);
    m.decompose(p, q, s);
    expect(p.x).toBeCloseTo(-5);
    expect(p.z).toBeCloseTo(-7);
    expect(s.x).toBeCloseTo(2.5);
    expect(s.z).toBeCloseTo(2.5);
  });

  it('never draws more than the cap, keeps the newest, and hides when empty', () => {
    const view = new RaidScorchView(new THREE.Group());
    view.update(Array.from({ length: 70 }, (_, i) => patch(i, 0)));
    expect(view.mesh.count).toBe(SCORCH_CAPACITY);
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    view.mesh.getMatrixAt(0, m);
    expect(p.setFromMatrixPosition(m).x).toBeCloseTo(6);
    view.update([]);
    expect(view.mesh.count).toBe(0);
    expect(view.mesh.visible).toBe(false);
  });

  it('fades with the time left', () => {
    expect(scorchFade(3)).toBe(1);
    expect(scorchFade(.5)).toBeCloseTo(.5);
    expect(scorchFade(0)).toBe(0);
    const view = new RaidScorchView(new THREE.Group());
    view.update([patch(0, 0, 4, 3), patch(0, 0, 4, .25)]);
    const a = new THREE.Color(), b = new THREE.Color();
    view.mesh.getColorAt(0, a);
    view.mesh.getColorAt(1, b);
    expect(b.r).toBeLessThan(a.r * .5);
  });
});
