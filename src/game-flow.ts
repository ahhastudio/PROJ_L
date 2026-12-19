// 게임 흐름의 순수한 부분(DOM·three 없음, 단위 테스트 대상):
// 고정 간격 진행기, 마당 걷기, 차지 확대와 회전 감도, 세로 조준 한계와 수평 보정,
// 그리고 모드 전이와 차지·발사를 다루는 GameFlow, 습격 시계(RaidClock), 결과 뒤 갈 곳·엔딩·집 정리 시간 규칙.
import { chargeRatio as ratioOf, resolveBearing } from './sim/aim';
import { clampToYard, normBearing } from './sim/field';
import { tickCleanup } from './sim/progress';
import type { ChargeButton } from './input';
import type { Rng } from './sim/rng';
import type { ArcherMode, Balance, PartyStats, Progress } from './sim/types';

/** 프레임 하나가 진행시키는 실제 경과의 상한(초). 탭을 숨겼다 돌아와도 한 번에 튀지 않는다. */
export const MAX_FRAME_DT = 0.25;
/** 용사 몸이 울타리·집 벽에 박히지 않게 두는 여유(m). render의 Party와 같은 값. */
export const HERO_MARGIN = 0.7;
/** 자동 발사까지 마당에서 가만히 있는 시간(초). */
import { AUTO_FIRE_DELAY, AUTO_FIRE_RATIO } from './sim/stats';
export { AUTO_FIRE_DELAY };
/** 자동 발사의 힘(직접 끝까지 충전하면 1). */
export { AUTO_FIRE_RATIO };

/**
 * 고정 간격 진행기: 실제 경과(프레임당 MAX_FRAME_DT까지) × 배속을 쌓아 step초 단계 몇 번을 돌릴지 정한다.
 * 한 프레임에 maxSteps를 넘으면 넘친 몫은 버린다(느린 기기에서 밀린 단계가 다음 프레임에 몰려 멈추지 않게).
 */
export class FixedStepper {
  private acc = 0;

  /** 다음 고정 단계까지 쌓인 시간. 느린 재생에서 화면 위치를 이어 그리는 데만 쓴다. */
  get remainder(): number { return this.acc; }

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

  /** 다음 단계까지 지난 몫(0~1). 화면은 직전 두 단계 사이를 이만큼 이어 그린다. */
  get alpha(): number {
    return Math.min(1, this.acc / this.step);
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

/** 세로 조준(카메라이자 발사 높낮이의 바탕, 라디안, 위 +)을 balance camera의 한계 [-pitchDownDeg, +pitchUpDeg]로. */
export function clampPitch(pitch: number, cam: { pitchUpDeg: number; pitchDownDeg: number }): number {
  if (!Number.isFinite(pitch)) return 0;
  return Math.min(cam.pitchUpDeg * DEG, Math.max(-cam.pitchDownDeg * DEG, pitch));
}

/** 조준선 상태: 수평으로 고정됨 / 땅에 박힘 / 하늘로 날아감. */
export type AimState = 'level' | 'ground' | 'sky';

type LevelBand = { levelUpDeg: number; levelDownDeg: number };

/**
 * 수평 보정: 세로 조준이 아래 levelDownDeg ~ 위 levelUpDeg 띠 안이면 정확히 수평(0)으로 쏜다.
 * 띠 밖(땅이나 하늘을 대놓고 겨눔)만 실제 높낮이로 나가 땅·하늘에서 끝난다. sim은 받은 높낮이를 그대로 쓴다.
 */
export function firedPitch(aimPitch: number, cam: LevelBand): number {
  if (!Number.isFinite(aimPitch)) return 0;
  return aimState(aimPitch, cam) === 'level' ? 0 : aimPitch;
}

/** 세로 조준의 상태(조준점 표시용). firedPitch와 같은 띠. */
export function aimState(aimPitch: number, cam: LevelBand): AimState {
  if (!Number.isFinite(aimPitch)) return 'level';
  if (aimPitch < -cam.levelDownDeg * DEG) return 'ground';
  if (aimPitch > cam.levelUpDeg * DEG) return 'sky';
  return 'level';
}

export type GameMode = 'yard' | 'run' | 'result' | 'tree' | 'raid' | 'ending';
/** 마당 백뷰가 파티를 붙잡고 있어 가리는 것을 흐리게 할 때: 마당·습격, 그리고 판의 공격 박자. */
export function yardViewHeld(mode: GameMode, beatHoldsYard: boolean): boolean {
  return mode === 'yard' || mode === 'raid' || (mode === 'run' && beatHoldsYard);
}

/** 차지 조준 안내선을 보일 때: 마당·습격에서 차지 중. */
export function aimGuideOn(mode: GameMode, charging: boolean): boolean {
  return charging && (mode === 'yard' || mode === 'raid');
}

/** 직업 칸 두 번 누르기: windowSeconds 안에 같은 칸을 다시 누르면 'double'. now는 실제 시간(초). */
export class DoubleTap {
  private slot = -1;
  private at = 0;

  constructor(private readonly windowSeconds: number) {}

  clear(): void { this.slot = -1; }

  press(slot: number, now: number): 'single' | 'double' {
    if (slot === this.slot && now - this.at <= this.windowSeconds) {
      this.slot = -1;
      return 'double';
    }
    this.slot = slot;
    this.at = now;
    return 'single';
  }
}

/** 지금 주인공을 바꿀 수 있나: 마당이나 습격 싸움 중이고, 차지 중이 아니다. */
export function mainSwitchAllowed(mode: GameMode, charging: boolean, raidFighting: boolean): boolean {
  return !charging && (mode === 'yard' || (mode === 'raid' && raidFighting));
}

/** 끝난 것: 판 / 습격. */
/**
 * 궁수가 직접 쏠 때의 타입: 왼쪽 클릭 Pierce, 오른쪽 클릭 Multishot(Spread Quiver를 샀을 때만, 아니면 왼쪽과 같다).
 * 스페이스·터치(button null)와 두 타입이 합쳐진 뒤에는 마지막으로 쓴 타입 그대로.
 */
export function shotMode(button: ChargeButton | null, stats: PartyStats, multishot: boolean): ArcherMode {
  if (button === null || stats.archer.merged) return stats.archer.mode;
  return button === 'right' && multishot ? 'multi' : 'pierce';
}

export type ResultKind = 'run' | 'raid';

/** 판·습격이 끝난 뒤 갈 곳: 판이고 습격 준비가 됐으면(raidReady) 습격, 아니면 바로 마당. 습격 뒤에는 늘 마당. */
export function afterResult(kind: ResultKind, raidReady: boolean): 'raid' | 'yard' {
  return kind === 'run' && raidReady ? 'raid' : 'yard';
}

/** 엔딩은 이번 판에 마왕을 쓰러뜨렸고, 그 전에는 쓰러뜨린 적이 없을 때 한 번만. */
export function endingDue(demonLordKilled: boolean, defeatedBefore: boolean): boolean {
  return demonLordKilled && !defeatedBefore;
}

export type RaidPhase = 'overview' | 'place' | 'warn' | 'fight' | 'linger' | 'done';

/** 습격의 공격: 방향만 정하면 차지 시간마다 알아서 가득 찬 한 발을 쏜다. 동료를 고르는 동안(마지막 고름 뒤 holdSeconds)은 기다린다. */
export class RaidAttack {
  private elapsed = 0;
  private hold = 0;
  private interval = 1;

  constructor(private readonly holdSeconds: number) {}

  /** 다음 발까지 얼마나 찼나(0..1). */
  get ratio(): number { return Math.min(1, this.elapsed / this.interval); }
  get secondsToShot(): number { return Math.max(this.hold, this.interval - this.elapsed); }

  /** 한 프레임. picked: 이번 프레임에 동료를 골랐다. 쏠 때가 됐으면 true. */
  update(dt: number, interval: number, picked: boolean): boolean {
    this.interval = Math.max(0.1, interval);
    this.elapsed = Math.min(this.interval, this.elapsed + dt);
    this.hold = picked ? this.holdSeconds : Math.max(0, this.hold - dt);
    if (this.hold > 0 || this.elapsed < this.interval - 1e-9) return false;
    this.elapsed = 0;
    return true;
  }

  reset(): void { this.elapsed = this.hold = 0; }
}

/**
 * 습격의 단계(실제 시간): 전장 확인(ready로 배치 시점까지 이동) → 동료 배치(placeSeconds, 0이면 없음; ready()로 일찍 끝낸다) → 경고(warnSeconds, 몬스터는 아직 서 있다) → 싸움(sim이 돈다, 쏠 수 있다)
 * → sim 결과가 나면 잠깐 머문다(lingerSeconds, 마지막 처치·들이닥침을 보여 준다) → 끝(결과 패널).
 */
export class RaidClock {
  phase: RaidPhase;
  private t = 0;

  private deploying = false;

  constructor(private readonly warnSeconds: number, private readonly lingerSeconds: number,
    private readonly placeSeconds = 0, private readonly approachSeconds = 0) {
    this.phase = approachSeconds > 0 ? 'overview' : placeSeconds > 0 ? 'place' : warnSeconds > 0 ? 'warn' : 'fight';
  }

  /** 전장 전경에서 배치 시점까지의 카메라 보간값. */
  get overview(): number {
    if (this.phase !== 'overview') return 0;
    const k = this.t / this.approachSeconds;
    return 1 - k*k*(3-2*k);
  }

  /** 배치에 남은 시간(초). */
  get placeLeft(): number { return this.phase === 'place' ? Math.max(0, this.placeSeconds - this.t) : 0; }

  ready(): void {
    if (this.phase === 'overview') this.deploying = true;
    else if (this.phase === 'place') this.t = this.placeSeconds;
  }

  get fighting(): boolean { return this.phase === 'fight'; }

  /** 한 프레임. 이번 프레임에 들어선 단계를 돌려준다(그대로면 null). */
  update(dt: number, outcome: 'ongoing' | 'success' | 'fail'): RaidPhase | null {
    if (this.phase === 'done' || (this.phase === 'overview' && !this.deploying)) return null;
    this.t += Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (this.phase === 'overview') return this.t >= this.approachSeconds ? this.enter(this.placeSeconds > 0 ? 'place' : 'warn') : null;
    if (this.phase === 'place') return this.t >= this.placeSeconds ? this.enter('warn') : null;
    if (this.phase === 'warn') return this.t >= this.warnSeconds ? this.enter('fight') : null;
    if (this.phase === 'fight') return outcome === 'ongoing' ? null : this.enter('linger');
    return this.t >= this.lingerSeconds ? this.enter('done') : null;
  }

  private enter(phase: RaidPhase): RaidPhase {
    this.phase = phase;
    this.t = 0;
    return phase;
  }
}

/**
 * 집 정리 시간을 실제 시간 dt만큼 흘린다(sim의 tickCleanup). ended: 이번에 끝났다(파티 복귀),
 * save: 저장할 때(화면의 남은 초가 바뀌었거나 끝났다 — 매 프레임 쓰지 않게).
 */
export function stepCleanup(p: Progress, dt: number): { ended: boolean; save: boolean } {
  const before = p.cleanup.remaining;
  if (!(before > 0)) return { ended: false, save: false };
  tickCleanup(p, dt);
  const after = p.cleanup.remaining;
  const ended = after <= 0;
  return { ended, save: ended || Math.ceil(after) !== Math.ceil(before) };
}

/** 발사 입력(InputState의 일부). */
export interface FireEdges { charging: boolean; firePressed: boolean; fireReleased: boolean; fireCancelled: boolean; }
/** 플레이어가 이번 프레임에 무언가 했는가(걷기·돌기·조준·발사·직업 칸). 한동안 아니면 용사들도 논다. */
export function playerActive(s: FireEdges & { moveX: number; moveY: number; turn: number; pitch: number; slots: readonly number[] }): boolean {
  return s.charging || s.firePressed || s.fireReleased || s.moveX !== 0 || s.moveY !== 0 || s.turn !== 0 || s.pitch !== 0 || s.slots.length > 0;
}
/** 차지 능력치(PartyStats의 일부). */
export interface ChargeTuning { chargeTime: number; sway: number; }
/** 마당에서 나가는 한 발: 흔들림이 반영된 방위, 수평 보정을 거친 높낮이(흔들림 없음), 차지 비율. */
export interface Shot { bearing: number; chargeRatio: number; pitch: number; /** 자동 발사(카메라는 마당에 머문다) */ auto?: boolean; }

/**
 * 모드 전이(yard → run → result → (raid → result →) tree → yard, run → ending → yard, yard ↔ tree)와
 * 마당(그리고 습격)의 차지·발사.
 * 흔들림 위상은 차지를 시작할 때 씨앗 난수로 정해 매번 다르게 흔들리되 재현 가능하다.
 */
export class GameFlow {
  mode: GameMode = 'yard';
  private holding = false;
  private elapsed = 0;
  private phase = 0;
  private idle = 0;
  autoProgress(delay = AUTO_FIRE_DELAY): number {
    return Math.min(1, this.idle / Math.max(.001, delay));
  }
  /** 디버그·스크린샷: 차지 경과를 이 값(초)에 붙잡는다(null이면 평소대로 흐른다) */
  private pinned: number | null = null;

  constructor(private readonly balance: Balance, private readonly rng: Rng) {}

  get charging(): boolean { return this.holding; }

  /** 지금 차지 비율(차지 중이 아니면 0). */
  chargeRatio(t: ChargeTuning): number {
    return this.holding ? ratioOf(this.elapsed, t.chargeTime) : 0;
  }

  /**
   * 화면이 보는 방위: 차지 중이면 조준에 흔들림을 더한다(그대로 발사 방위가 된다).
   * 흔들림 크기는 balance.swayAngleScale(이전 값의 40%)로, 어느 차지에서나 이전의 40%다.
   */
  viewBearing(aim: number, t: ChargeTuning): number {
    if (!this.holding) return aim;
    return resolveBearing(aim, this.elapsed + this.phase, this.chargeRatio(t), t.sway, this.balance);
  }

  /**
   * 마당 한 프레임의 발사 입력. 떼기는 지금 차지로 발사(차지 전이면 최소 위력), 취소는 차지를 버린다.
   * 그다음 누르고 있는데 차지 중이 아니면 새 차지를 시작한다. 신호 없이 입력이 차지를 놓았으면 풀어 갇히지 않는다.
   * active: 이번 프레임에 걷거나 돌았는지(자동 발사 대기를 다시 센다).
   * pitch: 세로 조준(라디안, 위 +). 발사 높낮이는 firedPitch(수평 보정)이고 흔들림이 없어 떼는 순간과 상관없다.
   */
  yardFrame(s: FireEdges, dt: number, aim: number, t: ChargeTuning, autoFire: boolean, active: boolean, pitch = 0, autoDelay = AUTO_FIRE_DELAY, autoRatio = AUTO_FIRE_RATIO): Shot | null {
    if (this.mode !== 'yard' && this.mode !== 'raid') return null;
    if (this.holding) this.elapsed = this.pinned ?? this.elapsed + dt;
    if (s.fireReleased) {
      if (!this.holding) this.startCharge();
      const shot = { bearing: this.viewBearing(aim, t), chargeRatio: this.chargeRatio(t), pitch: firedPitch(pitch, this.balance.camera) };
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
    if (this.idle < autoDelay) return null;
    this.idle = 0;
    return { bearing: normBearing(aim), chargeRatio: autoRatio, pitch: firedPitch(pitch, this.balance.camera), auto: true };
  }

  /** 디버그·스크린샷: 차지 중 경과를 seconds에 붙잡는다(null이면 풀기). 입력 처리는 그대로다. */
  pinCharge(seconds: number | null): void {
    this.pinned = seconds === null || !Number.isFinite(seconds) ? null : Math.max(0, seconds);
  }

  resetCharge(): void {
    this.holding = false;
    this.elapsed = 0;
  }

  /** 마당 → 판. */
  launch(): boolean { return this.go('yard', 'run'); }
  /** 판 → 결과(처음 마왕을 쓰러뜨렸으면 엔딩). */
  finishRun(ending = false): boolean { return this.go('run', ending ? 'ending' : 'result'); }
  /** 결과 → 마당 또는 습격(afterResult가 정한다). */
  closeResult(next: 'raid' | 'yard' | 'tree' = 'yard'): boolean { return this.go('result', next); }
  /** 습격 → 결과. */
  finishRaid(): boolean { return this.go('raid', 'result'); }
  /** 엔딩 → 마당(계속하기). */
  closeEnding(): boolean { return this.go('ending', 'yard'); }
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
