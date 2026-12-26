import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ARRIVE, LOUNGE, TitleTrip } from '../../src/render/title-trip';
import type { CameraRig } from '../../src/render/camera';
import { TitleSet } from '../../src/render/title-set';
import { Stage } from '../../src/render/scene';
import { CLASS_ORDER } from '../../src/sim/types';

function shot(aspect: number, home = false) {
  const camera = new THREE.PerspectiveCamera(45, aspect);
  const eye = new THREE.Vector3();
  const rig = {
    setShot(from: THREE.Vector3, at: THREE.Vector3, x: number, y: number, fov: number, roll: number) {
      eye.copy(from);
      eye.x += x;
      eye.z -= y;
      camera.position.copy(eye);
      camera.lookAt(at.clone().sub(from).add(eye));
      camera.fov = fov;
      camera.rotateZ(roll);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
  } as CameraRig;
  const trip = new TitleTrip(camera, rig, home);
  const advance = (seconds: number) => trip.update(seconds, -7, -2.2);
  advance(0);
  return { trip, camera, eye, advance };
}

describe.each([16 / 9, 4 / 3, 1, 9 / 16, 390 / 844])('풀백 화면비 %f', aspect => {
  it('렌즈를 고정하고 줄곧 뒤로 물러난 뒤 같은 자리에 멈춘다', () => {
    const { trip, camera, eye, advance } = shot(aspect);
    const lens = camera.fov;
    for (let i = 0; i < Math.ceil(ARRIVE * 60); i++) {
      const z = eye.z;
      advance(1 / 60);
      expect(eye.z).toBeGreaterThan(z);
      expect(camera.fov).toBe(lens);
    }
    advance(.01);
    expect(trip.home).toBe(true);
    expect(trip.speed).toBe(0);
    const end = eye.clone();
    advance(10);
    expect(eye).toEqual(end);
    expect(shot(aspect, true).eye).toEqual(end);
    const skip = shot(aspect);
    skip.advance(3);
    skip.trip.skip();
    skip.advance(0);
    expect(skip.eye).toEqual(end);
  });

  it('모든 용사가 화면 안에 있고 검사의 얼굴이 하단 메뉴보다 위에 있다', () => {
    const { camera } = shot(aspect, true);
    for (const [id, spot] of LOUNGE) {
      const point = new THREE.Vector3(spot.x, id === 'sword' ? 2.1 : 1.4, -spot.y).project(camera);
      expect(Math.abs(point.x), id).toBeLessThan(.95);
      expect(Math.abs(point.y), id).toBeLessThan(.72);
      if (id === 'sword' && aspect <= 1) expect(point.y).toBeGreaterThan(-.4);
    }
  });
});

it('해금한 용사만 연출에 참여하고 타이틀 종료 시 배율과 소품이 복원된다', () => {
  const { trip, camera } = shot(16 / 9, true);
  const stage = Object.assign(Object.create(Stage.prototype), { camera, origin: new THREE.Group() });
  const members = CLASS_ORDER.map(cls => ({
    cls, visible: cls === 'sword' || cls === 'mage', cleaning: false,
    actor: { object: new THREE.Group(), update() {}, play() {} },
  }));
  const set = new TitleSet(stage, members);
  set.update(trip);
  for (const member of members) {
    const body = member.actor.object;
    expect(body.position.y > 0).toBe(member.visible);
    expect(body.scale.x > 1).toBe(member.visible);
  }
  set.dispose();
  expect(stage.origin.children).toHaveLength(0);
  expect(camera.children).toHaveLength(0);
  for (const m of members) expect(m.actor.object.scale.toArray()).toEqual([1, 1, 1]);
});

it('들판에서 속도를 유지하고 마당으로 감속하기 시작하면 다시 가속하지 않는다', () => {
  const { eye, advance } = shot(16 / 9);
  const fps = 60, step = 1 / fps;
  let last = 0, slowing = false;
  for (let frame = 1; frame <= ARRIVE * fps; frame++) {
    const z = eye.z;
    advance(step);
    const speed = (eye.z - z) * fps;
    if (speed < last - 1e-5) slowing = true;
    if (slowing) expect(speed).toBeLessThanOrEqual(last + 1e-5);
    if (frame > 2.8 * fps + 1 && frame <= 5 * fps) expect(speed).toBeCloseTo(last, 4);
    last = speed;
  }
  expect(slowing).toBe(true);
});
