// 발사 컷인의 얼굴 그림: 두 번째 카메라가 실제 3D 배우의 얼굴(FACE_SOCKET, 없으면 몸 위쪽)을 앞에서 비춰
// 렌더 타깃 한 장(세로로 4칸)에 칸마다 한 명씩 그린다. 그 카메라는 CUTIN_LAYER만 보므로 배우(와 빛)만 그려지고
// 바탕은 투명하다. 그 그림을 ScreenFx가 비스듬한 만화 칸 안에 붙인다. 도형 배우든 나중의 모델이든 그대로 된다.
// 컷인이 도는 동안만 그린다.
import * as THREE from 'three';
import { FACE_SIZE_DEFAULT, FACE_SOCKET } from './assets';
import { WEAPON_CORE } from './hero-weapons';
import type { Stage } from './scene';

/** 컷인 카메라만 보는 층(배우와 빛에 더 켠다). */
export const CUTIN_LAYER = 5;
/** 칸 하나는 가로:세로 4:1. 가로 폭은 화면(그리기 버퍼) 폭을 따르되 이 범위로 자른다. */
const MIN_W = 512;
const MAX_W = 2048;
const TILES = 4;

/** 조각 n개일 때 화면 높이에 대한 칸 하나의 높이(screen-fx.ts 셰이더와 같은 식). */
export function cutBandHeight(n: number): number {
  const total = n < 1.5 ? 0.42 : Math.min(0.66, 0.16 * n + 0.1);
  return total / Math.max(1, n);
}

/**
 * 칸 하나가 세로로 담는 폭(m): 칸이 얇을수록 더 가까이(눈매만). 머리 크기 head(m)에 비례해 어느 모델이든
 * 머리가 칸에서 차지하는 몫이 도형 머리(FACE_SIZE_DEFAULT)와 같다.
 */
export function faceSpan(bandH: number, head: number): number {
  const h = Number.isFinite(head) && head > 0 ? head : FACE_SIZE_DEFAULT;
  return Math.max(0.26, 0.72 * bandH / 0.42) * (h / FACE_SIZE_DEFAULT);
}

export class CutInRenderer {
  readonly target: THREE.WebGLRenderTarget;
  private readonly cam = new THREE.PerspectiveCamera(30, 4, 0.05, 60);
  private sun: THREE.DirectionalLight | null = null;
  private readonly faces = new WeakMap<THREE.Object3D, THREE.Object3D | null>();
  private readonly face = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly savedSun = new THREE.Vector3();
  private readonly clear = new THREE.Color();
  private readonly box = new THREE.Box3();
  private readonly size = new THREE.Vector2();
  private w = 1024;

  constructor(private readonly stage: Stage) {
    this.target = new THREE.WebGLRenderTarget(this.w, (this.w / 4) * TILES, { depthBuffer: true });
    this.cam.layers.set(CUTIN_LAYER);
    // 빛도 카메라 층을 따르므로 장면의 빛에 컷인 층을 켠다
    stage.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) {
        o.layers.enable(CUTIN_LAYER);
        if ((o as THREE.DirectionalLight).isDirectionalLight && !this.sun) this.sun = o as THREE.DirectionalLight;
      }
    });
  }

  /** objects[i]를 칸 i에 그린다. t: 컷인 진행 0..1(천천히 다가간다). party: 칸에 끼어들지 않게 숨길 파티 모두. */
  render(objects: readonly THREE.Object3D[], t: number, party: readonly THREE.Object3D[] = objects): void {
    const r = this.stage.renderer;
    const scene = this.stage.scene;
    const n = Math.min(TILES, objects.length);
    if (n === 0) return;
    // 그림 폭을 화면 폭 × 픽셀 비율에 맞춘다(넓은·고해상도 화면에서도 얼굴이 흐려지지 않게, 상한 있음)
    r.getDrawingBufferSize(this.size);
    const want = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(this.size.x / 256) * 256));
    if (want !== this.w) { this.w = want; this.target.setSize(want, (want / 4) * TILES); }
    const W = this.w, TILE_H = W / 4;
    const prevTarget = r.getRenderTarget();
    const prevAuto = r.autoClear;
    r.getClearColor(this.clear);
    const prevAlpha = r.getClearAlpha();
    const bg = scene.background;
    scene.background = null;
    if (this.sun) this.savedSun.copy(this.sun.position);
    r.autoClear = false;
    r.shadowMap.autoUpdate = false;      // 컷인은 해를 잠깐 옮겨 쓰므로 그림자를 다시 만들지 않는다
    r.setClearColor(0x000000, 0);
    this.target.scissorTest = false;
    this.target.viewport.set(0, 0, W, TILE_H * TILES);
    r.setRenderTarget(this.target);
    r.clear(true, true, false);
    const shown = party.map((o) => o.visible);
    const bandH = cutBandHeight(n);
    const screen = this.stage.camera.aspect;
    for (let i = 0; i < n; i++) {
      this.aim(objects[i], i, t, screen / bandH, bandH);
      this.target.viewport.set(0, i * TILE_H, W, TILE_H);
      this.target.scissor.set(0, i * TILE_H, W, TILE_H);
      this.target.scissorTest = true;
      r.setRenderTarget(this.target);
      // 칸마다 한 명: 곁에 선 동료가 끼어들지 않게
      for (const o of party) o.visible = o === objects[i];
      // 큰 무기가 얼굴을 가리지 않게 얼굴만 그린다
      const weapon = objects[i].getObjectByName(WEAPON_CORE), held = weapon?.visible ?? false;
      if (weapon) weapon.visible = false;
      r.render(scene, this.cam);
      if (weapon) weapon.visible = held;
    }
    party.forEach((o, i) => { o.visible = shown[i]; });
    this.target.scissorTest = false;
    if (this.sun) this.sun.position.copy(this.savedSun);
    scene.background = bg;
    r.setClearColor(this.clear, prevAlpha);
    r.autoClear = prevAuto;
    r.shadowMap.autoUpdate = true;
    r.setRenderTarget(prevTarget);
  }

  /** 칸 하나의 카메라: 얼굴 앞 조금 옆에서 비스듬히(칸마다 반대로 기울여) 본다. 해는 카메라 쪽 위에서 얼굴을 비춘다. */
  private aim(obj: THREE.Object3D, i: number, t: number, aspect: number, bandH: number): void {
    obj.updateWorldMatrix(true, true);
    let face = this.faces.get(obj);
    if (face === undefined) { face = obj.getObjectByName(FACE_SOCKET) ?? null; this.faces.set(obj, face); }
    if (face) face.getWorldPosition(this.face);
    else {
      // 소켓이 없는 모델: 몸 상자 꼭대기에서 조금 아래
      this.box.setFromObject(obj);
      this.face.set((this.box.min.x + this.box.max.x) / 2, this.box.max.y - (this.box.max.y - this.box.min.y) * 0.12, (this.box.min.z + this.box.max.z) / 2);
    }
    (face ?? obj).getWorldDirection(this.fwd);    // 얼굴(없으면 배우)의 앞(+z): 차지 자세로 몸을 틀어도 얼굴을 본다
    this.fwd.y = 0;
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, 1);
    this.fwd.normalize();
    this.right.crossVectors(this.fwd, this.up).normalize();
    const side = i % 2 === 0 ? 1 : -1;
    // 칸이 얇을수록 더 가까이(눈매만): 세로로 보이는 폭(m). 머리 크기(얼굴 소켓의 faceSize, 매니페스트 size)에 맞춰
    // 줄이고 늘려 어느 모델이든 얼굴이 도형 머리처럼 칸을 채운다
    const span = faceSpan(bandH, (face?.userData.faceSize as number | undefined) ?? FACE_SIZE_DEFAULT);
    const dist = 1.05 * (1 - 0.14 * t);
    const cam = this.cam;
    cam.position.copy(this.face).addScaledVector(this.fwd, dist).addScaledVector(this.right, side * dist * 0.32);
    cam.position.y += 0.06;
    cam.aspect = aspect;
    cam.fov = (2 * Math.atan(span / 2 / dist) * 180) / Math.PI;
    cam.updateProjectionMatrix();
    cam.up.set(0, 1, 0);
    cam.lookAt(this.face);
    cam.rotateZ(side * 0.12);
    if (this.sun) {
      this.sun.position.copy(this.sun.target.position)
        .addScaledVector(this.fwd, 60).addScaledVector(this.right, side * 30);
      this.sun.position.y += 50;
    }
  }
}
