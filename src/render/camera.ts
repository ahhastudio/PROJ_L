// 카메라 움직임: 마당 숄더뷰, 기술 추적, 습격 시점, 흔들림.
// 세계는 떠다니는 원점(focusD)을 기준으로 그려지므로 카메라는 늘 원점 가까이에 있다.
// 화면 좌표 = (x, y, -(d - focusD)).
import * as THREE from 'three';
import type { Stage } from './scene';

type Mode = 'yard' | 'follow' | 'raid';

const YARD_EYE = new THREE.Vector3(1.0, 2.7, 4.6);     // 맨 앞 검사(d 0.8) 오른쪽 어깨 뒤 위
const YARD_LOOK_DIST = 40;
const YARD_LOOK_Y = 1.1;
const YARD_MAX_YAW = 0.14;                             // aimX ±1일 때 좌우 회전(라디안)
const FOLLOW_BACK = 10;
const FOLLOW_UP = 4;
const FOLLOW_LOOK_AHEAD = 18;
const FOLLOW_LOOK_Y = 1;
const RAID_EYE = new THREE.Vector3(0, 8, 10);
const RAID_LOOK = new THREE.Vector3(0, 0, -28);
const RAID_AIM_SHIFT = 7;
const SMOOTH_RATE = 6;                                 // 1/초, 클수록 빨리 따라감
const FOLLOW_D_RATE = 9;
const SHAKE_DECAY = 2.5;
const SHAKE_MAX = 0.6;

function approach(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export class CameraRig {
  private readonly stage: Stage;
  private mode: Mode = 'yard';
  /** 세계를 그릴 기준 거리(m). World.update에 넘긴다. */
  focusD = 0;
  private targetFocusD = 0;
  private followX = 0;
  private readonly eye = new THREE.Vector3().copy(YARD_EYE);
  private readonly look = new THREE.Vector3(0, YARD_LOOK_Y, -YARD_LOOK_DIST);
  private readonly targetEye = new THREE.Vector3().copy(YARD_EYE);
  private readonly targetLook = new THREE.Vector3(0, YARD_LOOK_Y, -YARD_LOOK_DIST);
  private trauma = 0;

  constructor(stage: Stage) {
    this.stage = stage;
    this.apply();
  }

  setYard(aimX: number): void {
    this.mode = 'yard';
    this.targetFocusD = 0;
    // 길 가운데 먼 곳을 보는 방향을 aimX만큼 좌우로 돌린다(오른쪽 조준 = 오른쪽으로).
    const yaw = clamp(aimX, -1, 1) * YARD_MAX_YAW;
    const base = Math.atan2(-YARD_EYE.x, YARD_LOOK_DIST);
    const a = base + yaw;
    this.targetEye.copy(YARD_EYE);
    this.targetLook.set(
      YARD_EYE.x + Math.sin(a) * YARD_LOOK_DIST,
      YARD_LOOK_Y,
      YARD_EYE.z - Math.cos(a) * YARD_LOOK_DIST,
    );
  }

  /** 기술(d, x)의 뒤 10m, 위 4m에서 부드럽게 따라간다. */
  follow(d: number, x: number, dt: number): void {
    if (this.mode !== 'follow') {
      this.mode = 'follow';
      this.followX = this.eye.x;
    }
    this.targetFocusD = d;
    this.focusD += (d - this.focusD) * approach(FOLLOW_D_RATE, dt);
    this.followX += (x - this.followX) * approach(SMOOTH_RATE, dt);
    // 기술이 화면 좌표에서 놓일 자리: z = -(d - focusD)
    const skillZ = -(d - this.focusD);
    this.targetEye.set(this.followX, FOLLOW_UP, skillZ + FOLLOW_BACK);
    this.targetLook.set(this.followX * 0.5, FOLLOW_LOOK_Y, skillZ - FOLLOW_LOOK_AHEAD);
    const k = approach(SMOOTH_RATE * 1.5, dt);
    this.eye.lerp(this.targetEye, k);
    this.look.lerp(this.targetLook, k);
  }

  /** 습격: 마당 위에서 길 쪽을 내려다본다. aimX에 따라 시선이 좌우로 옮겨 간다. */
  setRaid(aimX: number): void {
    this.mode = 'raid';
    this.targetFocusD = 0;
    this.targetEye.copy(RAID_EYE);
    this.targetLook.set(RAID_LOOK.x + clamp(aimX, -1, 1) * RAID_AIM_SHIFT, RAID_LOOK.y, RAID_LOOK.z);
  }

  /** 고정 시점(확인용 장면 등): eye에서 look을 본다. 떠다니는 원점은 0. */
  setStatic(eye: THREE.Vector3, look: THREE.Vector3): void {
    this.mode = 'raid';
    this.targetFocusD = 0;
    this.targetEye.copy(eye);
    this.targetLook.copy(look);
  }

  /** 보간 없이 목표 자리로 바로 옮긴다(첫 프레임용). */
  snap(): void {
    this.focusD = this.targetFocusD;
    this.eye.copy(this.targetEye);
    this.look.copy(this.targetLook);
    this.apply();
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    if (this.mode !== 'follow') {
      const k = approach(SMOOTH_RATE, dt);
      this.focusD += (this.targetFocusD - this.focusD) * k;
      if (Math.abs(this.focusD - this.targetFocusD) < 1e-3) this.focusD = this.targetFocusD;
      this.eye.lerp(this.targetEye, k);
      this.look.lerp(this.targetLook, k);
    }
    this.trauma = Math.max(0, this.trauma - SHAKE_DECAY * dt);
    this.apply();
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
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
