import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { groveHeight, STEPS, TreeGrove } from '../../src/render/tree-grove';
import { LITTER_HELPERS, LITTER_PAINT } from '../../src/render/ground-litter';
import { TREE_SIZE, worldTree } from '../../src/render/world-tree';

describe('세계수 밑의 숲', () => {
  it('버섯 셋은 고양이가 한 번에 뛰어오를 만큼씩 높아진다', () => {
    let last = 0;
    for (const s of STEPS) {
      const h = groveHeight(s.x, s.z);
      expect(h).toBe(s.h);
      expect(h - last).toBeGreaterThan(4);
      expect(h - last).toBeLessThan(12);
      last = h;
    }
    expect(groveHeight(0, 330)).toBe(0);
  });

  it('계단 앞길과 버섯으로 오르는 길은 비워 둔다', () => {
    const { group } = worldTree(), grove = group.getObjectByName('grove')!, m = new THREE.Matrix4(), p = new THREE.Vector3();
    expect(grove.scale.x * TREE_SIZE).toBeCloseTo(1);
    let seen = 0;
    for (const o of grove.children) {
      if (!(o instanceof THREE.InstancedMesh) || o.material.defines.DRIFT || !o.frustumCulled) continue;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        if (p.y > 100 || STEPS.some(s => s.x === p.x && s.z === p.z)) continue;
        seen++;
        expect(Math.abs(p.x) < 34 && p.z > 0).toBe(false);
        expect(Math.hypot(p.x + 60, p.z - 352)).toBeGreaterThan(24);
      }
    }
    expect(seen).toBeGreaterThan(500);
  });

  it('멀어지면 작은 것은 그리지 않는다', () => {
    const grove = new TreeGrove([], 1), camera = new THREE.PerspectiveCamera(), hidden = (): number => grove.root.children.filter(o => !o.visible).length;
    grove.update(0, camera);
    expect(hidden()).toBe(0);
    camera.position.set(0, 0, 3000);
    grove.update(0, camera);
    expect(hidden()).toBeGreaterThan(4);
  });

  it('이끼는 세계수 자리에 깔린다', () => {
    const w = GAME_DATA.wonders.find(o => o.id === 'tree')!;
    expect(LITTER_HELPERS).toContain(`vec2(${w.x.toFixed(1)}, ${(-w.y).toFixed(1)})`);
    expect(LITTER_PAINT).not.toContain('v_ground');
  });
});
