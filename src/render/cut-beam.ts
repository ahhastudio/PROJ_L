// 2인 얼굴 컷인 속에서 앞 영웅이 쏘는 에네르기파. 화면을 바꾸지 않고 컷인 그림 위에 바로 겹쳐 그린다.
// 앞 영웅의 칸을 찍은 카메라를 화면 전체로 넓혀 쓰므로, 빛줄기가 그림 속 손바닥에서 그대로 뻗어 나온다.
import * as THREE from 'three';
import { COVER_SECONDS } from '../union-cinema';
import { CUT_FAR, type CutInRenderer } from './cut-in';
import { KiBeam } from './ki-beam';
import type { ScreenFxState } from './screen-fx';
import type { FxColors } from './toon-fx';

export class CutBeam {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, .02, CUT_FAR);
  /** 화면 속 손바닥의 자리(uv) */
  readonly heart = new THREE.Vector2(.5, .5);
  private readonly ki = new KiBeam(this.scene);
  private readonly look = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();

  /** colors: 조합의 빛, own: 앞 영웅과 동료의 대표색. */
  begin(colors: FxColors, own: readonly [number, number]): void { this.ki.hide(); this.ki.begin(0, 0, colors, own); }

  /**
   * 칸 하나를 찍은 카메라 tile을 화면 전체로 넓힌다.
   * box: 그 칸의 가운데(xy)와 크기(z)(화면 짧은 변 = 1), turn: 칸의 기울기, punch: 컷인의 당김 배율(x)과 떨림 uv(yz), w·h: 화면 크기.
   */
  private frame(tile: THREE.PerspectiveCamera, box: THREE.Vector3, turn: number, punch: THREE.Vector3, w: number, h: number): void {
    const cam = this.camera, short = Math.min(w, h), sx = short / w * punch.x, sy = short / h * punch.x;
    cam.position.copy(tile.position); cam.quaternion.copy(tile.quaternion);
    cam.updateMatrixWorld();
    // 칸 안의 자리(-1..1) → 화면의 자리(-1..1): 칸 크기만큼 줄이고 기울여 칸 가운데로 옮긴다
    const c = Math.cos(turn) * box.z, s = Math.sin(turn) * box.z;
    const place = new THREE.Matrix4().set(
      c * sx, -s * sx, 0, 2 * (box.x * sx - punch.y * punch.x),
      s * sy, c * sy, 0, 2 * (box.y * sy - punch.z * punch.x),
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    cam.projectionMatrix.makePerspective(...lens(tile, cam.near, cam.far)).premultiply(place);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  /** 방금 그린 2인 컷인(cut, 화면 상태 s) 위에 빛줄기를 맞춘다. since: 내지른 뒤 흐른 초(음수면 아직), t: 떨림의 시계, w·h: 화면 크기. */
  shoot(cut: CutInRenderer, s: ScreenFxState, turn: number, since: number, t: number, w: number, h: number): void {
    this.frame(cut.shooter, s.front, turn, s.cutPunch, w, h);
    this.play(cut.palm, since, t);
  }

  /** palm: 컷인 자세의 손바닥(세계 자리), since: 내지른 뒤 흐른 초, t: 떨림의 시계. */
  private play(palm: THREE.Vector3, since: number, t: number): void {
    this.spot.copy(palm).project(this.camera);
    this.heart.set(.5 + .5 * this.spot.x, .5 + .5 * this.spot.y);
    if (since < 0) { this.ki.hide(); return; }
    const cam = this.camera, k = Math.min(1, since / COVER_SECONDS);
    this.look.set(0, 0, -1).applyQuaternion(cam.quaternion);
    // 손바닥 바로 앞에서 터진다
    this.spot.copy(palm).addScaledVector(this.look, -.1);
    this.ki.hold(0, this.spot, .13 + .1 * k, t);
    this.ki.flare(this.spot, .5 + .25 * k, .12 + .3 * since);
    this.ki.fire(this.spot, since, COVER_SECONDS, cam.position, this.look.add(cam.position));
  }
}

/** 칸을 찍은 카메라의 화각 그대로, 가까운 면만 당긴 시야의 테두리. */
function lens(tile: THREE.PerspectiveCamera, near: number, far: number): [number, number, number, number, number, number] {
  const top = near * Math.tan(tile.fov * Math.PI / 360), side = top * tile.aspect;
  return [-side, side, top, -top, near, far];
}
