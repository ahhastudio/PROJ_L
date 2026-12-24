import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { OcclusionTrack, approachAlpha, cameraInside, occludes, type Occluder, type Point3 } from '../../src/yard-occlusion';
import { yardFrame, type YardFrameInput } from '../../src/yard-frame';

const DEG = Math.PI / 180;
const cam = GAME_DATA.balance.camera;
const T = cam.frame;
const tanOf = (fovDeg: number) => Math.tan((fovDeg * DEG) / 2);
const FULL_FOV = cam.fovZoomed * (1 - GAME_DATA.balance.spectacle.charge.pushIn);
const polar = (r: number, deg: number) => ({ x: r * Math.sin(deg * DEG), y: r * Math.cos(deg * DEG) });

/** 마당 숄더뷰 카메라의 sim 자리(yardFrame과 같은 계산). */
function cameraAt(hx: number, hy: number, bearing: number, zoom: number): Point3 {
  const fov = cam.fovYard + (FULL_FOV - cam.fovYard) * zoom;
  const inp: YardFrameInput = {
    heroX: 0, heroZ: 0, bearing, pitch: 0, tan: tanOf(fov), tanYard: tanOf(cam.fovYard), aspect: 16 / 9,
    aimHeight: 1.2, lookDist: 40 * Math.pow(250, zoom), zoom, worldX: hx, worldY: hy,
  };
  const eye = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
  yardFrame(inp, T, eye, look);
  return { x: hx + eye.x, y: hy - eye.z, h: eye.y };
}

describe('yard occlusion (props, fence and house between camera and party fade)', () => {
  // yard.ts: 둥근 나무(r 11.6, 방위 50°, 배율 1.25) — 수관 반지름 약 1.2m, 키 약 4.5m
  const tree: Occluder = { ...polar(11.6, 50), radius: 1.2, height: 4.5 };

  it("reviewer's case: hero at the fence (bearing 50°, r 13) aiming outward — the tree behind him fades through the whole charge", () => {
    const hero = polar(13, 50);
    const chest: Point3 = { ...hero, h: T.chestHeight };
    const track = new OcclusionTrack(tree, 0.5);
    for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
      const c = cameraAt(hero.x, hero.y, 50 * DEG, zoom);
      expect(Math.hypot(c.x, c.y)).toBeLessThan(T.bound.radius);     // 카메라는 마당 안
      track.update(c, [chest]);
      expect(track.hidden).toBe(true);
    }
  });

  it('the same tree is left alone when it is not between camera and party', () => {
    const hero = polar(13, 50);
    const track = new OcclusionTrack(tree, 0.5);
    for (const zoom of [0, 1]) {
      // 마당 가운데 쪽(안쪽)을 겨누면 카메라는 울타리 밖, 나무는 옆에 있다
      const c = cameraAt(hero.x, hero.y, 230 * DEG, zoom);
      track.update(c, [{ ...hero, h: T.chestHeight }]);
      expect(track.hidden).toBe(false);
    }
  });

  it('aiming inward from the fence: the camera stands outside, the fence sector behind the hero fades', () => {
    const R = GAME_DATA.balance.yardRadius;
    for (const deg of [50, 130, 220, 300]) {
      const hero = polar(13.3, deg);
      const sector: Occluder = { ...polar(R, deg), radius: (Math.PI * R) / 24 + 0.3, height: 1.45 };
      const track = new OcclusionTrack(sector, 0.5);
      for (const zoom of [0, 1]) {
        const c = cameraAt(hero.x, hero.y, deg * DEG + Math.PI, zoom);
        expect(Math.hypot(c.x, c.y)).toBeGreaterThan(R);
        track.update(c, [{ ...hero, h: T.chestHeight }]);
        expect(track.hidden).toBe(true);
      }
    }
  });

  it('a camera right next to the end post of a long prop hides it, though the post is outside the cylinder', () => {
    const hammock: Occluder = { x: 0, y: 0, radius: 1.3, height: 2, reach: 2.4 }, cam = { x: 1.7, y: 0, h: 1 };
    const track = new OcclusionTrack(hammock, .5);
    track.update(cam, [{ x: 8, y: 0, h: 1 }]);
    expect(track.inside).toBe(true);
    track.update({ x: 3.2, y: 0, h: 1 }, [{ x: 8, y: 0, h: 1 }]);
    expect(track.inside).toBe(false);
  });
  it('a low prop under the sight line does not fade; a camera inside a body always counts', () => {
    const bench: Occluder = { x: 0, y: 0, radius: 0.8, height: 0.9 };
    expect(occludes(bench, { x: -4, y: 0, h: 2.6 }, { x: 4, y: 0, h: 1.1 })).toBe(false);
    expect(occludes({ ...bench, height: 3 }, { x: -4, y: 0, h: 2.6 }, { x: 4, y: 0, h: 1.1 })).toBe(true);
    expect(cameraInside({ x: 0, y: 0, radius: 2, height: 6 }, { x: 0.5, y: 0.5, h: 2 })).toBe(true);
    expect(occludes({ x: 0, y: 0, radius: 2, height: 6 }, { x: 0.5, y: 0.5, h: 2 }, { x: 9, y: 0, h: 1 })).toBe(true);
    // 과녁 너머는 보지 않는다
    expect(occludes({ x: 8, y: 0, radius: 1, height: 6 }, { x: -4, y: 0, h: 2 }, { x: 4, y: 0, h: 1 })).toBe(false);
  });

  it('hysteresis: grazing the edge does not flicker (enter at the radius, leave only past radius + margin)', () => {
    const o: Occluder = { x: 0, y: 0, radius: 1, height: 5 };
    const track = new OcclusionTrack(o, 0.5);
    const camP: Point3 = { x: -6, y: 0, h: 2 };
    const seen: boolean[] = [];
    // 과녁을 옆으로 움직여 시선이 원기둥 가장자리(1m)를 오가게 한다(±0.2m 흔들림)
    const ys = [2.4, 2.2, 2.05, 1.9, 2.1, 1.95, 2.2, 2.6, 2.9, 3.4, 3.1];
    for (const y of ys) { track.update(camP, [{ x: 6, y, h: 1 }]); seen.push(track.hidden); }
    let flips = 0;
    for (let i = 1; i < seen.length; i++) if (seen[i] !== seen[i - 1]) flips++;
    expect(seen[0]).toBe(false);
    expect(seen.includes(true)).toBe(true);
    expect(flips).toBeLessThanOrEqual(2);              // 들어가 한 번, 나와 한 번
    expect(seen[seen.length - 1]).toBe(false);
  });

  it('several party targets: any blocked member fades the prop', () => {
    const o: Occluder = { x: 0, y: 3, radius: 1, height: 5 };
    const camP: Point3 = { x: 0, y: -5, h: 2 };
    const track = new OcclusionTrack(o, 0.5);
    track.update(camP, [{ x: -3, y: 6, h: 1.1 }]);
    expect(track.hidden).toBe(false);
    track.update(camP, [{ x: -3, y: 6, h: 1.1 }, { x: 0, y: 8, h: 1.1 }]);
    expect(track.hidden).toBe(true);
  });

  it('alpha eases toward the target and snaps when close, NaN dt is ignored', () => {
    let a = 1;
    for (let i = 0; i < 60; i++) a = approachAlpha(a, 0, 10, 1 / 60);
    expect(a).toBe(0);
    expect(approachAlpha(0.5, 1, 10, Number.NaN)).toBe(0.5);
  });
});
