// 렌더러·장면·카메라를 묶은 무대, 그리고 sim 세계 좌표 → 화면 좌표 대응(한곳에서만 정한다).
//
// 세계 좌표: 집이 원점, wx = 동쪽(m), wy = 북쪽(m). 화면: 동 → +x, 북 → -z, 높이 → +y. 1m = 1.
// 떠다니는 원점: sim 좌표에 놓이는 모든 것은 stage.origin 아래 simToWorld(wx, wy) 자리에 붙인다.
// setFocus(fx, fy)가 origin을 옮겨 초점(용사·기술)이 화면 원점에 오게 하므로 카메라는 늘 원점 가까이에 있다.
//
// 깊이: 10km 밖 마왕성과 발밑 풀을 한 화면에 그리므로 로그 깊이 버퍼를 쓴다(near 0.1, far 40km).
// 로그 깊이는 gl_FragDepth를 쓰므로 polygonOffset이 듣지 않는다. 겹치는 평면은 높이를 몇 cm 띄워 가른다.
import * as THREE from 'three';
import type { PreloadPrograms } from './preload-programs';
import { reveal } from './reveal';
import { CombatLight } from './combat-light';
import { INK, InkPass } from './ink';
import { ScreenCut } from './screen-cut';
import { DETAILED } from './art-direction';
import { ContactShadows } from './contact-shadows';
import { StageMood } from './stage-mood';

export const CAMERA_NEAR = 0.1;
export const CAMERA_FAR = 40000;

/** 화면 해상도 배율의 상한, 느릴 때 낮추는 최저, 한 번에 줄이는 몫. */
const MAX_DPR = 2, MIN_DPR = 1, DPR_STEP = 0.85;
/** 프레임 평균이 이보다 느린 채(초) 이만큼 이어지면(초) 해상도를 낮춘다. */
const SLOW_FRAME = 1 / 48, SLOW_SECONDS = 1;

/** sim 세계 좌표(wx 동, wy 북, height 위)를 origin 기준 화면 좌표로. 위치 차이(벡터)에도 그대로 쓴다. */
export function simToWorld(wx: number, wy: number, out: THREE.Vector3, height = 0): THREE.Vector3 {
  return out.set(wx, height, -wy);
}

/** 방위(0 = 북, 시계 방향) 쪽을 보게 하는 y축 회전. 모델의 앞은 -z(북)라고 본다. */
export function yawOf(bearing: number): number {
  return -bearing;
}

/** 화면 방향 벡터의 방위(라디안, [0, 2π)). */
export function bearingOfDir(x: number, z: number): number {
  const b = Math.atan2(x, -z);
  return b < 0 ? b + Math.PI * 2 : b;
}

const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const SHOT = params.has('shot');
const LIVE_CUT = params.has('scene') && !SHOT;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** 떠다니는 원점: sim 좌표에 놓이는 모든 것은 여기에 place()로 붙인다. */
  readonly origin = new THREE.Group();
  readonly contacts = DETAILED ? new ContactShadows() : null;
  readonly breeze = { value: 0 };
  /** 지금 초점의 sim 좌표(화면 원점에 오는 자리). */
  focusX = 0;
  focusY = 0;
  private readonly canvas: HTMLCanvasElement;
  /** 잉크를 입히지 않는 화면 덧그림(ScreenFx) */
  overlay: THREE.Object3D | null = null;
  overlayCoversScene = false;
  /** 화면을 다 덮은 덧그림 위에 제 카메라로 겹쳐 그리는 입체(2인 컷인 속의 빛줄기) */
  inset: { scene: THREE.Scene; camera: THREE.Camera } | null = null;
  /** 어느 장면이든 다 그린 뒤 맨 위에 덮는 것(엔딩의 속도선과 만화 칸) */
  cover: { draw(gl: THREE.WebGLRenderer): void } | null = null;
  /** 넷이 함께 쏘는 컷인: 맨 위에 덮는다. covers면 뒤를 그리지 않는다 */
  strike: { covers: boolean; draw(gl: THREE.WebGLRenderer): void } | null = null;
  readonly combatLight = new CombatLight();
  readonly mood = new StageMood();
  /** 발사 장면을 찢고 비행을 드러내는 덮개 */
  readonly tear = new ScreenCut();
  private ink: InkPass | null = null;
  private w = 0;
  private h = 0;
  private dpr = 0;
  private maxDpr = MAX_DPR;
  private lastRender = 0;
  private avgFrame = 1 / 60;
  private slowFor = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas, stencil: true, antialias: !INK,       // 잉크 화면은 제 그림판에서 계단을 편다
      powerPreference: 'high-performance', logarithmicDepthBuffer: true,
    });
    // 배포본에서는 셰이더 오류를 묻지 않는다(묻는 동안 화면이 멈춘다)
    this.renderer.debug.checkShaderErrors = !(import.meta as { env?: { PROD?: boolean } }).env?.PROD;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (INK) this.ink = new InkPass(this.renderer, this.combatLight, this.mood);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, CAMERA_NEAR, CAMERA_FAR);
    this.scene.add(this.camera, this.origin);     // 카메라 자식(화면 번쩍임)도 그려지게
    this.resize();
  }

  /** 같은 장면 안에서 별도 그룹으로 관리하는 겹. */
  layer(): Stage {
    const origin = new THREE.Group();
    this.origin.add(origin);
    return Object.assign(Object.create(this), { origin });
  }

  /** obj를 sim 좌표 (wx, wy)의 높이 height에 놓는다. bearing을 주면 그 방위를 보게 돌린다. */
  place(obj: THREE.Object3D, wx: number, wy: number, height = 0, bearing?: number): void {
    simToWorld(wx, wy, obj.position, height);
    if (bearing !== undefined) obj.rotation.y = yawOf(bearing);
  }

  /** 초점 (fx, fy)가 화면 원점에 오도록 origin을 옮긴다. */
  setFocus(fx: number, fy: number): void {
    this.focusX = fx;
    this.focusY = fy;
    simToWorld(-fx, -fy, this.origin.position);
  }

  /** 화면 좌표(장면 기준, 예: 카메라 위치)를 sim 세계 좌표로. out = [wx, wy]. */
  renderToSim(v: THREE.Vector3, out: [number, number]): [number, number] {
    out[0] = v.x + this.focusX;
    out[1] = -v.z + this.focusY;
    return out;
  }

  /** 그림의 크기와 비율을 화면 자리에 맞춘다. 휴대폰을 돌릴 때는 알림이 크기보다 먼저 오므로 그릴 때마다 잰다. */
  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    // 큰 화면에서도 실시간 컷씬의 첫 프레임부터 약 117만 화소 안에서 시작한다.
    const budget = LIVE_CUT ? Math.sqrt(1440 * 810 / (w * h)) : MAX_DPR;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr, budget);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** 화면이 느린 채 이어지면 해상도를 한 단계씩 낮춘다(스크린샷 도구에서는 늘 그대로). */
  private adapt(): void {
    const now = performance.now(), elapsed = (now - this.lastRender) / 1000;
    this.lastRender = now;
    // 다른 창에 다녀왔거나 한 번 튄 프레임은 세지 않는다
    if (SHOT || elapsed >= (LIVE_CUT ? 1 : .25)) return;
    const dt = LIVE_CUT ? Math.min(.1, elapsed) : elapsed;
    this.avgFrame += (dt - this.avgFrame) * 0.05;
    this.slowFor = this.avgFrame > SLOW_FRAME ? this.slowFor + dt : 0;
    const floor = LIVE_CUT ? Math.min(1, Math.sqrt(960 * 540 / (this.w * this.h))) : MIN_DPR;
    if (this.slowFor < (LIVE_CUT ? .5 : SLOW_SECONDS) || this.dpr <= floor) return;
    this.maxDpr = Math.max(floor, this.dpr * DPR_STEP);
    this.slowFor = 0;
    this.avgFrame = 1 / 60;
  }

  /** 곧 나올 다른 장면의 셰이더를 뒤에서 미리 만든다(그리지 않는다). 본 화면과 같은 그림판에 맞춰야 그대로 쓰인다. */
  prepare(scene: THREE.Scene, camera = this.camera, cache?: PreloadPrograms): void {
    const { renderer } = this, before = renderer.getRenderTarget();
    try {
      if (this.ink) renderer.setRenderTarget(this.ink.target);
      renderer.compile(scene, camera);
      cache?.keep(renderer, scene, camera);
    } finally { renderer.setRenderTarget(before); }
  }

  /** 장면 말고 화면 전체에 입히는 것들의 셰이더를 미리 만든다. */
  preparePasses(): void { this.ink?.prepare(); }

  /** 화면에 내지 않고 한 번 그려 그림과 형상까지 올린다. 첫 화면을 그리기 전에는 그림판이 몇 화소뿐이라 거저다. */
  sketch(scene: THREE.Scene): void {
    const { renderer } = this, before = renderer.getRenderTarget();
    if (scene !== this.scene) this.camera.updateMatrixWorld();
    try {
      if (this.ink) renderer.setRenderTarget(this.ink.target);
      renderer.render(scene, this.camera);
    } finally { renderer.setRenderTarget(before); }
  }

  /** 숨은 것·시야 밖까지 한 번 그려 셰이더와 형상을 미리 올린다(나중에 처음 나올 때 멈칫하지 않게). extra: 그 사이 함께 그릴 것. */
  warmUp(extra: () => void): void {
    const target = this.renderer.getRenderTarget(), auto = this.renderer.autoClear;
    const overlay = this.overlay, shown = overlay?.visible, back = reveal(this.scene);
    try {
      this.render();
      extra();
      this.tear.warmUp(this.renderer);
    } finally {
      back();
      if (overlay) overlay.visible = !!shown;
      this.renderer.autoClear = auto;
      this.renderer.setRenderTarget(target);
    }
  }

  render(scene = this.scene): void {
    this.adapt();
    this.resize();
    // 카메라는 들판의 자식이다. 왕좌·침실 등 별도 장면에서는 Three가 이 행렬을 갱신하지 않는다.
    if (scene !== this.scene) this.camera.updateMatrixWorld();
    if (scene === this.scene && this.strike?.covers) { this.strike.draw(this.renderer); return; }
    // 불투명한 합동기 컷 뒤에 가려진 들판은 그리지 않는다.
    if (scene === this.scene && this.overlay?.visible && this.overlayCoversScene) {
      this.renderer.render(this.overlay, this.camera);
      if (this.inset) {
        const auto = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.clearDepth();
        this.renderer.render(this.inset.scene, this.inset.camera);
        this.renderer.autoClear = auto;
      }
      this.tear.draw(this.renderer);
      this.strike?.draw(this.renderer);
      return;
    }
    if (scene === this.scene) this.contacts?.update(this.origin, this.camera.position.y);
    if (this.ink) this.ink.render(scene, this.camera, scene === this.scene ? this.overlay : null);
    else this.renderer.render(scene, this.camera);
    if (scene === this.scene) this.tear.draw(this.renderer);
    if (scene === this.scene) this.strike?.draw(this.renderer);
    this.cover?.draw(this.renderer);
  }
}
