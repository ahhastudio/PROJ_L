import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig, CAT_SPAN, CAT_VIEW, type FlightLane } from '../../src/render/camera';
import type { Stage } from '../../src/render/scene';
import { Vista } from '../../src/render/vista';
import { GAME_DATA } from '../../src/sim/data';

const stage = (): Stage => ({ camera: new THREE.PerspectiveCamera(55, 16 / 9, .1, 30000), origin: new THREE.Group() }) as unknown as Stage;

describe('빠른 기술이 날아가는 길', () => {
  it('추적할 때만 있고, 초점이 뒤처져도 카메라 앞의 기술을 가리킨다', () => {
    const s = stage(), rig = new CameraRig(s, GAME_DATA.balance.camera);
    rig.drama = 1;
    expect(rig.lane).toBeNull();
    const b = .6, dt = 1 / 60;
    let d = 0;
    for (let i = 0; i < 180; i++) { d += 5000 * dt; rig.follow(d * Math.sin(b), d * Math.cos(b), b, dt, 1.2, 5000); rig.update(dt); }
    const lane = rig.lane!, eye = s.camera.position;
    expect(lane.speed).toBeGreaterThan(4000);
    // 초점은 수백 m 뒤에 있지만 카메라는 길에서 45m 안, 기술 바로 뒤에 있다
    expect(Math.hypot(lane.x, lane.z)).toBeGreaterThan(300);
    const x = eye.x - lane.x, z = eye.z - lane.z;
    expect(Math.abs(x * lane.dz - z * lane.dx)).toBeLessThan(30);
    expect(x * lane.dx + z * lane.dz).toBeLessThan(0);
    expect(Math.hypot(x, z)).toBeLessThan(80);
    rig.setYard(0, 0, 0);
    expect(rig.lane).toBeNull();
  });

  it('원경은 기술을 쫓는 동안만 길을 비우고, 빠를수록 더 멀리서부터 비킨다', () => {
    const s = stage(), vista = new Vista(s, GAME_DATA);
    const mesh = s.origin.children.find((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && /^vista-toon/.test((o.material as THREE.Material).customProgramCacheKey()))!;
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: 'void main() {\n#include <begin_vertex>\n}', fragmentShader: '' };
    (mesh.material as THREE.Material).onBeforeCompile(shader as never, null as never);
    for (const name of ['vistaLane', 'vistaRoom', 'vistaReach']) expect(shader.vertexShader).toContain(name);
    expect(shader.uniforms.vistaReach.value).toBeGreaterThan(0);
    const room = shader.uniforms.vistaRoom.value as THREE.Vector3, lane: FlightLane = { x: 10, z: -500, dx: 0, dz: -1, speed: 1000 };
    expect(room.x).toBe(0);
    for (let i = 0; i < 90; i++) vista.clearLane(lane, 1 / 60);
    expect(room.x).toBeGreaterThan(.99);
    expect((shader.uniforms.vistaLane.value as THREE.Vector4).toArray()).toEqual([10, -500, 0, -1]);
    const slow = room.y;
    vista.clearLane({ ...lane, speed: 6000 }, 1 / 60);
    expect(room.y).toBeGreaterThan(slow);
    expect(room.y).toBeGreaterThan(room.z);
    for (let i = 0; i < 180; i++) vista.clearLane(null, 1 / 60);
    expect(room.x).toBeLessThan(.001);
  });

  it('고양이가 달려 나가도 카메라가 제자리에 남지 않고 바로 뒤에 붙는다', () => {
    const s = stage(), rig = new CameraRig(s, GAME_DATA.balance.camera), dt = 1 / 60, b = .6;
    const away = (d: number): number => Math.hypot(s.camera.position.x - (d * Math.sin(b) - rig.focusX), s.camera.position.z + (d * Math.cos(b) - rig.focusY));
    for (let i = 0; i < 60; i++) { rig.setCat(0, 0, b, 0); rig.update(dt); }
    const stand = away(0);
    for (let i = 0; i < 60; i++) { rig.setCat(0, 0, b, 1); rig.update(dt); }
    const held = away(0);
    // 모으면 눈에 띄게 다가선다
    expect(held).toBeLessThan(stand * .75);
    let d = 0, v = 0, far = 0;
    for (let i = 0; i < 180; i++) {
      v = Math.min(900, v + 700 * dt); d += v * dt;
      rig.follow(d * Math.sin(b), d * Math.cos(b), b, dt, 1.2, CAT_VIEW, true, CAT_SPAN);
      rig.update(dt);
      far = Math.max(far, away(d));
    }
    expect(far).toBeLessThan(45);
    expect(away(d)).toBeGreaterThan(35);
  });
});
