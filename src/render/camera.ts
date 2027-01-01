// 카메라 움직임: 마당 백뷰(차지 줌, 세로 조준), 기술 추적, 습격 시점, 흔들림.
// 세계는 떠다니는 원점(focusX, focusY)을 기준으로 그려지므로 카메라는 늘 화면 원점 가까이에 있다.
// 눈과 시선은 초점에서의 상대 위치(화면 좌표)로 다룬다. 방위·줌은 각도·값으로 부드럽게 따라가고,
// 모드가 바뀔 때만 이전 자리에서 새 자리로 잠깐 섞는다.
import * as THREE from 'three';
import { lens } from '../ending-cinema';
import { capFov, pitchZoomCap, yardFrame, type FrameResult, type FrameTuning, type Vec3, type YardFrameInput } from '../yard-frame';
import { chaseView, monsterScale, teamView } from '../chase';
import { simToWorld, type Stage } from './scene';

type Mode = 'yard' | 'cat' | 'follow' | 'raid' | 'static' | 'shot';
/** 집고양이를 골랐을 때 그 뒤에서 보는 구도(m): 물러난 거리와 눈높이, 모으면 다가선 거리와 눈높이, 깊이 잠들면 물러난 거리와 눈높이 */
const CAT_FRAME = { back: 30, up: 9.2, near: 23, nearUp: 8.4, napBack: 58, napUp: 18 };
/** 달리는 고양이: 온몸(높이·폭 m)이 화면의 fill만큼 차게 바짝 붙고, side(라디안)만큼 옆에서 본다 */
const CAT_CHASE = { tall: 13.6, wide: 12.3, fill: .67, side: .32 };
/** 달리는 고양이를 쫓는 구도: 물러나는 거리를 정하는 빠르기(m/s, chase.ts)와 온몸이 들어오게 담을 폭(m) */
export const CAT_VIEW = 500, CAT_SPAN = 14;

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
const ZOOM_RATE = 30;
const WHEEL_RATE = 16;
const GROUP_RATE = 5;                // 1/초, 동료가 모이고 흩어질 때 구도가 따라가는 빠르기
const MODE_BLEND = 0.6;             // 모드가 바뀔 때 섞는 시간(초)
export const FLYBY_SECONDS = .63;
/** 스치기 전에 광선이 렌즈로 덮쳐 오는 시간(초)과, 그 뒤 스쳐 지나가는 빠르기 */
export const RUSH_SECONDS = .28;
const PASS_RATE = 2.1;
/**
 * 둘·셋 합동기에 바짝 붙는 몫. 기술을 가운데 두고 구도를 통째로 줄여 같은 자리에 더 크게 담는다.
 * 몸이 길거나 넓은 기술일수록 1에 가깝다.
 */
export const TEAM_TIGHT: Readonly<Record<string, number>> = {
  sword_archer: .84, sword_mage: .62, sword_priest: .7, archer_mage: .84, archer_priest: .66, mage_priest: .42,
  sword_archer_mage: .6, sword_archer_priest: .62, sword_mage_priest: .6, archer_mage_priest: .66,
};
const FOLLOW_BLEND = 0.35;          // 추적으로 들어갈 때(기술이 달아나기 전에)
/** 가로 화각의 한계(도): 서서 볼 때와 빠르게 쫓을 때. */
const MAX_ACROSS = 86;
const MAX_ACROSS_FOLLOW = 104;
const SHAKE_DECAY = 2.5;
const SHAKE_MAX = 0.42;
/** 합동기를 쫓는 동안 더하는 흔들림 */
const TEAM_SHAKE = 0.18;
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
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** 임계 감쇠의 해를 직접 쓴다. 연속 휠 입력도 직전 속도에서 이어지고 목표를 넘지 않는다. */
class ZoomMotion {
  private velocity = 0;
  reset(): void { this.velocity = 0; }

  step(value: number, target: number, rate: number, dt: number): number {
    const gap = value - target, decay = Math.exp(-rate * dt);
    const slope = this.velocity + rate * gap;
    const next = (gap + slope * dt) * decay;
    if (next * gap <= 0 || Math.abs(next) < .0001) {
      this.reset();
      return target;
    }
    this.velocity = (this.velocity - rate * slope * dt) * decay;
    return target + next;
  }
}

/** 마우스 휠로 고른 시점: 어깨 바로 뒤, 0 기본 백뷰, 1 탑뷰, 넓은 탑뷰. FREE부터는 카메라가 돌지 않고 커서로 겨눈다 */
export const VIEW_NEAR = -.375, VIEW_FAR = 2.2, VIEW_FREE = .5;
/** 내려다보는 거리(m): 떠오르기 시작할 때, 탑뷰, 가장 넓은 탑뷰 */
const TOP_NEAR = 8, TOP_AT = 44, TOP_FAR = 150;

/** 추적 거리 기준의 카메라 위치, 기울기(rad), 추가 화각(도). */
export interface FollowArc {
  weight: number; distance: number; back: number; side: number; rise: number; roll: number; kick: number;
}

export class CameraRig {
  followArc?: FollowArc;
  private readonly stage: Stage;
  private readonly tanYard: number;
  private readonly tanZoomed: number;
  private readonly aimHeight: number;
  /** 추적: 기술의 높이(m). */
  private followH: number;
  /** 추적: 기술의 속도(m/s, 부드럽게). */
  private followSpeed = 0;
  /** 기술 뒤로 물러난 거리(m) */
  private followBack = 0;
  private followSpan = 0;
  private launchAge = -1;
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
  private readonly wheelMotion = new ZoomMotion();
  private readonly chargeMotion = new ZoomMotion();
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
  private roll = 0;
  private fromRoll = 0;
  private dive = 0;
  private homeTime = Infinity;
  /** 성문에서 마당으로 이어지는 동안에도 실제 시점과 조작은 그대로 갱신한다. */
  royalTime = Infinity;
  get followingKnights(): boolean { return this.royalTime < 3.65; }

  /** 남쪽에서 오는 선봉을 따라 올라간 뒤 그 방향의 조작 가능한 탑뷰에 머문다. */
  revealKnights(skip: boolean): void {
    this.setView(Math.max(1.84, this.viewWant), true);
    this.viewYaw = Math.PI;
    this.royalTime = skip ? Infinity : 0;
  }
  private breakTime = Infinity;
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
  /** 추적: 기술이 하늘로 오르는 기울기(수평 1m당 m). 구도를 통째로 그만큼 젖혀, 땅 위에서와 똑같이 기술을 등 뒤에서 쫓는다. */
  climb = 0;
  /** 기술과 함께 달리는 고정 시점이 마지막으로 잡은 기술의 높이(m). 추적으로 넘어올 때 여기서부터 이어 오른다 */
  carryH = 0;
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

  /** 달리는 고양이가 발밑에서 뜬 높이(m). 없으면 여느 추격 */
  catAir?: number;
  /** 고양이가 밟고 선 땅의 높이(m)와 깊이 잠든 정도 0..1 */
  catGround = 0;
  /** 합동기에 바짝 붙는 몫(TEAM_TIGHT, 1이면 평소 거리). 따라붙는 순간에는 코앞에서 시작해 튕기듯 물러난다 */
  tight = 1;
  private tightNow = 1;
  private tightAge = 9;
  /** 별빛 화살: 바로 뒤에서는 깃밖에 안 보이므로 비스듬히 옆으로 비켜 촉부터 깃까지 담는다 */
  aside = false;
  private asideNow = 0;
  /** 등불이 흔들리는 박자(-1..1)에 카메라가 맞기울며 옆으로 실려 간다. 쓰지 않으면 undefined */
  swing?: number;
  private swayNow = 0;
  /** 폭탄이 튄 횟수. 튕길 때마다 훅 다가섰다가 떠오르는 동안 물러난다. 쓰지 않으면 undefined */
  bounce?: number;
  private bounceNow = 0;
  private bounced = 0;
  /** 광선이 렌즈로 덮쳐 오는 시간(초). 번쩍임을 끄면 0 */
  rush = RUSH_SECONDS;
  private get passTime(): number { return Math.max(0, this.launchAge - this.rush) * (this.rush > 0 ? PASS_RATE : 1); }
  /** 다가선 정도 1..0. 내려오는 마지막에 확 붙고, 떠오르면서 천천히 풀린다 */
  private get lunge(): number {
    const u = (this.bounce ?? 0) % 1, ramp = THREE.MathUtils.smoothstep;
    return this.bounceNow * (1 - ramp(u, .04, .56) * (1 - ramp(u, .72, .98)));
  }
  private get closeness(): number {
    const near = this.tightNow * (this.tight < 1 ? 1 - .34 * Math.exp(-this.tightAge / .2) : 1);
    return this.bounceNow > 0 ? lerp(near, lerp(1.15, .4, this.lunge), this.bounceNow) : near;
  }
  catNap = 0;
  private blendFor = MODE_BLEND;

  /** 집고양이 뒤에서 본다. 영웅의 마당 백뷰처럼 화면 가운데가 늘 겨눈 쪽이다. */
  setCat(wx: number, wy: number, bearing: number, zoom01 = 0, pitch = 0): void {
    const landed = this.mode === 'follow' && this.catAir !== undefined;
    this.setMode('cat');
    if (landed) {
      // 달리기에서 돌아올 때: 코앞을 보던 시선을 같은 쪽 멀리로 뻗어, 하늘로 확 꺾이지 않고 천천히 들린다
      this.fromLook.sub(this.fromEye).setLength(YARD_LOOK_FAR).add(this.fromEye);
      this.blendFor = 1.15;
    }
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
  follow(wx: number, wy: number, bearing: number, dt: number, h = this.aimHeight, speed = 0, movingShot = false, span = 0, launchAge = -1): void {
    this.launchAge = launchAge;
    this.followSpan = span;
    const closeUp = this.mode === 'shot' || this.mode !== 'follow';
    if (closeUp) { this.tightNow = this.tight; this.tightAge = this.mode === 'static' ? 9 : 0; }
    this.tightNow += (this.tight - this.tightNow) * approach(4, dt);
    this.tightAge += dt;
    this.swayNow += ((this.swing === undefined ? 0 : 1) - this.swayNow) * approach(6, dt);
    this.asideNow += ((this.aside ? 1 : 0) - this.asideNow) * approach(6, dt);
    if (this.bounce === undefined) { this.bounceNow = 0; this.bounced = 0; }
    else {
      this.bounceNow = Math.min(1, this.bounceNow + dt / .25);
      if (Math.floor(this.bounce) !== this.bounced) { this.bounced = Math.floor(this.bounce); this.shake(.4); }
    }
    const cat = this.mode === 'cat', carry = movingShot && (cat || this.mode === 'static');
    const overhead = this.mode === 'yard' && (this.view >= VIEW_FREE || this.free);
    if (this.mode !== 'follow') this.followSpeed = 0;
    this.setMode('follow');
    if (overhead) {
      // 높은 시점에서 아래로 내려갈 때는 출발점에서 날아가는 기술 쪽으로 시선을 먼저 옮긴다.
      this.dive = Math.min(1, Math.max(VIEW_FREE, this.view) / VIEW_FAR);
      const turn = Math.abs(angleDelta(this.bearing, bearing));
      if (turn > Math.min(1, this.stage.camera.aspect * .65)) {
        // 옆이나 뒤를 겨눈 경우 발사 박자에 사선 뒤로 컷한다. 좁은 화면을 가로질러 반 바퀴 돌지 않는다.
        this.dive = .32;
        this.fromFocusX = this.targetX;
        this.fromFocusY = this.targetY;
        simToWorld(-16 * Math.sin(bearing), -16 * Math.cos(bearing), this.fromEye, 12);
        simToWorld(10 * Math.sin(bearing), 10 * Math.cos(bearing), this.fromLook, this.aimHeight);
      }
      this.bearing = bearing;
      this.followH = h;
    }
    if (carry) {
      this.blendWithShot = true;
      this.bearing = bearing;
      this.followH = h;
      if (cat) {
        // 이전 자리를 초점이 아니라 고양이 기준으로 옮겨 함께 달리게 하고, 아득히 먼 시선은 같은 쪽 가까이로 당긴다
        const x = this.targetX - this.focusX, z = this.focusY - this.targetY;
        this.fromLook.sub(this.fromEye).setLength(CAT_FRAME.back * 2).add(this.fromEye);
        for (const v of [this.fromEye, this.fromLook]) { v.x -= x; v.z -= z; }
      }
    }
    this.followSpeed += (speed - this.followSpeed) * approach(FOLLOW_SPEED_RATE, dt);
    // 오르는 기술은 높이도 빠르게 바뀐다. 늦추면 기술이 화면 위로 달아난다
    this.followH += (h - this.followH) * (this.climb ? 1 : approach(FOLLOW_RATE, dt));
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

  /** 연출 카메라에서 막 넘어왔으면 끊지 않고 그 자리에서 이어 움직인다. */
  glide(): void { this.cutBack = false; }

  /** 지금 시점(휠을 부드럽게 따라간다)과 휠이 가리키는 시점 */
  view = 0;
  viewWant = 0;
  /** 합동기 연출 동안에는 고른 시점을 잠시 접고 영웅 뒤로 내려온다 */
  lowered = false;
  /** 위에서 볼 때 화면 위쪽의 방위 */
  viewYaw = 0;
  private loose = 0;
  /** 위에서 보는 중: 카메라는 돌지 않고, 화면의 커서가 겨눌 곳을 가리킨다 */
  /** 탑뷰를 골라 둔 상태(합동기로 잠깐 내려와도 그대로다) */
  get above(): boolean { return this.viewWant >= VIEW_FREE; }
  get free(): boolean { return this.viewWant >= VIEW_FREE && !this.lowered; }
  /** 휠 한 칸. 기본 백뷰를 지나칠 때는 거기서 한 번 멈춘다. */
  wheel(by: number): void { this.setView(this.viewWant * (this.viewWant + by) < -1e-9 ? 0 : this.viewWant + by); }
  setView(to: number, now = false): void {
    const was = this.viewWant >= VIEW_FREE;
    this.viewWant = Math.min(VIEW_FAR, Math.max(VIEW_NEAR, Math.abs(to) < .02 ? 0 : to));
    if (!was && this.viewWant >= VIEW_FREE) this.viewYaw = this.targetBearing;
    if (was && this.viewWant < VIEW_FREE) this.loose = 1;
    if (now) { this.view = this.viewWant; this.wheelMotion.reset(); }
  }

  /** 백뷰에서 위로 떠오르며 내려다보는 구도로 잇는다. */
  private rise(hx: number, hz: number, eye: THREE.Vector3, look: THREE.Vector3, fov: number, aspect: number): number {
    if (this.view <= 0) return fov;
    const t = Math.min(1, this.view), s = THREE.MathUtils.smoothstep(t, 0, .4), far = Math.max(0, this.view - 1) / (VIEW_FAR - 1);
    // 멀어질수록 집 앞 길에 여백을 주고, 행렬의 옆모습도 읽히도록 완전히 수직으로 세우지 않는다.
    const angle = lerp(14, 70, THREE.MathUtils.smoothstep(t, -.15, 1.05)) * DEG + 3 * DEG * far;
    const dist = this.view <= 1 ? TOP_NEAR * (TOP_AT / TOP_NEAR) ** t : TOP_AT * (TOP_FAR / TOP_AT) ** far;
    const ahead = dist * (.2 * (1 - t) + .14 * THREE.MathUtils.smoothstep(this.view, .45, VIEW_FAR));
    const fx = Math.sin(this.bearing), fz = -Math.cos(this.bearing), back = dist * Math.cos(angle);
    const at = this.riseAt.set(hx + fx * ahead, this.aimHeight, hz + fz * ahead);
    if (this.mode !== 'cat') {
      // 집이 아래쪽 영웅 칸과 배치 판에 가리지 않게, 집이 화면에서 처지는 만큼 시선을 집 쪽으로 물린다
      const low = -((-this.focusX - at.x) * fx + (this.focusY - at.z) * fz) - .16 * dist;
      const shy = Math.min(16, Math.max(0, low) * THREE.MathUtils.smoothstep(t, .3, .6));
      at.x -= fx * shy; at.z -= fz * shy;
    }
    look.sub(eye).setLength(40).add(eye).lerp(at, s);
    eye.lerp(at.set(at.x - fx * back, at.y + dist * Math.sin(angle), at.z - fz * back), s);
    this.frameResult.anchorX *= 1 - s;
    this.frameResult.anchorY *= 1 - s;
    return lerp(fov, capFov(this.fovFor(0), aspect, MAX_ACROSS), s);
  }
  private readonly riseAt = new THREE.Vector3();

  private readonly laneOut: FlightLane = { x: 0, z: 0, dx: 0, dz: -1, speed: 0 };

  /**
   * 추적 중인 기술의 길(재사용 객체), 추적이 아니면 null.
   * 빠른 기술은 초점을 수백 m 앞질러 달리므로, 카메라 둘레를 비우는 쪽은 초점이 아니라 이 길을 봐야 한다.
   */
  /** 기술을 쫓는 동안 몬스터를 키워 그릴 배율. 다른 화면에서는 1. */
  get monsterScale(): number { return this.mode === 'follow' ? monsterScale(this.followBack) : 1; }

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
    this.chargeMotion.reset();
    this.pitch = this.targetPitch;
    this.blend = 1;
    this.compose();
    this.apply();
  }

  /** 조준하던 시점으로 복귀한다. 컷씬의 기울기·진동·파티 구도를 다음 조준에 넘기지 않는다. */
  returnHome(reveal: boolean): void {
    this.view = this.viewWant;
    this.wheelMotion.reset();
    this.loose = this.side = this.targetSide = 0;
    this.wide = this.targetWide = 1;
    this.trauma = this.rumble = this.fovKick = this.drama = this.dramaNow = 0;
    this.homeTime = reveal ? 0 : Infinity;
    this.snap();
  }

  /** 추적 중인 한 발이 랜드마크를 파괴했을 때만 잠깐 시야를 연다. */
  landmarkBreak(): void {
    if (this.mode === 'follow' && this.breakTime > .38) this.breakTime = 0;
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
    // 탑뷰에서 돌아온 직후에는 겨눈 쪽으로 천천히 돌아선다
    this.loose = Math.max(0, this.loose - dt / .8);
    this.bearing += angleDelta(this.bearing, this.targetBearing) * approach(this.free && this.mode !== 'follow' ? 8 : lerp(BEARING_RATE, 5, this.loose), dt);
    this.view = this.wheelMotion.step(this.view, this.lowered ? Math.min(0, this.viewWant) : this.viewWant, WHEEL_RATE, dt);
    this.zoom = this.chargeMotion.step(this.zoom, this.targetZoom, ZOOM_RATE, dt);
    this.homeTime += dt;
    this.royalTime += dt;
    this.breakTime += dt;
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
    this.blend = Math.min(1, this.blend + dt / (this.mode === 'follow' ? FOLLOW_BLEND + .32 * this.dive : this.blendFor));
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
    if (mode !== 'follow') this.catAir = undefined;
    this.blendFor = MODE_BLEND;
    this.dive = 0;
    this.homeTime = this.breakTime = Infinity;
    this.blendWithShot = false;
    this.cutBack = this.mode === 'shot';
    this.mode = mode;
    this.fromEye.copy(this.eye);
    this.fromLook.copy(this.look);
    this.fromFocusX = this.focusX;
    this.fromFocusY = this.focusY;
    this.fromFov = this.fov;
    this.fromRoll = this.roll;
    this.blend = 0;
  }

  private setTarget(wx: number, wy: number, bearing: number, zoom01: number): void {
    this.targetX = wx;
    this.targetY = wy;
    this.targetBearing = this.free && (this.mode === 'yard' || this.mode === 'cat') ? this.viewYaw : bearing;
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
    const lean = this.dramaNow * (.05 + .035 * Math.sin(this.clock * 1.7));
    let roll = this.mode === 'follow' ? lean : 0;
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
      const near = this.mode === 'yard' ? Math.min(0, this.view) : 0;
      fin.wide = this.mode === 'yard' ? this.wide * (1 + near) : 1;
      fin.close = near / VIEW_NEAR;
      // 눈을 마당 안에 붙잡는다(용사의 sim 자리 기준)
      fin.worldX = this.targetX;
      fin.worldY = this.targetY;
      // 조준선: 용사 자리 발사 높이에서 pitch로 나가는 탄도 위, dist 앞의 점을 본다(화면 가운데 = 기술이 가는 곳)
      fin.lookDist = YARD_LOOK_NEAR * Math.pow(YARD_LOOK_FAR / YARD_LOOK_NEAR, z);
      yardFrame(fin, this.frame, this.fe, this.fl, this.frameResult);
      eye.set(this.fe.x, this.fe.y, this.fe.z);
      look.set(this.fl.x, this.fl.y, this.fl.z);
      if (this.mode === 'yard') fov = this.rise(tx, -ty, eye, look, fov, aspect);
      // 화면이 열리는 동안 시선 축을 따라 정착한다. 자유 커서의 지면 투영은 움직이지 않는다.
      if (this.homeTime < .62 && !this.free && this.mode === 'yard') {
        const settle = 1 - smooth(this.homeTime / .62);
        eye.lerp(look, -.75 * settle * (1 - z) / eye.distanceTo(look));
      }
      if (this.mode === 'yard' && this.followingKnights) {
        const t = this.royalTime;
        const lift = THREE.MathUtils.smoothstep(t, .06, 3.65);
        const weight = 1 - lift;
        // 선두 속도로 먼저 물러나고 높아지면서 집과 후속 대열을 한 화면에 넣는다.
        eye.lerp(this.riseAt.set(-7 + 2*t - this.focusX, 22 + 6*t, 21 - 14*t + this.focusY), weight);
        look.lerp(this.riseAt.set(-this.focusX, 1, 74 - 15*t + this.focusY), weight);
        fov = lerp(fov, lens(55, aspect), weight);
      }
    } else if (this.mode === 'cat') {
      const c = CAT_FRAME, nap = smooth(this.catNap), high = 1 - .9 * Math.min(.6, Math.max(0, this.pitch / .3));
      const back = lerp(lerp(c.back, c.napBack, nap), c.near, this.zoom), far = back + YARD_LOOK_FAR;
      const up = lerp(lerp(c.up, c.napUp, nap), c.nearUp, this.zoom) * high + this.catGround;
      simToWorld(tx - fx * back, ty - fy * back, eye, up);
      simToWorld(tx + fx * (far - back), ty + fy * (far - back), look, up + far * Math.tan(this.pitch));
      fov = this.rise(tx, -ty, eye, look, fov, aspect);
    } else if (this.mode === 'follow') {
      const lift = this.followH - this.aimHeight;
      const c = chaseView(this.followSpeed);
      // 합동기: 땅 가까이 바싹 붙어 넓은 화각으로 쫓는다
      const d = this.dramaNow, team = teamView(this.followSpeed);
      // 세로에서는 비스듬한 시점을 유지하면서 나선 중심을 화면 안으로 당긴다.
      const portrait = Math.max(0, 1 - aspect) * d;
      // 파괴 순간에는 진행 방향을 지킨 채 뒤로 한 걸음 물러나 파편이 뜨는 높이까지 담는다.
      const pulse = this.breakTime / .075;
      const impact = pulse < 8 ? pulse * Math.exp(1 - pulse) * this.userShake * this.shakeScale : 0;
      fov = capFov(this.fovFor(0) + this.followFovAdd + this.fovKick + team.fov * d + impact * 4 + 9 * this.lunge, aspect, MAX_ACROSS_FOLLOW);
      // 좌우로 크게 움직이는 것(달리는 집고양이)이 잘리지 않게 그 폭만큼은 물러난다.
      const minBack = this.followSpan / (.79 * Math.tan(fov * DEG * .5) * aspect);
      this.followBack = Math.max(minBack, lerp(c.back, team.back, d) + team.back * portrait * 0.5);
      const arc = this.followArc;
      const distance = this.followBack * (1 + .16 * impact) * (arc?.distance ?? 1);
      let back = distance, off = d * back * team.side / team.back;
      let up = lerp(c.up, team.up, d) + back * .055 * impact;
      let ahead = lerp(c.ahead, team.ahead, d) * (1 - .4 * impact);
      let recenter = off * ahead / back * Math.min(1, portrait * 1.8);
      let lookY = lerp(c.lookY, team.lookY, d);
      const near = this.closeness;
      if (near < 1) {
        const mid = 2.4;
        back *= near; off *= near; ahead *= near; recenter *= near;
        up = Math.max(.7, mid + (up - mid) * near);
        lookY = mid + (lookY - mid) * near;
      }
      if (this.swayNow > .001) {
        const s = (this.swing ?? 0) * this.swayNow * this.userShake * this.shakeScale;
        roll -= .13 * s; off += back * .26 * s; up += back * .07 * Math.abs(s);
      }
      if (this.asideNow > .001) {
        const turn = this.asideNow * .5, c0 = Math.cos(turn), s0 = Math.sin(turn);
        [back, off] = [back * c0 - off * s0, off * c0 + back * s0];
        ahead *= 1 - 1.15 * this.asideNow;
      }
      if (arc) {
        const k = arc.weight, slope = ahead / arc.back;
        back = lerp(back, distance * arc.back, k);
        off = lerp(off, distance * arc.side, k);
        up += distance * arc.rise * k;
        // 눈이 옆으로 돌고 위로 솟는 만큼 반대편을 바라봐 광선 머리를 화면 안에 붙잡는다.
        recenter = lerp(recenter, arc.side * slope * (aspect < 1 ? .96 : .68), k);
        lookY -= arc.rise * slope * k;
        roll = lerp(roll, arc.roll, k);
        fov += arc.kick;
      }
      simToWorld(tx - fx * back + rx * off, ty - fy * back + ry * off, eye, Math.max(up * 0.5, up + lift - back * this.climb));
      simToWorld(tx + fx * ahead - rx * recenter, ty + fy * ahead - ry * recenter, look, lookY + lift + ahead * this.climb);
      if (this.catAir !== undefined) {
        const { tall, wide, fill, side } = CAT_CHASE, tan = Math.tan(fov * DEG * .5), away = Math.max(tall / tan, wide / (tan * aspect)) / (2 * fill);
        const mid = tall * .47 + this.catAir * .8 + this.catGround;
        back = away * Math.cos(side); off = away * Math.sin(side);
        this.followBack = back;
        simToWorld(tx - fx * back + rx * off, ty - fy * back + ry * off, eye, mid + away * .26);
        // 아래의 힘 막대에 발이 가리지 않게 조금 올려 담는다
        simToWorld(tx, ty, look, mid - away * tan * .12);
      }
    } else {
      // 습격 전선과 집을 함께 담도록 가로가 긴 화면에서도 상하 시야를 유지한다.
      if (this.mode === 'shot') fov = capFov(this.shotFov, aspect, MAX_ACROSS_FOLLOW);
      else if (this.fixedVerticalFov) fov = this.fovFor(0);
      else if (this.staticFov) fov = capFov(this.fovFor(0) + this.staticFov, aspect, MAX_ACROSS_FOLLOW);
      eye.copy(this.staticEye);
      look.copy(this.staticLook);
      roll = this.mode === 'shot' ? this.shotRoll : this.staticRoll + lean * this.staticSettle;
    }
    if (this.blend < 1) {
      const t = smooth(this.blend);
      // 이전 자리는 잡을 때의 초점 기준이므로 지금 초점 기준으로 옮겨 섞는다(초점이 기술을 따라 달려가도 이전 자리는 제자리)
      // 이미 기술과 함께 달리던 신수 시점은 이전 위치에 남겨 두면 가속 순간 뒤처진다.
      const ox = this.blendWithShot ? tx : this.fromFocusX - this.focusX;
      const oz = this.blendWithShot ? -ty : -(this.fromFocusY - this.focusY);
      const oy = this.blendWithShot && this.climb ? this.followH - this.carryH : 0;
      this.look.set(this.fromLook.x + ox, this.fromLook.y + oy, this.fromLook.z + oz).lerp(look, t);
      if (this.dive) {
        // 탑뷰 → 추적. 기술을 화면 안에 먼저 붙잡고, 시선 주위의 호를 따라 고도를 낮춘다.
        const follow = (1 - Math.exp(-6 * this.blend)) * (1 - t);
        this.look.x += (tx - ox) * follow;
        this.look.z += (-ty - oz) * follow;
        const from = this.riseAt.subVectors(this.fromEye, this.fromLook);
        const to = eye.sub(look);
        const yaw = Math.atan2(from.x, from.z);
        const angle = yaw + angleDelta(yaw, Math.atan2(to.x, to.z)) * smooth(Math.min(1, this.blend * 1.45));
        const pitch = lerp(Math.atan2(from.y, Math.hypot(from.x, from.z)), Math.atan2(to.y, Math.hypot(to.x, to.z)), t);
        const length = from.length() * (to.length() / from.length()) ** t;
        const flat = length * Math.cos(pitch);
        this.eye.set(flat * Math.sin(angle), length * Math.sin(pitch), flat * Math.cos(angle)).add(this.look);
      } else {
        this.eye.set(this.fromEye.x + ox, this.fromEye.y + oy, this.fromEye.z + oz).lerp(eye, t);
      }
      this.fov = lerp(this.fromFov, fov, t);
      roll = lerp(this.fromRoll, roll, t);
    } else {
      this.eye.copy(eye);
      this.look.copy(look);
      this.fov = fov;
    }
    // 파편을 뚫고 나온 광선의 옆을 스친다. 선두 기준으로 반경과 방위각을 따로 바꿔
    // 시점이 광선 안을 관통하지 않게 하고, 매 프레임 계산한 후방 추적 궤도에 합류한다.
    if (this.mode === 'follow' && this.launchAge >= 0 && this.passTime < FLYBY_SECONDS) {
      const t = this.passTime, step = THREE.MathUtils.smoothstep, rush = this.rush;
      // 수평선을 고정한 채 한 호로 돈다. 선두가 화면을 덮기 전에 추적 거리로 이어간다.
      const turn = rush > 0 ? 1 - (1 - Math.min(1, t / FLYBY_SECONDS)) ** 2.4 : step(t, 0, FLYBY_SECONDS), settle = step(t, .34, FLYBY_SECONDS);
      const x = this.eye.x - tx, z = this.eye.z + ty;
      const rear = Math.atan2(x * rx - z * ry, z * fy - x * fx);
      // 덮쳐 오기: 앞길에 낮게 버틴 렌즈로 광선의 머리가 점점 빠르게 다가와 화면을 꽉 채운다. 거기서 한순간에 옆으로 비키며 화면이 넓어진다
      const loom = rush > 0 ? 1 - step(t, 0, .2) : 0, k = rush > 0 ? Math.min(1, this.launchAge / (rush * .8)) : 1;
      const angle = lerp(Math.PI - (rush > 0 ? .07 : .12), rear, turn);
      const near = rush > 0 ? lerp(10.5, 46 - 41 * k ** 1.2 - .6 * THREE.MathUtils.clamp(this.launchAge / rush * 5 - 4, 0, 1), loom)
        : 10.5 + 22.5 * Math.max(0, 1 - t / .49) ** 2;
      const radius = lerp(near, Math.hypot(x, z), settle);
      const ahead = -radius * Math.cos(angle), side = radius * Math.sin(angle);
      const h = this.followH - this.aimHeight;
      const up = lerp(2.32 - .7 * loom + h, this.eye.y, settle);
      const rearRay = this.v.subVectors(this.look, this.eye).normalize();
      simToWorld(tx + fx * ahead + rx * side, ty + fy * ahead + ry * side, this.eye, up);
      simToWorld(tx, ty, this.look, 3.65 + h);
      this.look.sub(this.eye).normalize().lerp(rearRay, step(t, .42, FLYBY_SECONDS)).normalize().add(this.eye);
      this.fov = lerp(lerp(lens(53, aspect), capFov(88, aspect, MAX_ACROSS_FOLLOW), rush > 0 ? step(t, 0, .16) : 0), this.fov, turn);
      roll *= settle;
    }
    this.roll = roll;
  }

  /** 줌 0..1의 세로 화각(도). tan(fov/2)를 로그 공간에서 보간해 배율이 고르게 늘어난다. */
  private fovFor(zoom01: number): number {
    const t = this.tanYard * Math.pow(this.tanZoomed / this.tanYard, zoom01);
    return (2 * Math.atan(t)) / DEG;
  }

  private apply(): void {
    const cam = this.stage.camera, fov = this.fov;
    cam.position.copy(this.eye);
    cam.lookAt(this.look);
    if (this.roll) cam.rotateZ(this.roll);
    // 바짝 붙은 연출 카메라에서는 같은 흔들림도 화면을 통째로 튀게 하므로 거리만큼 줄인다
    const close = this.mode === 'shot' ? Math.min(1, this.eye.distanceTo(this.look) / 3) : 1;
    const launch = this.mode === 'follow' && this.launchAge >= 0
      ? THREE.MathUtils.smoothstep(this.passTime, .4, FLYBY_SECONDS) : 1;
    const s = (this.trauma * this.trauma * (SHAKE_MAX + TEAM_SHAKE * this.dramaNow) + Math.max(0, this.rumble)) * this.userShake * close * launch;
    if (s > 0) {
      // 카메라의 좌우·상하 축에서만 흔든다. 렌더 프레임 수와 무관하게 같은 파형을 쓴다.
      const t = this.clock;
      cam.translateX(s * (.47 * Math.sin(47 * t) + .26 * Math.sin(79 * t)));
      cam.translateY(s * (.68 * Math.sin(61 * t) + .28 * Math.sin(37 * t)));
    }
    if (Math.abs(cam.fov - fov) > 1e-4) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
