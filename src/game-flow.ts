// 게임 흐름의 순수한 부분(DOM·three 없음, 단위 테스트 대상):
// 고정 간격 진행기, 마당 걷기, 차지 확대와 회전 감도, 세로 조준 한계, 차지 흔들림 확대 보정,
// 그리고 모드 전이와 차지·발사를 다루는 GameFlow.
import { chargeRatio as ratioOf, swayOffset } from './sim/aim';
import { clampToYard, normBearing } from './sim/field';
import type { Rng } from './sim/rng';
import type { Balance } from './sim/types';

/** 프레임 하나가 진행시키는 실제 경과의 상한(초). 탭을 숨겼다 돌아와도 한 번에 튀지 않는다. */
export const MAX_FRAME_DT = 0.25;
/** 용사 몸이 울타리·집 벽에 박히지 않게 두는 여유(m). render의 Party와 같은 값. */
export const HERO_MARGIN = 0.7;
/** 자동 발사까지 마당에서 가만히 있는 시간(초). */
export const AUTO_FIRE_DELAY = 2;

/**
 * 고정 간격 진행기: 실제 경과(프레임당 MAX_FRAME_DT까지) × 배속을 쌓아 step초 단계 몇 번을 돌릴지 정한다.
 * 한 프레임에 maxSteps를 넘으면 넘친 몫은 버린다(느린 기기에서 밀린 단계가 다음 프레임에 몰려 멈추지 않게).
 */
export class FixedStepper {
  private acc = 0;

  constructor(readonly step: number, readonly maxSteps: number) {}

  advance(realDt: number, scale = 1): number {
    const dt = Number.isFinite(realDt) && realDt > 0 ? Math.min(realDt, MAX_FRAME_DT) : 0;
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    this.acc += dt * s;
    let n = Math.floor(this.acc / this.step + 1e-6);
    if (n > this.maxSteps) {
      n = this.maxSteps;
      this.acc = 0;
    } else {
      this.acc = Math.max(0, this.acc - n * this.step);
    }
    return n;
  }

  reset(): void {
    this.acc = 0;
  }
}

/** 마당 시작 자리: 북쪽 문 바로 안, 정북을 본다. */
export function startPose(b: Balance): { wx: number; wy: number; bearing: number } {
  return { wx: 0, wy: b.yardRadius - 2.5, bearing: 0 };
}

/** 용사 자리를 마당 안(울타리·집에서 HERO_MARGIN 떨어진 곳)으로. */
export function clampHero(wx: number, wy: number, b: Balance): { wx: number; wy: number } {
  return clampToYard(wx, wy, { ...b, yardRadius: b.yardRadius - HERO_MARGIN, houseRadius: b.houseRadius + HERO_MARGIN });
}

/** 카메라 방위 기준 이동(moveX 오른쪽 +, moveY 앞 +, 길이 ≤ 1)을 speed(m/s)로 dt초. 결과는 마당 안으로 가둔다. */
export function walkStep(
  wx: number, wy: number, bearing: number, moveX: number, moveY: number, speed: number, dt: number, b: Balance,
): { wx: number; wy: number } {
  const s = Math.sin(bearing), c = Math.cos(bearing);
  const k = speed * dt;
  // 앞 = (sin b, cos b), 오른쪽 = (cos b, -sin b)
  return clampHero(wx + (moveY * s + moveX * c) * k, wy + (moveY * c - moveX * s) * k, b);
}

const DEG = Math.PI / 180;

/** 확대 zoom01일 때의 회전 감도 배율 = tan(지금 화각/2) / tan(기본 화각/2). CameraRig의 화각 보간과 같은 식. */
export function zoomSensitivity(zoom01: number, cam: { fovYard: number; fovZoomed: number }): number {
  const z = Math.min(1, Math.max(0, Number.isFinite(zoom01) ? zoom01 : 0));
  return (Math.tan((cam.fovZoomed * DEG) / 2) / Math.tan((cam.fovYard * DEG) / 2)) ** z;
}

/** 차지 비율 → 확대(처음에 빨리 다가가고 끝에서 천천히). */
export function chargeZoom(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  if (ratio >= 1) return 1;
  return 1 - (1 - ratio) * (1 - ratio);
}

/** 세로 조준(카메라 높낮이, 라디안, 위 +)을 balance camera의 한계 [-pitchDownDeg, +pitchUpDeg]로. 화면만 바뀐다. */
export function clampPitch(pitch: number, cam: { pitchUpDeg: number; pitchDownDeg: number }): number {
  if (!Number.isFinite(pitch)) return 0;
  return Math.min(cam.pitchUpDeg * DEG, Math.max(-cam.pitchDownDeg * DEG, pitch));
}

/**
 * 차지 흔들림의 확대 보정(세계 흔들림 = swayOffset × swayAngleScale × 이 값).
 * 화면에서 보이는 흔들림이 화각이 좁아진다고 커지지 않도록 지금 확대의 회전 감도에 비례시키고,
 * 만충(확대 1)에서 1이 되게 맞춘다(그때는 sim resolveBearing과 같다). 세계 흔들림이 만충 크기를 넘지 않게
 * 1/ratio로 자른다(swayOffset이 이미 ratio를 곱하므로 ratio × 보정 ≤ 1).
 */
export function swayZoomGain(ratio: number, cam: { fovYard: number; fovZoomed: number }): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  const r = Math.min(1, ratio);
  const g = zoomSensitivity(chargeZoom(r), cam) / zoomSensitivity(1, cam);
  return Math.min(g, 1 / r);
}

export type GameMode = 'yard' | 'run' | 'result' | 'tree';

/** 발사 입력(InputState의 일부). */
export interface FireEdges { charging: boolean; firePressed: boolean; fireReleased: boolean; fireCancelled: boolean; }
/** 차지 능력치(PartyStats의 일부). */
export interface ChargeTuning { chargeTime: number; sway: number; }
/** 마당에서 나가는 한 발: 흔들림이 반영된 방위·높낮이와 차지 비율. */
export interface Shot { bearing: number; chargeRatio: number; pitch: number; }

/** 높낮이 흔들림이 방위 흔들림과 따로 놀도록 위상을 띄운다(초). */
const PITCH_SWAY_PHASE = 3.7;

/**
 * 모드 전이(yard → run → result → yard, yard ↔ tree)와 마당의 차지·발사.
 * 흔들림 위상은 차지를 시작할 때 씨앗 난수로 정해 매번 다르게 흔들리되 재현 가능하다.
 */
export class GameFlow {
  mode: GameMode = 'yard';
  private holding = false;
  private elapsed = 0;
  private phase = 0;
  private idle = 0;

  constructor(private readonly balance: Balance, private readonly rng: Rng) {}

  get charging(): boolean { return this.holding; }

  /** 지금 차지 비율(차지 중이 아니면 0). */
  chargeRatio(t: ChargeTuning): number {
    return this.holding ? ratioOf(this.elapsed, t.chargeTime) : 0;
  }

  /** 화면이 보는 방위: 차지 중이면 조준에 흔들림(확대 보정 포함)을 더한다(그대로 발사 방위가 된다). */
  viewBearing(aim: number, t: ChargeTuning): number {
    if (!this.holding) return aim;
    const r = this.chargeRatio(t);
    const b = this.balance;
    return normBearing(aim + swayOffset(this.elapsed + this.phase, r, t.sway) * b.swayAngleScale * swayZoomGain(r, b.camera));
  }

  /** 화면이 보는(그대로 발사되는) 높낮이: 차지 중이면 세로 조준에 작은 흔들림(방위 흔들림 × swayPitchScale)을 더한다. */
  viewPitch(pitch: number, t: ChargeTuning): number {
    if (!this.holding) return pitch;
    const r = this.chargeRatio(t);
    const b = this.balance;
    return pitch + swayOffset(this.elapsed + this.phase + PITCH_SWAY_PHASE, r, t.sway) * b.swayAngleScale * b.swayPitchScale * swayZoomGain(r, b.camera);
  }

  /**
   * 마당 한 프레임의 발사 입력. 떼기는 지금 차지로 발사(차지 전이면 최소 위력), 취소는 차지를 버린다.
   * 그다음 누르고 있는데 차지 중이 아니면 새 차지를 시작한다. 신호 없이 입력이 차지를 놓았으면 풀어 갇히지 않는다.
   * active: 이번 프레임에 걷거나 돌았는지(자동 발사 대기를 다시 센다). pitch: 세로 조준(라디안, 위 +).
   */
  yardFrame(s: FireEdges, dt: number, aim: number, t: ChargeTuning, autoFire: boolean, active: boolean, pitch = 0): Shot | null {
    if (this.mode !== 'yard') return null;
    if (this.holding) this.elapsed += dt;
    if (s.fireReleased) {
      if (!this.holding) this.startCharge();
      const shot = { bearing: this.viewBearing(aim, t), chargeRatio: this.chargeRatio(t), pitch: this.viewPitch(pitch, t) };
      this.resetCharge();
      return shot;
    }
    if (s.fireCancelled) this.resetCharge();
    if (s.charging && !this.holding) this.startCharge();
    else if (!s.charging && this.holding) this.resetCharge();

    if (this.holding || active || !autoFire) {
      this.idle = 0;
      return null;
    }
    this.idle += dt;
    if (this.idle < AUTO_FIRE_DELAY) return null;
    this.idle = 0;
    return { bearing: normBearing(aim), chargeRatio: 1, pitch };
  }

  resetCharge(): void {
    this.holding = false;
    this.elapsed = 0;
  }

  /** 마당 → 판. */
  launch(): boolean { return this.go('yard', 'run'); }
  /** 판 → 결과. */
  finishRun(): boolean { return this.go('run', 'result'); }
  /** 결과 → 마당. */
  closeResult(): boolean { return this.go('result', 'yard'); }
  /** 마당 → 스킬트리. */
  openTree(): boolean { return this.go('yard', 'tree'); }
  /** 스킬트리 → 마당. */
  closeTree(): boolean { return this.go('tree', 'yard'); }

  private startCharge(): void {
    this.holding = true;
    this.elapsed = 0;
    this.phase = this.rng.range(0, 10);
  }

  private go(from: GameMode, to: GameMode): boolean {
    if (this.mode !== from) return false;
    this.mode = to;
    this.resetCharge();
    this.idle = 0;
    return true;
  }
}
