import { describe, expect, it } from 'vitest';
import {
  FixedStepper, GameFlow, MAX_FRAME_DT, chargeZoom, clampPitch, startPose, swayZoomGain, walkStep, zoomSensitivity,
  type FireEdges,
} from '../../src/game-flow';
import { GAME_DATA } from '../../src/sim/data';
import { Rng } from '../../src/sim/rng';

const B = GAME_DATA.balance;
const DEG = Math.PI / 180;
const IDLE: FireEdges = { charging: false, firePressed: false, fireReleased: false, fireCancelled: false };
const HOLD: FireEdges = { ...IDLE, charging: true };
const PRESS: FireEdges = { ...IDLE, charging: true, firePressed: true };
const RELEASE: FireEdges = { ...IDLE, fireReleased: true };
const TAP: FireEdges = { ...IDLE, firePressed: true, fireReleased: true };
const CANCEL: FireEdges = { ...IDLE, fireCancelled: true };
const TUNE = { chargeTime: 1.5, sway: 0 };
const SWAY = { chargeTime: 1.5, sway: 0.35 };

describe('FixedStepper', () => {
  it('1/simHz씩 쌓아 정수 단계를 돌려주고 나머지는 다음 프레임으로 넘긴다', () => {
    const s = new FixedStepper(1 / 60, 1000);
    expect(s.advance(1 / 60)).toBe(1);
    expect(s.advance(0.5 / 60)).toBe(0);
    expect(s.advance(0.5 / 60)).toBe(1);
    let total = 0;
    for (let i = 0; i < 600; i++) total += s.advance(1 / 60);
    expect(total).toBe(600);
  });

  it('실제 경과는 프레임당 0.25초로 자른다(탭을 숨겼다 돌아온 긴 프레임)', () => {
    const s = new FixedStepper(1 / 60, 1000);
    expect(MAX_FRAME_DT).toBe(0.25);
    expect(s.advance(30)).toBe(15);
  });

  it('배속은 자른 실제 경과에 곱한다', () => {
    const s = new FixedStepper(1 / 60, 1000);
    expect(s.advance(0.1, 4)).toBe(24);
    expect(s.advance(10, 4)).toBe(60);
  });

  it('한 프레임 단계 수는 상한을 넘지 않고, 넘친 몫은 버려 다음 프레임에 몰리지 않는다', () => {
    const s = new FixedStepper(1 / 60, 50);
    expect(s.advance(0.25, 100)).toBe(50);
    expect(s.advance(1 / 60, 1)).toBe(1);
  });

  it('NaN·음수·무한 경과와 이상한 배속은 진행시키지 않거나 1배로 본다', () => {
    const s = new FixedStepper(1 / 60, 1000);
    expect(s.advance(Number.NaN)).toBe(0);
    expect(s.advance(-1)).toBe(0);
    expect(s.advance(Infinity)).toBe(0);
    expect(s.advance(0.1, Number.NaN)).toBe(6);
    expect(s.advance(0.1, -3)).toBe(6);
  });

  it('reset은 쌓인 몫을 비운다', () => {
    const s = new FixedStepper(1 / 60, 1000);
    s.advance(0.9 / 60);
    s.reset();
    expect(s.advance(0.5 / 60)).toBe(0);
  });
});

describe('walkStep (마당 걷기, 카메라 방위 기준)', () => {
  it('방위 0에서 앞(+moveY)은 북쪽, 오른쪽(+moveX)은 동쪽', () => {
    const f = walkStep(0, 8, 0, 0, 1, 5, 0.2, B);
    expect(f.wx).toBeCloseTo(0);
    expect(f.wy).toBeCloseTo(9);
    const r = walkStep(0, 8, 0, 1, 0, 5, 0.2, B);
    expect(r.wx).toBeCloseTo(1);
    expect(r.wy).toBeCloseTo(8);
  });

  it('동쪽(90°)을 보면 앞이 동쪽, 오른쪽이 남쪽', () => {
    const f = walkStep(8, 0, 90 * DEG, 0, 1, 5, 0.2, B);
    expect(f.wx).toBeCloseTo(9);
    expect(f.wy).toBeCloseTo(0);
    const r = walkStep(8, 0, 90 * DEG, 1, 0, 5, 0.2, B);
    expect(r.wx).toBeCloseTo(8);
    expect(r.wy).toBeCloseTo(-1);
  });

  it('울타리 밖으로, 집 안으로 들어가지 못한다(용사 몸 여유만큼 안쪽)', () => {
    const out = walkStep(0, 12, 0, 0, 1, 5, 10, B);
    expect(Math.hypot(out.wx, out.wy)).toBeLessThanOrEqual(B.yardRadius - 0.7 + 1e-9);
    const inHouse = walkStep(0, 8, 0, 0, -1, 5, 2, B);
    expect(Math.hypot(inHouse.wx, inHouse.wy)).toBeGreaterThanOrEqual(B.houseRadius + 0.7 - 1e-9);
  });

  it('입력이 없으면 제자리', () => {
    const p = walkStep(3, 9, 1, 0, 0, 5, 0.1, B);
    expect(p.wx).toBeCloseTo(3);
    expect(p.wy).toBeCloseTo(9);
  });

  it('시작 자리는 북쪽 문 바로 안, 정북을 본다', () => {
    const s = startPose(B);
    expect(s.wx).toBe(0);
    expect(s.wy).toBeGreaterThan(B.houseRadius + 1);
    expect(s.wy).toBeLessThan(B.yardRadius - 0.7);
    expect(s.bearing).toBe(0);
  });
});

describe('확대와 회전 감도', () => {
  it('zoomSensitivity는 확대 0에서 1, 1에서 tan(최대 확대/2)/tan(기본/2), 그 사이는 줄어든다', () => {
    const c = B.camera;
    expect(zoomSensitivity(0, c)).toBeCloseTo(1);
    const full = Math.tan((c.fovZoomed * DEG) / 2) / Math.tan((c.fovYard * DEG) / 2);
    expect(zoomSensitivity(1, c)).toBeCloseTo(full);
    expect(zoomSensitivity(0.5, c)).toBeLessThan(1);
    expect(zoomSensitivity(0.5, c)).toBeGreaterThan(full);
  });

  it('chargeZoom은 0→0, 1→1, 단조 증가하고 범위를 벗어나지 않는다', () => {
    expect(chargeZoom(0)).toBe(0);
    expect(chargeZoom(1)).toBe(1);
    expect(chargeZoom(0.5)).toBeGreaterThan(0.5);   // 처음에 빨리 확대
    expect(chargeZoom(2)).toBe(1);
    expect(chargeZoom(Number.NaN)).toBe(0);
  });
});

describe('GameFlow 차지·발사', () => {
  const flow = () => new GameFlow(B, new Rng(7));

  it('짧게 누르고 바로 떼면(같은 프레임) 최소 위력으로 발사', () => {
    const f = flow();
    const shot = f.yardFrame(TAP, 1 / 60, 30 * DEG, TUNE, false, false);
    expect(shot).not.toBeNull();
    expect(shot!.chargeRatio).toBe(0);
    expect(shot!.bearing).toBeCloseTo(30 * DEG);
    expect(f.charging).toBe(false);
  });

  it('누르고 있으면 차지가 차고, 1.5초 뒤 떼면 만충으로 발사', () => {
    const f = flow();
    expect(f.yardFrame(PRESS, 1 / 60, 0, TUNE, false, false)).toBeNull();
    expect(f.charging).toBe(true);
    for (let i = 0; i < 45; i++) expect(f.yardFrame(HOLD, 1 / 60, 0, TUNE, false, false)).toBeNull();
    expect(f.chargeRatio(TUNE)).toBeGreaterThan(0.4);
    expect(f.chargeRatio(TUNE)).toBeLessThan(0.6);
    for (let i = 0; i < 60; i++) f.yardFrame(HOLD, 1 / 60, 0, TUNE, false, false);
    expect(f.chargeRatio(TUNE)).toBe(1);
    const shot = f.yardFrame(RELEASE, 1 / 60, 0, TUNE, false, false);
    expect(shot!.chargeRatio).toBe(1);
    expect(f.chargeRatio(TUNE)).toBe(0);
  });

  it('취소(창 포커스 잃음 등)면 발사 없이 차지가 0으로', () => {
    const f = flow();
    f.yardFrame(PRESS, 0.5, 0, TUNE, false, false);
    f.yardFrame(HOLD, 0.5, 0, TUNE, false, false);
    expect(f.yardFrame(CANCEL, 1 / 60, 0, TUNE, false, false)).toBeNull();
    expect(f.charging).toBe(false);
    expect(f.chargeRatio(TUNE)).toBe(0);
  });

  it('떼기·취소 신호 없이 입력이 차지를 놓으면 차지에 갇히지 않고 풀린다', () => {
    const f = flow();
    f.yardFrame(PRESS, 0.2, 0, TUNE, false, false);
    expect(f.yardFrame(IDLE, 0.2, 0, TUNE, false, false)).toBeNull();
    expect(f.charging).toBe(false);
    expect(f.chargeRatio(TUNE)).toBe(0);
  });

  it('취소와 새 누름이 같은 프레임이면 새 차지가 시작된다', () => {
    const f = flow();
    f.yardFrame(PRESS, 0.2, 0, TUNE, false, false);
    f.yardFrame({ ...IDLE, charging: true, firePressed: true, fireCancelled: true }, 0.2, 0, TUNE, false, false);
    expect(f.charging).toBe(true);
    expect(f.chargeRatio(TUNE)).toBeLessThan(0.01);
  });

  it('흔들림: 차지할수록 화면·발사 방위가 조준에서 흔들리고, 같은 씨앗이면 같은 결과', () => {
    const run = (seed: number) => {
      const f = new GameFlow(B, new Rng(seed));
      f.yardFrame(PRESS, 1 / 60, 0, SWAY, false, false);
      const seen: number[] = [];
      for (let i = 0; i < 90; i++) { f.yardFrame(HOLD, 1 / 60, 0, SWAY, false, false); seen.push(f.viewBearing(0, SWAY)); }
      return { seen, shot: f.yardFrame(RELEASE, 1 / 60, 0, SWAY, false, false)! };
    };
    const a = run(3), b = run(3);
    expect(a.shot.bearing).toBe(b.shot.bearing);
    expect(a.seen.some((v) => Math.abs(Math.atan2(Math.sin(v), Math.cos(v))) > 0.005)).toBe(true);
    const maxSway = B.swayAngleScale * SWAY.sway;
    for (const v of a.seen) expect(Math.abs(Math.atan2(Math.sin(v), Math.cos(v)))).toBeLessThanOrEqual(maxSway + 1e-9);
    // 발사 방위는 마지막으로 보이던 방위와 같다(보이는 대로 나간다)
    expect(a.shot.bearing).toBeCloseTo(a.seen[a.seen.length - 1], 2);
  });

  it('흔들림이 0이면 발사 방위는 조준 그대로이고, 차지 중이 아니면 보이는 방위도 조준 그대로', () => {
    const f = flow();
    expect(f.viewBearing(1.2, SWAY)).toBe(1.2);
    f.yardFrame(PRESS, 0.5, 1.2, TUNE, false, false);
    f.yardFrame(HOLD, 0.5, 1.2, TUNE, false, false);
    expect(f.yardFrame(RELEASE, 0.1, 1.2, TUNE, false, false)!.bearing).toBeCloseTo(1.2);
  });

  it('자동 발사: 켜져 있으면 마당에서 2초 가만히 있을 때 만충으로 쏘고, 움직이면 다시 센다', () => {
    const f = flow();
    for (let i = 0; i < 10; i++) expect(f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, false)).toBeNull();
    expect(f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, true)).toBeNull();   // 움직임 → 다시 센다
    for (let i = 0; i < 13; i++) expect(f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, false)).toBeNull();
    const shot = f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, false);
    expect(shot!.bearing).toBeCloseTo(0.4, 9);
    expect(shot!.chargeRatio).toBe(1);
  });

  it('자동 발사가 꺼져 있으면 아무리 기다려도 쏘지 않는다', () => {
    const f = flow();
    for (let i = 0; i < 100; i++) expect(f.yardFrame(IDLE, 0.25, 0, TUNE, false, false)).toBeNull();
  });
});

describe('GameFlow 상태 전이', () => {
  it('yard → run → result → yard', () => {
    const f = new GameFlow(B, new Rng(1));
    expect(f.mode).toBe('yard');
    expect(f.launch()).toBe(true);
    expect(f.mode).toBe('run');
    expect(f.finishRun()).toBe(true);
    expect(f.mode).toBe('result');
    expect(f.closeResult()).toBe(true);
    expect(f.mode).toBe('yard');
  });

  it('yard ↔ tree, 트리를 열면 차지가 풀린다', () => {
    const f = new GameFlow(B, new Rng(1));
    f.yardFrame(PRESS, 0.5, 0, TUNE, false, false);
    expect(f.openTree()).toBe(true);
    expect(f.mode).toBe('tree');
    expect(f.charging).toBe(false);
    expect(f.closeTree()).toBe(true);
    expect(f.mode).toBe('yard');
  });

  it('맞지 않는 전이는 거절하고 상태를 바꾸지 않는다', () => {
    const f = new GameFlow(B, new Rng(1));
    expect(f.finishRun()).toBe(false);
    expect(f.closeResult()).toBe(false);
    expect(f.closeTree()).toBe(false);
    f.launch();
    expect(f.launch()).toBe(false);
    expect(f.openTree()).toBe(false);
    expect(f.closeResult()).toBe(false);
    expect(f.mode).toBe('run');
    f.finishRun();
    expect(f.openTree()).toBe(false);
    expect(f.launch()).toBe(false);
    expect(f.mode).toBe('result');
  });

  it('마당이 아니면 yardFrame은 아무것도 하지 않는다', () => {
    const f = new GameFlow(B, new Rng(1));
    f.launch();
    expect(f.yardFrame(TAP, 0.1, 0, TUNE, true, false)).toBeNull();
    expect(f.charging).toBe(false);
  });

  it('발사(launch)하면 차지 상태가 비워진다', () => {
    const f = new GameFlow(B, new Rng(1));
    f.yardFrame(PRESS, 0.5, 0, TUNE, false, false);
    f.launch();
    expect(f.charging).toBe(false);
    expect(f.chargeRatio(TUNE)).toBe(0);
  });
});

describe('세로 조준(카메라 높낮이)', () => {
  const c = B.camera;
  it('balance camera에 한계와 감도가 있다(아래 약 15°, 위 약 30°)', () => {
    expect(c.pitchDownDeg).toBeGreaterThan(10);
    expect(c.pitchDownDeg).toBeLessThan(20);
    expect(c.pitchUpDeg).toBeGreaterThan(25);
    expect(c.pitchUpDeg).toBeLessThan(35);
    expect(c.pitchScale).toBeGreaterThan(0);
  });

  it('clampPitch는 [-아래, +위]로 자르고 NaN은 0', () => {
    expect(clampPitch(0, c)).toBe(0);
    expect(clampPitch(0.1, c)).toBeCloseTo(0.1);
    expect(clampPitch(10, c)).toBeCloseTo(c.pitchUpDeg * DEG);
    expect(clampPitch(-10, c)).toBeCloseTo(-c.pitchDownDeg * DEG);
    expect(clampPitch(Number.NaN, c)).toBe(0);
  });
});

describe('차지 흔들림(확대 보정)', () => {
  const c = B.camera;
  it('swayAngleScale은 이전 값(0.12)의 40%', () => {
    expect(B.swayAngleScale).toBeCloseTo(0.12 * 0.4, 6);
  });

  it('만충이면 보정 1(sim resolveBearing과 같다)', () => {
    expect(swayZoomGain(1, c)).toBeCloseTo(1, 9);
  });

  it('세계 흔들림은 만충 크기를 넘지 않고, 화면 흔들림은 화각이 좁아져도 차지 비율 이상 커지지 않는다', () => {
    const full = B.swayAngleScale;                       // 흔들림 1당 만충 세계 흔들림(라디안)
    const screenFull = full / zoomSensitivity(1, c);      // 그때 화면 기준(기본 화각 단위)
    for (let r = 0.01; r <= 1; r += 0.01) {
      const world = r * B.swayAngleScale * swayZoomGain(r, c);
      expect(world).toBeLessThanOrEqual(full + 1e-12);
      const screen = world / zoomSensitivity(chargeZoom(r), c);
      expect(screen).toBeLessThanOrEqual(screenFull * r + 1e-9);
    }
  });

  it('만충 화면 흔들림은 이전의 약 40%', () => {
    const before = 0.12 / zoomSensitivity(1, c);
    const after = B.swayAngleScale * swayZoomGain(1, c) / zoomSensitivity(1, c);
    expect(after / before).toBeCloseTo(0.4, 3);
  });

  it('차지 0이면 보정 0(흔들림 없음)', () => {
    expect(swayZoomGain(0, c)).toBe(0);
  });
});

describe('발사 높낮이', () => {
  it('흔들림 없이 떼면 세로 조준 그대로 발사되고, 자동 발사도 세로 조준을 쓴다', () => {
    const f = new GameFlow(B, new Rng(1));
    f.yardFrame(PRESS, 0.5, 0, TUNE, false, false, 0.2);
    expect(f.yardFrame(RELEASE, 0.1, 0, TUNE, false, false, 0.2)!.pitch).toBeCloseTo(0.2);
    const g = new GameFlow(B, new Rng(1));
    let shot = null;
    for (let i = 0; i < 200 && !shot; i++) shot = g.yardFrame(IDLE, 0.05, 0, TUNE, true, false, -0.1);
    expect(shot!.pitch).toBeCloseTo(-0.1);
  });

  it('차지 흔들림은 높낮이에도 작게(방위 흔들림 × swayPitchScale) 들어간다', () => {
    const f = new GameFlow(B, new Rng(5));
    f.yardFrame(PRESS, 1 / 60, 0, SWAY, false, false, 0);
    let moved = 0;
    for (let i = 0; i < 120; i++) {
      f.yardFrame(HOLD, 1 / 60, 0, SWAY, false, false, 0);
      const p = f.viewPitch(0, SWAY);
      moved = Math.max(moved, Math.abs(p));
      expect(Math.abs(p)).toBeLessThanOrEqual(B.swayAngleScale * B.swayPitchScale * SWAY.sway + 1e-12);
    }
    expect(moved).toBeGreaterThan(0);
    expect(B.swayPitchScale).toBeLessThan(1);
  });
});
