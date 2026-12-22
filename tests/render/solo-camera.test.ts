import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/render/camera';
import type { Stage } from '../../src/render/scene';
import { GAME_DATA } from '../../src/sim/data';
import { SOLO_HOLD, SOLO_SECONDS, SOLO_STRIKE, soloEye } from '../../src/solo-cinema';

const dt = 1 / 120;
/** 같은 판을 연출이 있을 때와 없을 때 나란히 돌린다. 되돌려 주는 자리는 초점을 뺀 세계 좌표. */
function fly(cls: 'sword' | 'archer' | 'mage', bearing: number) {
  const make = () => {
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, .1, 30000), rig = new CameraRig({ camera, origin: new THREE.Group() } as unknown as Stage, GAME_DATA.balance.camera);
    rig.userShake = 0;
    rig.setYard(0, 0, bearing, 1, 0); rig.snap(); rig.update(dt);
    return { camera, rig };
  };
  const plain = make(), solo = make(), out: { t: number; eye: THREE.Vector3; base: THREE.Vector3; turn: number; fov: number; baseFov: number; hero: THREE.Vector3 }[] = [];
  let d = 0;
  for (let t = 0; t < SOLO_SECONDS + .1; t += dt) {
    if (t > SOLO_STRIKE) d += 110 * dt;
    for (const { rig } of [plain, solo]) {
      if (t > SOLO_HOLD) rig.follow(d * Math.sin(bearing), d * Math.cos(bearing), bearing, dt, 1, 110); else rig.setYard(0, 0, bearing, 1, 0);
    }
    solo.rig.setSolo(soloEye(t, cls), 0, 0, bearing);
    plain.rig.update(dt); solo.rig.update(dt);
    out.push({ t, eye: solo.camera.position.clone().add(new THREE.Vector3(solo.rig.focusX, 0, -solo.rig.focusY)), base: plain.camera.position.clone().add(new THREE.Vector3(plain.rig.focusX, 0, -plain.rig.focusY)),
      turn: solo.camera.quaternion.angleTo(plain.camera.quaternion), fov: solo.camera.fov, baseFov: plain.camera.fov, hero: new THREE.Vector3(0, 1.2, 0) });
  }
  return out;
}

describe('혼자 쏠 때의 근접 카메라', () => {
  it.each(['sword', 'archer', 'mage'] as const)('%s: 본래 구도에서 이어져 들어가 얼굴 앞에 멈추고, 본래 추적 구도로 이어져 나온다', (cls) => {
    for (const bearing of [0, 1.57, 4.2]) {
      const frames = fly(cls, bearing), first = frames[0], last = frames.at(-1)!, close = frames.find((f) => f.t > SOLO_STRIKE)!;
      expect(first.eye.distanceTo(first.base)).toBeLessThan(.01);
      expect(last.eye.distanceTo(last.base)).toBeLessThan(.01);
      expect(last.turn).toBeLessThan(.001);
      expect(last.fov).toBeCloseTo(last.baseFov);
      // 내지르는 순간에는 용사 앞쪽 가까이에서 얼굴을 본다
      const ahead = new THREE.Vector3(Math.sin(bearing), 0, -Math.cos(bearing));
      expect(close.eye.dot(ahead)).toBeGreaterThan(1);
      expect(close.eye.distanceTo(close.hero)).toBeLessThan(3);
      for (let i = 1; i < frames.length; i++) {
        // 화면이 바뀌는 컷이 아니라 이어지는 움직임이다. 용사의 몸을 뚫지 않고 땅에 묻히지 않는다
        expect(frames[i].eye.distanceTo(frames[i - 1].eye)).toBeLessThan(2.2);
        expect(frames[i].eye.y).toBeGreaterThan(.29);
        expect(Math.hypot(frames[i].eye.x, frames[i].eye.z)).toBeGreaterThan(.75);
      }
    }
  });
});
