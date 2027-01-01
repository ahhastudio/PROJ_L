import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RelicFx } from '../../src/render/relic-fx';
import type { Stage } from '../../src/render/scene';
import type { Monster, RelicCue } from '../../src/sim/types';

describe('유물 이펙트', () => {
  it('월드 좌표에서 재생하고, 폭주해도 인스턴스 상한을 지키며 판이 끝나면 거둔다', () => {
    const origin = new THREE.Group();
    const fx = new RelicFx({ origin } as Stage);
    const stained: string[] = [];
    fx.onStain = (_x, _y, _r, dye) => stained.push(dye);
    let iced = [{ id: 3, alive: true, wx: 100, wy: 200, radius: 1, height: 2, frozen: 1 } as Monster];
    fx.iced = () => iced;
    const batches = origin.children as THREE.InstancedMesh[];
    const emit = (kind: RelicCue['kind'], radius = 3) => fx.emit({ type: 'relic', kind, wx: 101, wy: 203, radius, tx: 104, ty: 205 });
    emit('freeze');
    fx.update(.05);
    const ring = batches.find(m => m.geometry.type === 'TorusGeometry')!;
    const matrix = new THREE.Matrix4();
    ring.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBe(101);
    expect(matrix.elements[14]).toBe(-203);
    for (let i = 0; i < 200; i++) {
      for (const kind of ['split','arc','pull','breath','judgment','flame','eruption','reset','element'] as const) emit(kind);
      emit('arc', 1);
    }
    fx.update(.05);
    for (const b of batches) {
      expect(b.visible).toBe(true);
      expect(b.count).toBeLessThanOrEqual(b.instanceMatrix.count);
      expect(b.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    }
    expect([...new Set(stained)].sort()).toEqual(['abyss', 'frost', 'volt']);
    iced = [];
    fx.update(2);
    expect(batches.every(b => !b.visible && b.count === 0)).toBe(true);
    emit('arc');
    fx.update(.05);
    fx.clear();
    expect(batches.every(b => !b.visible)).toBe(true);
  });
});
