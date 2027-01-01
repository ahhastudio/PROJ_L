import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { spiralArc } from '../../src/chase-preview';
import { CameraRig, FLYBY_SECONDS, RUSH_SECONDS, VIEW_FAR, VIEW_FREE } from '../../src/render/camera';
import { LandmarkMarkers } from '../../src/render/landmarks';
import type { Stage } from '../../src/render/scene';
import { GAME_DATA } from '../../src/sim/data';

function scene(aspect = 16 / 9) {
  const camera = new PerspectiveCamera(55, aspect, .1, 30000);
  const rig = new CameraRig({ camera } as Stage, GAME_DATA.balance.camera);
  return { rig, camera };
}

describe('마당과 추적 카메라', () => {
  it('기사단을 따라 올라가면 건너뛰기와 같은 남쪽 탑뷰에 정착한다', () => {
    const start = (skip: boolean) => {
      const { rig, camera } = scene();
      rig.setYard(0, 11.5, Math.PI);
      rig.revealKnights(skip);
      rig.returnHome(false);
      expect(rig.free).toBe(true);
      expect(rig.followingKnights).toBe(!skip);
      return { rig, camera };
    };
    const { rig, camera } = start(false), end = start(true).camera;
    const prev = camera.position.clone(), turn = camera.quaternion.clone();
    for (let i = 0; i < 240; i++) {
      rig.update(1 / 60);
      expect(camera.position.distanceTo(prev)).toBeLessThan(2);
      expect(camera.quaternion.angleTo(turn)).toBeLessThan(.07);
      prev.copy(camera.position);
      turn.copy(camera.quaternion);
    }
    expect(rig.followingKnights).toBe(false);
    expect(camera.position.distanceTo(end.position)).toBeLessThan(.01);
    expect(camera.quaternion.angleTo(end.quaternion)).toBeLessThan(.001);
  });

  it('휠을 굴린 첫 순간부터 가속하고 프레임률이 달라도 같은 높이에서 멈춘다', () => {
    const heights = [30, 60, 120].map(hz => {
      const { rig, camera } = scene();
      rig.setView(VIEW_FAR);
      const views = [];
      for (let i = 0; i < hz; i++) {
        rig.update(1 / hz);
        views.push(rig.view);
      }
      expect(views[1] - views[0]).toBeGreaterThan(views[0]);
      expect(Math.max(...views)).toBe(VIEW_FAR);
      expect(views.at(-1)).toBe(VIEW_FAR);
      camera.updateMatrixWorld();
      const hero = new Vector3(0, 1.2, 0).project(camera);
      expect(hero.y).toBeLessThan(-.15);
      expect(hero.y).toBeGreaterThan(-.45);
      return views[hz / 5 - 1];
    });
    expect(heights[0]).toBeCloseTo(heights[2], 8);
  });

  it.each([16 / 9, 9 / 19.5])('화면비 %f에서 전방과 측후방으로 날린 기술을 화면 안에 유지한다', aspect => {
    for (const yaw of [0, .24, Math.PI / 2, Math.PI]) for (const zoom of [VIEW_FREE, 1, VIEW_FAR]) {
      const { rig, camera } = scene(aspect);
      rig.setView(zoom, true);
      rig.snap();
      const q = camera.quaternion.clone();
      for (let i = 1; i <= 60; i++) {
        const x = Math.sin(yaw) * i * 3, y = Math.cos(yaw) * i * 3;
        rig.follow(x, y, yaw, 1 / 60, 1.2, 180);
        rig.update(1 / 60);
        camera.updateMatrixWorld();
        const at = new Vector3(x - rig.focusX, 1.2, rig.focusY - y).project(camera);
        expect(Math.max(Math.abs(at.x), Math.abs(at.y), Math.abs(at.z))).toBeLessThan(1);
        // 큰 각도에서는 발사 순간 컷 한 번만 허용한다.
        if (i > 1 || yaw === 0) expect(camera.quaternion.angleTo(q)).toBeLessThan(.12);
        q.copy(camera.quaternion);
      }
    }
  });

  it.each([16 / 9, 9 / 19.5])('광선이 렌즈로 덮쳐 오다 뚫지 않고 비켜, 더 일찍 후방 추적에 합류한다 (%f)', aspect => {
    for (const hz of [30, 60, 120]) {
      const { rig, camera } = scene(aspect), rear = scene(aspect);
      rig.drama = rear.rig.drama = 1;
      let crossed = 0, wasAhead = true, closest = Infinity, first = 0;
      for (let i = 0; i < (FLYBY_SECONDS + .1) * hz; i++) {
        const t = i / hz, y = 90 * t;
        rig.follow(0, y, 0, 1 / hz, 1.2, 90, true, 0, t);
        rear.rig.follow(0, y, 0, 1 / hz, 1.2, 90, true);
        rig.update(1 / hz);
        rear.rig.update(1 / hz);
        const beam = new Vector3(0, 3.65, rig.focusY - y), ahead = camera.position.z < beam.z, gap = camera.position.distanceTo(beam);
        if (!i) first = gap;
        if (ahead !== wasAhead) crossed++;
        wasAhead = ahead;
        closest = Math.min(closest, gap);
        if (t < RUSH_SECONDS) expect(ahead).toBe(true);
      }
      expect(crossed).toBe(1);
      expect(first).toBeGreaterThan(35);
      expect(closest).toBeGreaterThan(3.5);
      expect(closest).toBeLessThan(8);
      expect(camera.position).toEqual(rear.camera.position);
    }
  });

  it('둘·셋 합동기에는 바짝 붙고, 여느 기술의 거리는 그대로다', () => {
    const far = (tight: number): number => {
      const { rig, camera } = scene(16 / 9);
      rig.tight = tight;
      for (let i = 0; i < 180; i++) { rig.follow(0, i, 0, 1 / 60, 1.2, 60, true); rig.update(1 / 60); }
      return camera.position.distanceTo(new Vector3(0, 2.4, rig.focusY - 179));
    };
    expect(far(.6) / far(1)).toBeCloseTo(.6, 1);
  });

  it.each([16 / 9, 9 / 19.5])('광선 옆으로 돌아 렌즈를 통과하지 않고 후방 추적에 합류한다 (%f)', aspect => {
    for (const hz of [30, 60, 120]) {
      const { rig, camera } = scene(aspect), rear = scene(aspect);
      rig.drama = rear.rig.drama = 1;
      rig.rush = 0;      // 번쩍임을 끈 차분한 스치기
      const prev = camera.quaternion.clone();
      let crossed = 0, wasAhead = true;
      for (let i = 0; i < (FLYBY_SECONDS + .1) * hz; i++) {
        const t = i / hz, y = 90 * t;
        rig.follow(0, y, 0, 1 / hz, 1.2, 90, true, 0, t);
        rear.rig.follow(0, y, 0, 1 / hz, 1.2, 90, true);
        rig.update(1 / hz);
        rear.rig.update(1 / hz);
        const beam = new Vector3(0, 3.65, rig.focusY - y);
        const ahead = camera.position.z < beam.z;
        if (ahead !== wasAhead) crossed++;
        wasAhead = ahead;
        if (i) expect(camera.quaternion.angleTo(prev)).toBeLessThan(8 / hz);
        prev.copy(camera.quaternion);
        if (t < FLYBY_SECONDS) {
          expect(camera.position.distanceTo(beam)).toBeGreaterThan(9);
          if (t < .3) expect(ahead).toBe(true);
          camera.updateMatrixWorld();
          beam.project(camera);
          expect(Math.max(Math.abs(beam.x), Math.abs(beam.y))).toBeLessThan(.65);
        } else {
          expect(ahead).toBe(false);
          expect(camera.position).toEqual(rear.camera.position);
          expect(camera.quaternion.toArray()).toEqual(rear.camera.quaternion.toArray());
          expect(camera.fov).toBe(rear.camera.fov);
        }
      }
      expect(crossed).toBe(1);
    }
  });

  it.each([16 / 9, 9 / 19.5])('나선 추적은 광선을 놓치지 않고 위를 돌아 반대편으로 내려온다 (%f)', aspect => {
    const { rig, camera } = scene(aspect);
    rig.drama = 1;
    const turn = camera.quaternion.clone();
    const beam = new Vector3();
    for (let i = 1; i <= 240; i++) {
      const t = i / 60, y = 900 * t;
      rig.followArc = spiralArc(t);
      rig.follow(0, y, 0, 1 / 60, 6, 900, true);
      rig.update(1 / 60);
      if (t < .4) { turn.copy(camera.quaternion); continue; }
      camera.updateMatrixWorld();
      beam.set(0, 6, rig.focusY - y);
      expect(camera.position.z).toBeGreaterThan(beam.z);
      expect(camera.position.y).toBeGreaterThan(0);
      expect(camera.quaternion.angleTo(turn)).toBeLessThan(.07);
      turn.copy(camera.quaternion);
      beam.project(camera);
      expect(Math.max(Math.abs(beam.x), Math.abs(beam.y))).toBeLessThan(.4);
      if (i === 25) expect(camera.position.x).toBeLessThan(-10);
      if (i === 59) expect(camera.position.y).toBeGreaterThan(16);
      if (i === 90) expect(camera.position.x).toBeGreaterThan(10);
      if (t >= 2.05) {
        const back = camera.position.z - (rig.focusY - y);
        expect(camera.position.x / back).toBeCloseTo(.3);
        expect(back).toBeLessThan(aspect < 1 ? 25 : 20);
      }
    }
  });

  it('신수와 함께 달리던 구도의 기울기를 첫 추적 프레임에 이어받는다', () => {
    const { rig, camera } = scene();
    rig.setStatic(new Vector3(3, 2, 12), new Vector3(0, 6, -22), 0, 240, false, { roll: -.21, fov: 9 });
    rig.snap();
    const q = camera.quaternion.clone();
    rig.follow(0, 285, 0, 1 / 60, 1.2, 2000, true);
    rig.update(1 / 60);
    expect(camera.quaternion.angleTo(q)).toBeLessThan(.02);
    expect(camera.position.z - rig.lane!.z).toBeCloseTo(12, 0);
  });

  it('랜드마크는 한 번만 구도를 넓히고, 흔들림을 끄면 원래 구도를 지킨다', () => {
    for (const shake of [0, 1]) {
      const { rig, camera } = scene();
      rig.userShake = shake;
      rig.follow(0, 300, 0, .1, 1.2, 100);
      rig.snap();
      const base = camera.fov;
      rig.landmarkBreak();
      rig.update(.075);
      expect(camera.fov).toBeCloseTo(base + shake * 4);
      rig.landmarkBreak();
      rig.update(.075);
      expect(camera.fov).toBeCloseTo(base + shake * 8 / Math.E);
      rig.update(.6);
      expect(camera.fov).toBeCloseTo(base);
    }
  });

  it('마당 복귀 때 이전 휠 높이와 방위를 복원하고 남은 충격을 버린다', () => {
    const { rig, camera } = scene();
    rig.setYard(0, 10, .5);
    rig.setView(1.5, true);
    rig.snap();
    const pos = camera.position.clone(), q = camera.quaternion.clone();
    rig.lowered = true;
    rig.setGroup(1, 1.8);
    rig.follow(1000, 2400, 2, .1);
    rig.update(.3);
    rig.shake(1);
    rig.lowered = false;
    rig.setYard(0, 10, 2);
    rig.returnHome(true);
    rig.update(.016);
    expect(rig.free).toBe(true);
    expect(camera.position.distanceTo(pos)).toBeLessThan(.001);
    expect(camera.quaternion.angleTo(q)).toBeLessThan(.001);
    expect(rig.lane).toBeNull();
  });
});

it('빛기둥은 실제 카메라에 가까워지면 사라지고 멀어지면 다시 보인다', () => {
  const camera = new PerspectiveCamera(), origin = new Group();
  const stage = { camera, origin, place: (g: Group, x: number, y: number) => g.position.set(x, 0, -y) } as unknown as Stage;
  const mark = GAME_DATA.landmarks.find(m => m.kind === 'chest' && !m.hidden)!;
  const markers = new LandmarkMarkers(stage, { ...GAME_DATA, landmarks: [mark] });
  const site = origin.children[0], beam = site.children[0];
  origin.position.set(123, 0, 400);
  camera.position.copy(site.position).add(origin.position);
  markers.update(0);
  expect(beam.visible).toBe(false);
  expect(site.visible).toBe(true);
  camera.position.z += 300;
  markers.update(.1);
  expect(beam.visible).toBe(true);
  markers.setDone([mark.id]);
  markers.update(.2);
  expect(site.visible).toBe(false);
});
