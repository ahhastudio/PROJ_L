// 카메라 움직임: 마당 백뷰(차지 줌, 세로 조준), 기술 추적, 습격 시점, 흔들림.
// 세계는 떠다니는 원점(focusX, focusY)을 기준으로 그려지므로 카메라는 늘 화면 원점 가까이에 있다.
// 눈과 시선은 초점에서의 상대 위치(화면 좌표)로 다룬다. 방위·줌은 각도·값으로 부드럽게 따라가고,
// 모드가 바뀔 때만 이전 자리에서 새 자리로 잠깐 섞는다.
import * as THREE from 'three';
import { capFov, pitchZoomCap, yardFrame, type FrameResult, type FrameTuning, type Vec3, type YardFrameInput } from '../yard-frame';
import { chaseView, TEAM_SIDE } from '../chase';
import type { SoloEye } from '../solo-cinema';
import { simToWorld, type Stage } from './scene';

type Mode = 'yard' | 'follow' | 'raid' | 'static' | 'shot';

/** aimHeight: 기술 발사 높이(m, balance.shot.launchHeight). 마당 조준선(화면 가운데)이 이 높이에서 나가는 탄도 위를 가리킨다. */
export interface CameraTuning { fovYard: number; fovZoomed: number; aimHeight?: number; frame: FrameTuning; levelUpDeg?: number; }

/** 추적하는 기술이 날아가는 길: 지금 자리와 방향(초점 기준 화면 좌표 x·z), 빠르기(m/s). */
export interface FlightLane { x: number; z: number; dx: number; dz: number; speed: number; }

/** 수평 보정 띠 위로 이만큼(도) 더 올려다보면 차지 확대가 다 풀린다(yard-frame pitchZoomCap). */
const SKY_ZOOM_FADE_DEG = 8;

// 마당 백뷰 구도는 src/yard-frame.ts(용사 가슴이 화면 가운데 아래 자리에 머물고, 차지 확대는 달리 줌).
const YARD_LOOK_NEAR = 40;          // zoom 0에서 조준선 위 이 거리를 본다
const YARD_LOOK_FAR = 10000;        // zoom 1에서는 마왕성 거리
const FOLLOW_RATE = 9;
const FOLLOW_SPEED_RATE = 4;         // 1/초, 추적 구도가 속도를 따라 물러나고 다가오는 빠르기
const FOCUS_RATE = 12;              // 1/초, 마당·습격에서 초점(용사)을 따라가는 빠르기
const BEARING_RATE = 18;
const ZOOM_RATE = 14;
const GROUP_RATE = 5;                // 1/초, 동료가 모이고 흩어질 때 구도가 따라가는 빠르기
const MODE_BLEND = 0.6;             // 모드가 바뀔 때 섞는 시간(초)
const FOLLOW_BLEND = 0.35;          // 추적으로 들어갈 때(기술이 달아나기 전에)
/** 가로 화각의 한계(도): 서서 볼 때와 빠르게 쫓을 때. */
const MAX_ACROSS = 86;
const MAX_ACROSS_FOLLOW = 104;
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
  private readonly aimHeight: number;
  /** 추적: 기술의 높이(m). */
  private followH: number;
  /** 추적: 기술의 속도(m/s, 부드럽게). */
  private followSpeed = 0;
  private followSpan = 0;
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
  private targetPitch = 0;
  private bearing = 0;
  private zoom = 0;
  private pitch = 0;
  private readonly staticEye = new THREE.Vector3();
  private fixedVerticalFov = false;
  private readonly staticLook = new THREE.Vector3();
  /** 고정 시점에 얹는 렌즈: 화각에 더하는 각(도), 기울기(라디안), 추적의 기울기로 넘어간 정도 */
  private staticFov = 0;
  private staticRoll = 0;
  private staticSettle = 0;
  private shotFov = 55;
  private shotRoll = 0;
  /** 연출 카메라에서 벗어나는 프레임: 섞지 않고 끊어 넘긴다 */
  private cutBack = false;
  // 초점 기준 화면 좌표
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private fov = 55;
  private readonly fromEye = new THREE.Vector3();
  private readonly fromLook = new THREE.Vector3();
  private fromFov = 55;
  private blend = 1;
  private trauma = 0;
  /** 흔들림 배율(편의 설정 spectacle.shake). shake()로 들어오는 양에 곱한다. */
  shakeScale = 1;
  /** 옵션의 흔들림 배율 */
  userShake = 1;
  /** 지속 미세 흔들림(m): 차지·비행 속도감. 부르는 쪽이 매 프레임 정한다(shakeScale은 부르는 쪽이 이미 곱했다). */
  rumble = 0;
  /** 마당 화각 배율(차지 밀어 넣기, 1보다 작으면 조금 다가간다). 화면 가운데(조준선)는 그대로다. */
  fovScale = 1;
  /** 추적 화각에 더하는 각(도): 빠를수록 넓게. */
  followFovAdd = 0;
  /** 마당 구도: 대형 한가운데가 용사에게서 오른쪽으로 벗어난 거리(m)와 물러나는 배율(부드럽게 따라간다) */
  private side = 0;
  private wide = 1;
  private targetSide = 0;
  private targetWide = 1;
  /** 추적: 비스듬히 낮게 쫓으며 화면을 기울이는 정도 0..1(합동기). */
  drama = 0;
  private dramaNow = 0;
  private clock = 0;
  /** 발사 순간 넓어졌다 가라앉는 각(도) */
  private fovKick = 0;
  private kickDecay = 2.5;
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly frame: FrameTuning;
  private readonly levelUp: number;
  private readonly frameIn: YardFrameInput = {
    heroX: 0, heroZ: 0, bearing: 0, pitch: 0, tan: 1, tanYard: 1, aspect: 1, aimHeight: 1.2, lookDist: 40,
  };
  private readonly fe: Vec3 = { x: 0, y: 0, z: 0 };
  /** 마지막 마당 구도가 실제로 쓴 용사 가슴의 화면 자리(NDC)와 깊이 — 화면 효과가 파티 자리를 비워 둘 때 읽는다 */
  readonly frameResult: FrameResult = { anchorX: -0.4, anchorY: -0.35, depth: 5 };
  private readonly fl: Vec3 = { x: 0, y: 0, z: 0 };
  /** 모드를 바꿀 때 이전 자리를 잡아 둔 초점(섞는 동안 이전 자리는 세계에 그대로 머문다) */
  private blendWithShot = false;
  private fromFocusX = 0;
  private fromFocusY = 0;

  constructor(stage: Stage, tuning: CameraTuning) {
    this.stage = stage;
    this.tanYard = Math.tan((tuning.fovYard * DEG) / 2);
    this.tanZoomed = Math.tan((tuning.fovZoomed * DEG) / 2);
    this.aimHeight = tuning.aimHeight ?? 1.2;
    this.frame = tuning.frame;
    this.levelUp = ((tuning.levelUpDeg ?? 10) * DEG);
    this.followH = this.aimHeight;
    this.setYard(0, 0, 0, 0);
    this.snap();
  }

  /**
   * 마당 백뷰: 용사가 (wx, wy)에 서서 bearing을 조준한다. zoom01은 차지 확대(0..1),
   * pitch는 세로 조준(라디안, 위 +; 한계는 부르는 쪽이 balance camera로 자른다). 화면 가운데(조준선)는 늘 시선 방향이다.
   */
  setYard(wx: number, wy: number, bearing: number, zoom01 = 0, pitch = 0): void {
    this.setMode('yard');
    this.setTarget(wx, wy, bearing, zoom01);
    this.targetPitch = Number.isFinite(pitch) ? pitch : 0;
  }

  /** 마당에서 모인 인원에 맞춘 구도: side = 대형 한가운데(용사 오른쪽 m), wide = 물러나는 배율. */
  setGroup(side: number, wide: number): void {
    this.targetSide = side;
    this.targetWide = wide;
  }

  /**
   * 습격: 마당 백뷰와 같은 구도(용사 가슴이 화면 가운데 아래 자리, 하단 HUD 위)에서 lookDown(라디안)만큼 더 내려다본다.
   * 마당 구도를 쓰므로 frameResult도 갱신된다.
   */
  setRaid(wx: number, wy: number, bearing: number, zoom01 = 0, lookDown = 0): void {
    this.setMode('raid');
    this.setTarget(wx, wy, bearing, zoom01);
    this.targetPitch = Number.isFinite(lookDown) ? -lookDown : 0;
  }

  /** 기술 (wx, wy)의 뒤에서 bearing 방향으로 부드럽게 따라간다. speed(m/s)가 빠를수록 물러나 위에서 본다(chase.ts). h: 기술 높이(m, 기본 발사 높이) — 높낮이 그대로 따라 오르내린다. */
  follow(wx: number, wy: number, bearing: number, dt: number, h = this.aimHeight, speed = 0, movingShot = false, span = 0): void {
    this.followSpan = span;
    const carry = movingShot && this.mode === 'static';
    if (this.mode !== 'follow') this.followSpeed = 0;
    this.setMode('follow');
    if (carry) {
      this.blendWithShot = true;
      this.bearing = bearing;
      this.followH = h;
    }
    this.followSpeed += (speed - this.followSpeed) * approach(FOLLOW_SPEED_RATE, dt);
    this.followH += (h - this.followH) * approach(FOLLOW_RATE, dt);
    this.setTarget(wx, wy, bearing, 0);
    const k = approach(FOLLOW_RATE, dt);
    this.focusX += (wx - this.focusX) * k;
    this.focusY += (wy - this.focusY) * k;
  }

  /** 고정 시점(확인용 장면·엔딩): 초점은 (focusX, focusY)(기본 집), 그 초점 기준 eye에서 look을 본다(화면 좌표). */
  setStatic(eye: THREE.Vector3, look: THREE.Vector3, focusX = 0, focusY = 0, fixedVerticalFov = false, lens?: { fov?: number; roll?: number; settle?: number }): void {
    this.fixedVerticalFov = fixedVerticalFov;
    this.staticFov = lens?.fov ?? 0;
    this.staticRoll = lens?.roll ?? 0;
    this.staticSettle = lens?.settle ?? 0;
    this.setMode('static');
    this.setTarget(focusX, focusY, 0, 0);
    this.staticEye.copy(eye);
    this.staticLook.copy(look);
  }

  /**
   * 연출 카메라: 부르는 프레임마다 이 자리·화각(세로, 도)·기울기(라디안)를 그대로 쓴다. 들어올 때도 나갈 때도 섞지 않고 컷으로 끊는다.
   * eye·look은 초점 (focusX, focusY) 기준 화면 좌표다.
   */
  setShot(eye: THREE.Vector3, look: THREE.Vector3, focusX: number, focusY: number, fov: number, roll: number): void {
    this.setMode('shot');
    this.cutBack = false;
    this.setTarget(focusX, focusY, this.targetBearing, 0);
    this.staticEye.copy(eye);
    this.staticLook.copy(look);
    this.shotFov = fov;
    this.shotRoll = roll;
    this.focusX = focusX;
    this.focusY = focusY;
    this.blend = 1;
  }

  /** 혼자 쏘는 발사: 지금 구도 위에 얹는 근접 선회와 용사가 선 자리·쏜 방위 */
  private solo: SoloEye | null = null;
  private soloX = 0;
  private soloY = 0;
  private soloBearing = 0;
  private readonly shownEye = new THREE.Vector3();
  private readonly shownLook = new THREE.Vector3();

  /**
   * 혼자 쏘는 발사의 근접 선회. 마당·추적 구도는 그대로 이어 계산하고 보여 줄 때만 섞으므로 들고 날 때 튀지 않는다.
   * 부르는 프레임에만 쓴다(null이면 끈다).
   */
  setSolo(shot: SoloEye | null, wx = 0, wy = 0, bearing = 0): void {
    this.solo = shot;
    this.soloX = wx; this.soloY = wy; this.soloBearing = bearing;
  }

  /** 용사를 가운데 둔 원기둥 좌표에서 섞는다: 들어갈 때는 몸을 돌아 들어가고, 나갈 때는 기술이 지나가는 쪽으로 고개를 돌린다. */
  private swoop(s: SoloEye): { fov: number; roll: number } {
    const TAU = Math.PI * 2, b = this.soloBearing, fx = Math.sin(b), fz = -Math.cos(b), rx = Math.cos(b), rz = Math.sin(b);
    const hx = this.soloX - this.focusX, hz = this.focusY - this.soloY;
    const ex = this.eye.x - hx, ez = this.eye.z - hz, ef = ex * fx + ez * fz, er = ex * rx + ez * rz;
    const lx = this.look.x - this.eye.x, ly = this.look.y - this.eye.y, lz = this.look.z - this.eye.z;
    const yaw = Math.atan2(lx * rx + lz * rz, lx * fx + lz * fz), pitch = Math.atan2(ly, Math.hypot(lx, lz));
    // 뒤에서(π) 오른쪽(π/2)을 거쳐 앞으로
    const from = (Math.atan2(er, ef) + TAU) % TAU, w = s.into, o = s.away;
    const at = lerp(from, s.angle, w), radius = lerp(Math.hypot(ef, er), s.radius, w);
    const lean = lerp(angleDelta(from + Math.PI, yaw), s.aside, w), aim = Math.atan2(s.lookH - s.eyeH, s.radius);
    const f = lerp(Math.cos(at) * radius, ef, o), r = lerp(Math.sin(at) * radius, er, o) + s.berth * Math.sin(Math.PI * o), up = lerp(lerp(this.eye.y, s.eyeH, w), this.eye.y, o);
    const turn = lerp(at + Math.PI + lean, TAU + yaw, s.turn), tip = lerp(lerp(pitch, aim, w), pitch, s.turn), flat = Math.cos(tip);
    this.shownEye.set(hx + fx * f + rx * r, Math.max(.3, up), hz + fz * f + rz * r);
    this.shownLook.set(fx * Math.cos(turn) + rx * Math.sin(turn), 0, fz * Math.cos(turn) + rz * Math.sin(turn)).multiplyScalar(flat * 8);
    this.shownLook.y = Math.sin(tip) * 8;
    this.shownLook.add(this.shownEye);
    const k = w * (1 - o);
    return { fov: lerp(this.fov, capFov(s.fov, this.stage.camera.aspect, MAX_ACROSS_FOLLOW), k), roll: s.roll * k };
  }

  private readonly laneOut: FlightLane = { x: 0, z: 0, dx: 0, dz: -1, speed: 0 };

  /**
   * 추적 중인 기술의 길(재사용 객체), 추적이 아니면 null.
   * 빠른 기술은 초점을 수백 m 앞질러 달리므로, 카메라 둘레를 비우는 쪽은 초점이 아니라 이 길을 봐야 한다.
   */
  get lane(): FlightLane | null {
    if (this.mode !== 'follow') return null;
    const o = this.laneOut;
    o.x = this.targetX - this.focusX; o.z = this.focusY - this.targetY;
    o.dx = Math.sin(this.bearing); o.dz = -Math.cos(this.bearing);
    o.speed = this.followSpeed;
    return o;
  }

  /** 보간 없이 목표 자리로 바로 옮긴다(첫 프레임용). */
  snap(): void {
    // 추적 모드는 목표 초점을 따로 두지 않으므로 기술 자리를 바로 초점으로 삼는다
    this.focusX = this.mode === 'follow' ? this.targetX : this.targetFocusX;
    this.focusY = this.mode === 'follow' ? this.targetY : this.targetFocusY;
    this.bearing = this.targetBearing;
    this.zoom = this.targetZoom;
    this.pitch = this.targetPitch;
    this.blend = 1;
    this.compose();
    this.apply();
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount * this.shakeScale);
  }

  /** 화각을 deg만큼 확 넓혔다가 decay(1/초)로 가라앉힌다(발사 순간). */
  kick(deg: number, decay: number): void {
    this.fovKick = Math.max(this.fovKick, deg);
    this.kickDecay = decay;
  }

  update(dt: number): void {
    if (this.cutBack) { this.cutBack = false; this.snap(); }
    this.bearing += angleDelta(this.bearing, this.targetBearing) * approach(BEARING_RATE, dt);
    this.zoom += (this.targetZoom - this.zoom) * approach(ZOOM_RATE, dt);
    const g = approach(GROUP_RATE, dt);
    this.side += (this.targetSide - this.side) * g;
    this.wide += (this.targetWide - this.wide) * g;
    this.dramaNow += (this.drama - this.dramaNow) * approach(2.5, dt);
    this.clock += dt;
    // 높낮이는 부드럽게 늦추지 않는다: 조준점(화면 가운데)이 발사에 쓰는 바로 그 값을 가리킨다
    this.pitch = this.targetPitch;
    if (this.mode !== 'follow') {
      const k = approach(FOCUS_RATE, dt);
      this.focusX += (this.targetFocusX - this.focusX) * k;
      this.focusY += (this.targetFocusY - this.focusY) * k;
      if (Math.abs(this.focusX - this.targetFocusX) + Math.abs(this.focusY - this.targetFocusY) < 1e-3) {
        this.focusX = this.targetFocusX;
        this.focusY = this.targetFocusY;
      }
    }
    this.blend = Math.min(1, this.blend + dt / (this.mode === 'follow' ? FOLLOW_BLEND : MODE_BLEND));
    this.trauma = Math.max(0, this.trauma - SHAKE_DECAY * dt);
    // 발사 순간의 화각 튐은 추적에 들어간 뒤부터 가라앉는다(공격 박자 동안 마당에 머물러도 추적 시작에 읽힌다)
    if (this.mode === 'follow') this.fovKick *= Math.exp(-this.kickDecay * dt);
    this.compose();
    this.apply();
  }

  private setMode(mode: Mode): void {
    if (mode === this.mode) return;
    // 추적에서 돌아오면 남은 화각 튐은 버린다
    if (this.mode === 'follow') this.fovKick = 0;
    this.blendWithShot = false;
    this.cutBack = this.mode === 'shot';
    this.mode = mode;
    this.fromEye.copy(this.eye);
    this.fromLook.copy(this.look);
    this.fromFocusX = this.focusX;
    this.fromFocusY = this.focusY;
    this.fromFov = this.fov;
    this.blend = 0;
  }

  private setTarget(wx: number, wy: number, bearing: number, zoom01: number): void {
    this.targetX = wx;
    this.targetY = wy;
    this.targetBearing = bearing;
    this.targetZoom = Math.min(1, Math.max(0, zoom01));
    if (this.mode !== 'follow') {
      this.targetFocusX = wx;
      this.targetFocusY = wy;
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
    const aspect = this.stage.camera.aspect;
    let fov = capFov(this.fovFor(0), aspect, MAX_ACROSS);
    if (this.mode === 'yard' || this.mode === 'raid') {
      // 하늘을 겨누면 확대를 푼다(기술은 천장에서 끝나고, 좁은 화각으로 올려다보면 용사가 화면 아래로 빠진다)
      const z = this.zoom * pitchZoomCap(this.pitch, this.levelUp, SKY_ZOOM_FADE_DEG * DEG);
      fov = capFov(this.fovFor(z) * this.fovScale, aspect, MAX_ACROSS);
      const fin = this.frameIn;
      fin.heroX = tx;
      fin.heroZ = -ty;
      fin.bearing = b;
      fin.pitch = this.pitch;
      fin.tan = Math.tan((fov * DEG) / 2);
      fin.tanYard = this.tanYard;
      fin.aspect = aspect;
      fin.aimHeight = this.aimHeight;
      fin.zoom = z;
      fin.side = this.mode === 'yard' ? this.side : 0;
      fin.wide = this.mode === 'yard' ? this.wide : 1;
      // 눈을 마당 안에 붙잡는다(용사의 sim 자리 기준)
      fin.worldX = this.targetX;
      fin.worldY = this.targetY;
      // 조준선: 용사 자리 발사 높이에서 pitch로 나가는 탄도 위, dist 앞의 점을 본다(화면 가운데 = 기술이 가는 곳)
      fin.lookDist = YARD_LOOK_NEAR * Math.pow(YARD_LOOK_FAR / YARD_LOOK_NEAR, z);
      yardFrame(fin, this.frame, this.fe, this.fl, this.frameResult);
      eye.set(this.fe.x, this.fe.y, this.fe.z);
      look.set(this.fl.x, this.fl.y, this.fl.z);
    } else if (this.mode === 'follow') {
      const lift = this.followH - this.aimHeight;
      const c = chaseView(this.followSpeed);
      // 합동기: 옆으로 비켜 낮게 쫓아 나선과 신수의 몸이 비스듬히 보이게
      const d = this.dramaNow, near = c.back < 14 ? c.back : 14 + (c.back - 14) * 0.4;
      // 세로에서는 비스듬한 시점을 유지하면서 나선 중심을 화면 안으로 당긴다.
      const portrait = Math.max(0, 1 - aspect) * d;
      fov = capFov(this.fovFor(0) + this.followFovAdd + this.fovKick, aspect, MAX_ACROSS_FOLLOW);
      // 좌우 반전 때 화살촉이 잘리지 않도록 카메라 거리를 한 발의 전체 폭에 맞춘다.
      const minBack = this.followSpan / (.79 * Math.tan(fov * DEG * .5) * aspect);
      const back = Math.max(minBack, lerp(c.back, near * 1.1, d) + near * portrait * 0.55);
      const off = d * back * TEAM_SIDE;
      const up = lerp(c.up, c.up * 0.85 * (near / c.back), d);
      const recenter = off * c.ahead / back * Math.min(1, portrait * 1.8);
      simToWorld(tx - fx * back + rx * off, ty - fy * back + ry * off, eye, Math.max(up * 0.5, up + lift));
      simToWorld(tx + fx * c.ahead - rx * recenter, ty + fy * c.ahead - ry * recenter, look, c.lookY + lift);
    } else {
      // 습격 전선과 집을 함께 담도록 가로가 긴 화면에서도 상하 시야를 유지한다.
      if (this.mode === 'shot') fov = capFov(this.shotFov, aspect, MAX_ACROSS_FOLLOW);
      else if (this.fixedVerticalFov) fov = this.fovFor(0);
      else if (this.staticFov) fov = capFov(this.fovFor(0) + this.staticFov, aspect, MAX_ACROSS_FOLLOW);
      eye.copy(this.staticEye);
      look.copy(this.staticLook);
    }
    if (this.blend < 1) {
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      // 이전 자리는 잡을 때의 초점 기준이므로 지금 초점 기준으로 옮겨 섞는다(초점이 기술을 따라 달려가도 이전 자리는 제자리)
      // 이미 기술과 함께 달리던 신수 시점은 이전 위치에 남겨 두면 가속 순간 뒤처진다.
      const ox = this.blendWithShot ? tx : this.fromFocusX - this.focusX;
      const oz = this.blendWithShot ? -ty : -(this.fromFocusY - this.focusY);
      this.eye.set(this.fromEye.x + ox, this.fromEye.y, this.fromEye.z + oz).lerp(eye, t);
      this.look.set(this.fromLook.x + ox, this.fromLook.y, this.fromLook.z + oz).lerp(look, t);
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
    const cam = this.stage.camera, solo = this.solo && this.mode !== 'shot' && this.mode !== 'static' ? this.solo : null;
    this.shownEye.copy(this.eye);
    this.shownLook.copy(this.look);
    const lens = solo ? this.swoop(solo) : null, fov = lens ? lens.fov : this.fov;
    cam.position.copy(this.shownEye);
    // 바짝 붙은 연출 카메라에서는 같은 흔들림도 화면을 통째로 튀게 하므로 거리만큼 줄인다
    const close = this.mode === 'shot' ? Math.min(1, this.eye.distanceTo(this.look) / 3) : solo ? 1 - .75 * solo.into * (1 - solo.away) : 1;
    const s = (this.trauma * this.trauma * SHAKE_MAX + Math.max(0, this.rumble)) * this.userShake * close;
    if (s > 0) {
      cam.position.x += (Math.random() * 2 - 1) * s;
      cam.position.y += (Math.random() * 2 - 1) * s;
    }
    cam.lookAt(this.shownLook);
    if (lens) cam.rotateZ(lens.roll);
    const lean = this.dramaNow * (0.05 + 0.035 * Math.sin(this.clock * 1.7));
    if (this.mode === 'follow' && this.dramaNow > 0.001) cam.rotateZ(lean);
    if (this.mode === 'static') cam.rotateZ(this.staticRoll + lean * this.staticSettle);
    if (this.mode === 'shot') cam.rotateZ(this.shotRoll);
    if (Math.abs(cam.fov - fov) > 1e-4) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
