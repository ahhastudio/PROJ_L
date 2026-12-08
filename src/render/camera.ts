// 카메라 움직임: 마당 숄더뷰(차지 줌), 기술 추적, 습격 시점, 흔들림.
// 세계는 떠다니는 원점(focusX, focusY)을 기준으로 그려지므로 카메라는 늘 화면 원점 가까이에 있다.
// 눈과 시선은 초점에서의 상대 위치(화면 좌표)로 다룬다. 방위·줌은 각도·값으로 부드럽게 따라가고,
// 모드가 바뀔 때만 이전 자리에서 새 자리로 잠깐 섞는다.
import * as THREE from 'three';
import { simToWorld, type Stage } from './scene';

type Mode = 'yard' | 'follow' | 'raid' | 'static';

export interface CameraTuning { fovYard: number; fovZoomed: number; }

// 마당 숄더뷰: zoom 0은 용사 오른쪽 어깨 뒤 위, zoom 1은 거의 조준선 위(용사 머리 높이)
const YARD_RIGHT: [number, number] = [1.0, 0.3];
const YARD_UP: [number, number] = [2.7, 1.75];
const YARD_BACK: [number, number] = [4.6, 0.25];
const YARD_LOOK_NEAR = 40;          // zoom 0에서 조준선 위 이 거리를 본다
const YARD_LOOK_FAR = 10000;        // zoom 1에서는 마왕성 거리
const YARD_PITCH: [number, number] = [Math.atan2(1.1 - 2.7, 44.6), Math.atan2(88, 10000)];
const FOLLOW_BACK = 10;
const FOLLOW_UP = 4;
const FOLLOW_LOOK_AHEAD = 18;
const FOLLOW_LOOK_Y = 1;
const FOLLOW_RATE = 9;
const RAID_BACK = 10;
const RAID_UP = 8;
const RAID_LOOK_AHEAD = 28;
const FOCUS_RATE = 12;              // 1/초, 마당·습격에서 초점(용사)을 따라가는 빠르기
const BEARING_RATE = 18;
const ZOOM_RATE = 14;
const MODE_BLEND = 0.6;             // 모드가 바뀔 때 섞는 시간(초)
const SHAKE_DECAY = 2.5;
const SHAKE_MAX = 0.6;
const DEG = Math.PI / 180;

function approach(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** a에서 b로 가는 가장 짧은 각도 차(라디안). */
function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class CameraRig {
  private readonly stage: Stage;
  private readonly tanYard: number;
  private readonly tanZoomed: number;
  private mode: Mode = 'yard';
  /** 세계를 그릴 초점(sim 세계 좌표). World.update에 넘긴다. */
  focusX = 0;
  focusY = 0;
  private targetFocusX = 0;
  private targetFocusY = 0;
  private targetX = 0;              // 용사(마당·습격) 또는 기술(추적)의 sim 좌표
  private targetY = 0;
  private targetBearing = 0;
  private targetZoom = 0;
  private bearing = 0;
  private zoom = 0;
  private readonly staticEye = new THREE.Vector3();
  private readonly staticLook = new THREE.Vector3();
  // 초점 기준 화면 좌표
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private fov = 55;
  private readonly fromEye = new THREE.Vector3();
  private readonly fromLook = new THREE.Vector3();
  private fromFov = 55;
  private blend = 1;
  private trauma = 0;
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  constructor(stage: Stage, tuning: CameraTuning) {
    this.stage = stage;
    this.tanYard = Math.tan((tuning.fovYard * DEG) / 2);
    this.tanZoomed = Math.tan((tuning.fovZoomed * DEG) / 2);
    this.setYard(0, 0, 0, 0);
    this.snap();
  }

  /** 마당 숄더뷰: 용사가 (wx, wy)에 서서 bearing을 조준한다. zoom01은 차지 확대(0..1). */
  setYard(wx: number, wy: number, bearing: number, zoom01 = 0): void {
    this.setMode('yard');
    this.setTarget(wx, wy, bearing, zoom01);
  }

  /** 습격: 용사 뒤 높은 곳에서 조준 방향 마당 밖을 내려다본다. */
  setRaid(wx: number, wy: number, bearing: number, zoom01 = 0): void {
    this.setMode('raid');
    this.setTarget(wx, wy, bearing, zoom01);
  }

  /** 기술 (wx, wy)의 뒤 10m, 위 4m에서 bearing 방향으로 부드럽게 따라간다. */
  follow(wx: number, wy: number, bearing: number, dt: number): void {
    this.setMode('follow');
    this.setTarget(wx, wy, bearing, 0);
    const k = approach(FOLLOW_RATE, dt);
    this.focusX += (wx - this.focusX) * k;
    this.focusY += (wy - this.focusY) * k;
  }

  /** 고정 시점(확인용 장면 등): 초점은 집(0, 0), eye에서 look을 본다(화면 좌표). */
  setStatic(eye: THREE.Vector3, look: THREE.Vector3): void {
    this.setMode('static');
    this.setTarget(0, 0, 0, 0);
    this.staticEye.copy(eye);
    this.staticLook.copy(look);
  }

  /** 보간 없이 목표 자리로 바로 옮긴다(첫 프레임용). */
  snap(): void {
    // 추적 모드는 목표 초점을 따로 두지 않으므로 기술 자리를 바로 초점으로 삼는다
    this.focusX = this.mode === 'follow' ? this.targetX : this.targetFocusX;
    this.focusY = this.mode === 'follow' ? this.targetY : this.targetFocusY;
    this.bearing = this.targetBearing;
    this.zoom = this.targetZoom;
    this.blend = 1;
    this.compose();
    this.apply();
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    this.bearing += angleDelta(this.bearing, this.targetBearing) * approach(BEARING_RATE, dt);
    this.zoom += (this.targetZoom - this.zoom) * approach(ZOOM_RATE, dt);
    if (this.mode !== 'follow') {
      const k = approach(FOCUS_RATE, dt);
      this.focusX += (this.targetFocusX - this.focusX) * k;
      this.focusY += (this.targetFocusY - this.focusY) * k;
      if (Math.abs(this.focusX - this.targetFocusX) + Math.abs(this.focusY - this.targetFocusY) < 1e-3) {
        this.focusX = this.targetFocusX;
        this.focusY = this.targetFocusY;
      }
    }
    this.blend = Math.min(1, this.blend + dt / MODE_BLEND);
    this.trauma = Math.max(0, this.trauma - SHAKE_DECAY * dt);
    this.compose();
    this.apply();
  }

  private setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.fromEye.copy(this.eye);
    this.fromLook.copy(this.look);
    this.fromFov = this.fov;
    this.blend = 0;
  }

  private setTarget(wx: number, wy: number, bearing: number, zoom01: number): void {
    this.targetX = wx;
    this.targetY = wy;
    this.targetBearing = bearing;
    this.targetZoom = Math.min(1, Math.max(0, zoom01));
    if (this.mode !== 'follow') {
      this.targetFocusX = this.mode === 'static' ? 0 : wx;
      this.targetFocusY = this.mode === 'static' ? 0 : wy;
    }
  }

  /** 지금 모드·방위·줌으로 눈과 시선(초점 기준 화면 좌표)과 화각을 정한다. */
  private compose(): void {
    const b = this.bearing;
    const fx = Math.sin(b), fy = Math.cos(b);        // 앞(sim)
    const rx = Math.cos(b), ry = -Math.sin(b);       // 오른쪽(sim)
    const tx = this.targetX - this.focusX, ty = this.targetY - this.focusY;
    const eye = this.v;
    const look = this.w;
    let fov = this.fovFor(0);
    if (this.mode === 'yard') {
      const z = this.zoom;
      const s = 1 - (1 - z) * (1 - z);               // 어깨 오프셋은 줌 앞쪽에서 빨리 줄어든다
      const right = lerp(YARD_RIGHT[0], YARD_RIGHT[1], s);
      const up = lerp(YARD_UP[0], YARD_UP[1], s);
      const back = lerp(YARD_BACK[0], YARD_BACK[1], s);
      const dist = YARD_LOOK_NEAR * Math.pow(YARD_LOOK_FAR / YARD_LOOK_NEAR, z);
      const pitch = lerp(YARD_PITCH[0], YARD_PITCH[1], z);
      simToWorld(tx - fx * back + rx * right, ty - fy * back + ry * right, eye, up);
      simToWorld(tx + fx * dist, ty + fy * dist, look, up + Math.tan(pitch) * (dist + back));
      fov = this.fovFor(z);
    } else if (this.mode === 'raid') {
      simToWorld(tx - fx * RAID_BACK, ty - fy * RAID_BACK, eye, RAID_UP);
      simToWorld(tx + fx * RAID_LOOK_AHEAD, ty + fy * RAID_LOOK_AHEAD, look, 0);
      fov = this.fovFor(this.zoom);
    } else if (this.mode === 'follow') {
      simToWorld(tx - fx * FOLLOW_BACK, ty - fy * FOLLOW_BACK, eye, FOLLOW_UP);
      simToWorld(tx + fx * FOLLOW_LOOK_AHEAD, ty + fy * FOLLOW_LOOK_AHEAD, look, FOLLOW_LOOK_Y);
    } else {
      eye.copy(this.staticEye);
      look.copy(this.staticLook);
    }
    if (this.blend < 1) {
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      this.eye.lerpVectors(this.fromEye, eye, t);
      this.look.lerpVectors(this.fromLook, look, t);
      this.fov = lerp(this.fromFov, fov, t);
    } else {
      this.eye.copy(eye);
      this.look.copy(look);
      this.fov = fov;
    }
  }

  /** 줌 0..1의 세로 화각(도). tan(fov/2)를 로그 공간에서 보간해 배율이 고르게 늘어난다. */
  private fovFor(zoom01: number): number {
    const t = this.tanYard * Math.pow(this.tanZoomed / this.tanYard, zoom01);
    return (2 * Math.atan(t)) / DEG;
  }

  private apply(): void {
    const cam = this.stage.camera;
    cam.position.copy(this.eye);
    const s = this.trauma * this.trauma * SHAKE_MAX;
    if (s > 0) {
      cam.position.x += (Math.random() * 2 - 1) * s;
      cam.position.y += (Math.random() * 2 - 1) * s;
    }
    cam.lookAt(this.look);
    if (Math.abs(cam.fov - this.fov) > 1e-4) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
