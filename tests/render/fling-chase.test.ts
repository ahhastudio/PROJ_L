// 빠른 공격을 쫓는 동안 맞은 몸이 카메라와 함께 가는지. 느린 컴퓨터에서는 한 프레임에 200m 가까이 움직인다.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { launchFling } from '../../src/fling';
import { FlingBodies } from '../../src/render/fling-bodies';
import type { Stage } from '../../src/render/scene';

/** 북쪽으로 speed(m/s)로 0.3초 쫓은 뒤 카메라와 몸 사이의 거리. 몸이 버려졌으면 null */
function chase(speed: number, fps: number, chasing: boolean): number | null {
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, .1, 4000), stage = { origin: new THREE.Group(), camera, focusX: 0, focusY: 0 } as unknown as Stage & { focusY: number };
  camera.position.set(0, 22, 50); camera.lookAt(0, 1, -14); camera.updateMatrixWorld(true);
  const flung = new FlingBodies(stage), dt = 1 / fps;
  flung.update(dt, true, 0, 0, chasing);
  flung.add(launchFling({ kind: 'char', type: 'goblin', x: 0, y: 90, height: 1.3, bearing: 0, lateral: .5, yaw: 0, zeal: 1, seed: .5, riding: true, reach: flung.reach(0, 90, .5) }));
  for (let t = 0; t < .3; t += dt) { stage.focusY += speed * dt; flung.update(dt, true, 0, speed * dt, chasing); }
  const f = flung.flying[0];
  return f ? f.y - (stage.focusY - 50) : null;
}

describe('빠르게 쫓을 때 맞은 몸', () => {
  it('3000m 너머의 속도와 낮은 프레임에서도 화면 앞에 남는다', () => {
    for (const [speed, fps] of [[2600, 60], [4000, 30], [5600, 30], [4000, 18]]) {
      const gap = chase(speed, fps, true);
      expect(gap, `${speed}m/s ${fps}fps`).not.toBeNull();
      expect(gap!, `${speed}m/s ${fps}fps`).toBeGreaterThan(8);
      expect(gap!, `${speed}m/s ${fps}fps`).toBeLessThan(110);
    }
  });

  it('쫓는 중이 아닐 때 화면이 건너뛰면 따라가지 않는다', () => {
    expect(chase(4000, 18, false)).toBeNull();
  });
});
