import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraRig } from '../../src/render/camera';
import type { Stage } from '../../src/render/scene';
import { MAKERS, setArrowWidth, setWaveScale } from '../../src/render/skill-visuals';
import { makeBlast } from '../../src/render/toon-fx';
import { GAME_DATA } from '../../src/sim/data';

vi.mock('../../src/render/toon', () => ({ glowTexture: () => new THREE.Texture() }));

describe('공격 이펙트', () => {
  it('성직자의 공격 폭은 넓어져도 별의 가로세로 비율은 일정하다', () => {
    const wave = MAKERS.priest();
    for (const width of [3, 6.5, 3]) {
      setWaveScale(wave, width, 1, 1.8, 1.2, 0.8);
      const seal = wave.anim[0].getWorldScale(new THREE.Vector3());
      expect(seal.x).toBeCloseTo(seal.y);
      expect(wave.group.scale.x).toBeCloseTo(width * 0.88);
    }
  });

  it('강화한 화살을 풀에서 다시 꺼내 쓸 때 폭과 높이가 돌아온다', () => {
    const v = MAKERS.archer();
    const arrow = v.anim[1], height = v.height;
    setArrowWidth(v, 3);
    expect(arrow.scale.x).toBeGreaterThan(1);
    expect(v.height).toBeGreaterThan(height);
    setArrowWidth(v, 0.5);
    expect(arrow.scale.toArray()).toEqual([1, 1, 1]);
    expect(v.height).toBe(height);
  });

  it('화살, 불덩이, 폭발은 가려짐을 검사하되 잉크 후처리에 깊이를 남기지 않는다', () => {
    for (const obj of [MAKERS.archer().group, MAKERS.mage().group, makeBlast().ball]) {
      obj.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        expect(child.material.depthTest).toBe(true);
        expect(child.material.depthWrite).toBe(false);
      });
    }
  });

  it.each([60, 900])('세로 화면에서 합동기의 중심을 따라간다 (속도 %i)', (speed) => {
    const camera = new THREE.PerspectiveCamera(55, 390 / 844, 0.1, 40000);
    const rig = new CameraRig({ camera } as Stage, GAME_DATA.balance.camera);
    rig.drama = 1;
    for (let i = 0; i < 120; i++) {
      rig.follow(0, 0, Math.PI / 4, 1 / 30, 1.2, speed);
      rig.update(1 / 30);
      if (i < 60) continue;
      camera.updateMatrixWorld();
      const center = new THREE.Vector3(0, 2.2, 0).project(camera);
      expect(Math.abs(center.x)).toBeLessThan(0.2);
    }
  });
});
