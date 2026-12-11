// 렌더러·장면·카메라를 묶은 무대, 그리고 sim 세계 좌표 → 화면 좌표 대응(한곳에서만 정한다).
//
// 세계 좌표: 집이 원점, wx = 동쪽(m), wy = 북쪽(m). 화면: 동 → +x, 북 → -z, 높이 → +y. 1m = 1.
// 떠다니는 원점: sim 좌표에 놓이는 모든 것은 stage.origin 아래 simToWorld(wx, wy) 자리에 붙인다.
// setFocus(fx, fy)가 origin을 옮겨 초점(용사·기술)이 화면 원점에 오게 하므로 카메라는 늘 원점 가까이에 있다.
//
// 깊이: 10km 밖 마왕성과 발밑 풀을 한 화면에 그리므로 로그 깊이 버퍼를 쓴다(near 0.1, far 40km).
// 로그 깊이는 gl_FragDepth를 쓰므로 polygonOffset이 듣지 않는다. 겹치는 평면은 높이를 몇 cm 띄워 가른다.
import * as THREE from 'three';
import { INK, InkPass } from './ink';

export const CAMERA_NEAR = 0.1;
export const CAMERA_FAR = 40000;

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

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** 떠다니는 원점: sim 좌표에 놓이는 모든 것은 여기에 place()로 붙인다. */
  readonly origin = new THREE.Group();
  /** 지금 초점의 sim 좌표(화면 원점에 오는 자리). */
  focusX = 0;
  focusY = 0;
  private readonly canvas: HTMLCanvasElement;
  /** 잉크를 입히지 않는 화면 덧그림(ScreenFx) */
  overlay: THREE.Object3D | null = null;
  private ink: InkPass | null = null;
  private w = 0;
  private h = 0;
  private dpr = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (INK) this.ink = new InkPass(this.renderer);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, CAMERA_NEAR, CAMERA_FAR);
    this.scene.add(this.camera, this.origin);     // 카메라 자식(화면 번쩍임)도 그려지게
    this.resize();
  }

  /** 같은 장면 위의 한 겹: 따로 숨길 수 있는 origin을 갖는다. ownCamera면 카메라와 초점도 따로. */
  layer(ownCamera = false): Stage {
    const s = Object.create(this) as { origin: THREE.Group; camera: THREE.PerspectiveCamera };
    s.origin = new THREE.Group();
    this.origin.add(s.origin);
    if (ownCamera) {
      s.camera = new THREE.PerspectiveCamera(55, 16 / 9, CAMERA_NEAR, CAMERA_FAR);
      this.scene.add(s.camera);
    }
    return s as unknown as Stage;
  }

  /** 화면의 네모(px, 왼쪽 위 기준) 안에 다른 카메라로 장면을 한 번 더 그린다(그림자는 다시 만들지 않는다). */
  renderInset(camera: THREE.PerspectiveCamera, r: { x: number; y: number; w: number; h: number }): void {
    const gl = this.renderer, y = this.h - r.y - r.h;
    camera.aspect = r.w / r.h;
    camera.updateProjectionMatrix();
    gl.setViewport(r.x, y, r.w, r.h);
    gl.setScissor(r.x, y, r.w, r.h);
    gl.setScissorTest(true);
    gl.shadowMap.autoUpdate = false;
    this.camera.visible = false;       // 본 화면 카메라에 붙은 화면 효과는 빼고
    gl.render(this.scene, camera);
    this.camera.visible = true;
    gl.shadowMap.autoUpdate = true;
    gl.setScissorTest(false);
    gl.setViewport(0, 0, this.w, this.h);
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
  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.resize();
    if (this.ink) this.ink.render(this.scene, this.camera, this.overlay);
    else this.renderer.render(this.scene, this.camera);
  }
}
