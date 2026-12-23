import { describe, expect, it } from 'vitest';
import {
  FixedStepper, GameFlow, HouseDoor, clampHero, MAX_FRAME_DT, RaidUnionDelay, RaidClock, afterResult, aimGuideOn, aimState, yardViewHeld, chargeZoom, clampPitch, endingDue, firedPitch, startPose,
  stepCleanup, walkStep, zoomSensitivity, type FireEdges,
} from '../../src/game-flow';
import { newProgress } from '../../src/sim/progress';
import { GAME_DATA } from '../../src/sim/data';
import { Rng } from '../../src/sim/rng';

const B = GAME_DATA.balance;
describe('HouseDoor', () => {
  const { wy } = clampHero(0, 1, B);

  it('opens by the front door only', () => {
    const door = new HouseDoor();
    expect(door.enter(0, startPose(B).wy, B)).toBe(false);
    expect(door.enter(0, -wy, B)).toBe(false);
    expect(door.enter(wy, 0, B)).toBe(false);
    expect(door.enter(-1.8, wy, B)).toBe(false);
    expect(door.enter(.7, wy + .5, B)).toBe(true);
  });

  it('requires walking away before another visit', () => {
    const door = new HouseDoor();
    expect(door.enter(0, wy, B)).toBe(true);
    expect(door.enter(0, wy + 1.6, B)).toBe(false);
    expect(door.enter(0, wy, B)).toBe(false);
    expect(door.enter(0, wy + 3, B)).toBe(false);
    expect(door.enter(0, wy, B)).toBe(true);
  });
});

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
  it('prime 뒤에는 아무리 느린 배속이라도 다음 프레임에 곧바로 한 단계가 나가고, 그 뒤 박자는 그대로다', () => {
    const s = new FixedStepper(1 / 60, 1000);
    s.prime();
    expect(s.advance(1 / 60, .1)).toBe(1);
    expect(s.remainder).toBeCloseTo(.1 / 60);
    let n = 0;
    for (let i = 0; i < 10; i++) n += s.advance(1 / 60, .1);
    expect(n).toBe(1);
  });

  it('alpha는 다음 단계까지 지난 몫(0~1)이라 화면이 두 단계 사이를 이어 그린다', () => {
    const s = new FixedStepper(1 / 20, 4);
    expect(s.alpha).toBe(0);
    s.advance(0.025);
    expect(s.alpha).toBeCloseTo(0.5, 6);
    expect(s.advance(0.04)).toBe(1);
    expect(s.alpha).toBeCloseTo(0.3, 6);
  });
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

  it('자동 발사: 켜져 있으면 마당에서 2초 가만히 있을 때 70% 힘으로 쏘고(직접 끝까지 충전하면 1), 움직이면 다시 센다', () => {
    const f = flow();
    for (let i = 0; i < 10; i++) expect(f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, false)).toBeNull();
    expect(f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, true)).toBeNull();   // 움직임 → 다시 센다
    for (let i = 0; i < 13; i++) expect(f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, false)).toBeNull();
    const shot = f.yardFrame(IDLE, 0.15, 0.4, TUNE, true, false);
    expect(shot!.bearing).toBeCloseTo(0.4, 9);
    expect(shot!.chargeRatio).toBe(0.7);
  });

  it('자동 발사가 꺼져 있으면 아무리 기다려도 쏘지 않는다', () => {
    const f = flow();
    for (let i = 0; i < 100; i++) expect(f.yardFrame(IDLE, 0.25, 0, TUNE, false, false)).toBeNull();
  });
});

describe('GameFlow 상태 전이', () => {
  it('yard → run → result → yard (판이 끝나면 스킬트리를 거치지 않고 마당)', () => {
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

describe('차지 흔들림(40%)', () => {
  const c = B.camera;
  it('swayAngleScale은 이전 값(0.12)의 40%', () => {
    expect(B.swayAngleScale).toBeCloseTo(0.12 * 0.4, 6);
  });

  it('r = 0.1..1.0 모든 차지에서 화면·세계 흔들림 진폭이 이전 식의 40% 이하', () => {
    // 이전(c50d73b) 식: 세계 흔들림 = swayOffset × 0.12, 화면 흔들림 = 세계 ÷ zoomSensitivity(chargeZoom(r))
    const swayStat = 0.35;
    for (let k = 1; k <= 10; k++) {
      const r = k / 10;
      let maxNew = 0;
      // 차지 비율을 r에 고정한 채(경과 시간마다 chargeTime을 맞춘다) 흔들림 위상을 훑는다
      const g = new GameFlow(B, new Rng(11));
      g.yardFrame(PRESS, 0, 0, { chargeTime: 1e9, sway: swayStat }, false, false);
      for (let i = 0; i < 600; i++) {
        g.yardFrame(HOLD, 1 / 60, 0, { chargeTime: 1e9, sway: swayStat }, false, false);
        // 지금 경과 시간에서 비율이 정확히 r이 되는 차지 시간
        const el = (i + 1) / 60;
        const v = g.viewBearing(0, { chargeTime: el / r, sway: swayStat });
        maxNew = Math.max(maxNew, Math.abs(Math.atan2(Math.sin(v), Math.cos(v))));
      }
      const oldWorldMax = swayStat * r * 0.12;               // |0.6 sin + 0.4 sin| ≤ 1
      expect(maxNew).toBeGreaterThan(0);
      expect(maxNew).toBeLessThanOrEqual(0.4 * oldWorldMax + 1e-12);
      // 화면 기준도 같은 확대(같은 r)에서 나누므로 같은 비율
      const z = zoomSensitivity(chargeZoom(r), c);
      expect(maxNew / z).toBeLessThanOrEqual(0.4 * oldWorldMax / z + 1e-12);
    }
  });
});

describe('수평 보정(level assist)', () => {
  const c = B.camera;
  it('balance camera에 보정 띠(아래 약 8°, 위 약 10°)가 있고 조준 한계 안이다', () => {
    expect(c.levelDownDeg).toBeGreaterThanOrEqual(5);
    expect(c.levelDownDeg).toBeLessThan(c.pitchDownDeg);
    expect(c.levelUpDeg).toBeGreaterThanOrEqual(7);
    expect(c.levelUpDeg).toBeLessThan(c.pitchUpDeg);
  });

  it('띠 안의 조준은 정확히 수평(0)으로 나가고 상태는 level', () => {
    for (const deg of [0, 3, -5, c.levelUpDeg, -c.levelDownDeg, 0.01]) {
      expect(firedPitch(deg * DEG, c)).toBe(0);
      expect(aimState(deg * DEG, c)).toBe('level');
    }
  });

  it('띠 밖은 실제 높낮이: 아래는 ground, 위는 sky', () => {
    const down = -(c.levelDownDeg + 1) * DEG, up = (c.levelUpDeg + 1) * DEG;
    expect(firedPitch(down, c)).toBeCloseTo(down);
    expect(aimState(down, c)).toBe('ground');
    expect(firedPitch(up, c)).toBeCloseTo(up);
    expect(aimState(up, c)).toBe('sky');
    expect(firedPitch(Number.NaN, c)).toBe(0);
  });
});

describe('발사 높낮이', () => {
  it('보정 띠 안의 세로 조준은 수평으로, 띠 밖은 그대로 나간다(자동 발사도 같다)', () => {
    const f = new GameFlow(B, new Rng(1));
    f.yardFrame(PRESS, 0.5, 0, TUNE, false, false, 0.1);
    expect(f.yardFrame(RELEASE, 0.1, 0, TUNE, false, false, 0.1)!.pitch).toBe(0);
    const out = (B.camera.levelUpDeg + 5) * DEG;
    f.yardFrame(PRESS, 0.5, 0, TUNE, false, false, out);
    expect(f.yardFrame(RELEASE, 0.1, 0, TUNE, false, false, out)!.pitch).toBeCloseTo(out);
    const g = new GameFlow(B, new Rng(1));
    let shot = null;
    for (let i = 0; i < 200 && !shot; i++) shot = g.yardFrame(IDLE, 0.05, 0, TUNE, true, false, -0.05);
    expect(shot!.pitch).toBe(0);
  });

  it('발사 높낮이는 떼는 순간과 상관없다(높낮이에는 흔들림이 없다)', () => {
    const pitches = new Set<number>();
    const out = -(B.camera.levelDownDeg + 2) * DEG;
    for (let n = 1; n < 90; n += 7) {
      const f = new GameFlow(B, new Rng(5));
      f.yardFrame(PRESS, 1 / 60, 0, SWAY, false, false, out);
      for (let i = 0; i < n; i++) f.yardFrame(HOLD, 1 / 60, 0, SWAY, false, false, out);
      pitches.add(f.yardFrame(RELEASE, 1 / 60, 0, SWAY, false, false, out)!.pitch);
    }
    expect(pitches.size).toBe(1);
    expect([...pitches][0]).toBeCloseTo(out);
  });
});

describe('습격·엔딩 흐름', () => {
  it('판이 끝나면: 습격 준비가 됐으면 습격, 아니면 바로 마당(습격 뒤에는 늘 마당)', () => {
    expect(afterResult('run', true)).toBe('raid');
    expect(afterResult('run', false)).toBe('yard');
    expect(afterResult('raid', true)).toBe('yard');
    expect(afterResult('raid', false)).toBe('yard');
  });

  it('yard → run → result → raid → result → tree → yard', () => {
    const f = new GameFlow(B, new Rng(1));
    f.launch();
    f.finishRun();
    expect(f.closeResult('raid')).toBe(true);
    expect(f.mode).toBe('raid');
    expect(f.finishRaid()).toBe(true);
    expect(f.mode).toBe('result');
    expect(f.closeResult('tree')).toBe(true);
    expect(f.mode).toBe('tree');
    expect(f.closeTree()).toBe(true);
    expect(f.mode).toBe('yard');
  });

  it('습격 중에도 마당처럼 차지·발사하고, 떼자마자 다시 차지할 수 있다', () => {
    const f = new GameFlow(B, new Rng(1));
    f.launch(); f.finishRun(); f.closeResult('raid');
    expect(f.yardFrame(PRESS, 0.016, 0, TUNE, false, false)).toBeNull();
    f.yardFrame(HOLD, 1.5, 0, TUNE, false, false);
    const shot = f.yardFrame(RELEASE, 0.016, 0.5, TUNE, false, false);
    expect(shot?.chargeRatio).toBe(1);
    expect(f.mode).toBe('raid');
    f.yardFrame(PRESS, 0.016, 0.5, TUNE, false, false);
    expect(f.charging).toBe(true);
  });

  it('엔딩: 판 → 엔딩 → 마당, 맞지 않는 전이는 거절', () => {
    const f = new GameFlow(B, new Rng(1));
    expect(f.closeEnding()).toBe(false);
    expect(f.finishRaid()).toBe(false);
    f.launch();
    expect(f.finishRun(true)).toBe(true);
    expect(f.mode).toBe('ending');
    expect(f.closeResult('tree')).toBe(false);
    expect(f.yardFrame(TAP, 0.1, 0, TUNE, true, false)).toBeNull();
    expect(f.closeEnding()).toBe(true);
    expect(f.mode).toBe('yard');
  });

  it('엔딩은 이번 판에 처음 마왕을 쓰러뜨렸을 때 한 번만', () => {
    expect(endingDue(true, false)).toBe(true);
    expect(endingDue(true, true)).toBe(false);
    expect(endingDue(false, false)).toBe(false);
  });

  it('습격 시계: 경고(warnSeconds) → 싸움 → 결과가 나면 잠깐 머문 뒤(lingerSeconds) 끝', () => {
    expect(B.raid.warnSeconds).toBe(2);
    const c = new RaidClock(2, 1);
    expect(c.phase).toBe('warn');
    expect(c.fighting).toBe(false);
    expect(c.update(1.9, 'ongoing')).toBeNull();
    expect(c.update(0.2, 'ongoing')).toBe('fight');
    expect(c.fighting).toBe(true);
    expect(c.update(5, 'ongoing')).toBeNull();
    expect(c.update(0.1, 'fail')).toBe('linger');
    expect(c.fighting).toBe(false);
    expect(c.update(0.5, 'fail')).toBeNull();
    expect(c.update(0.6, 'fail')).toBe('done');
    expect(c.update(1, 'fail')).toBeNull();
    expect(c.phase).toBe('done');
  });

  it('전장 확인과 카메라 이동 중에는 배치 시간이 흐르지 않는다', () => {
    const c = new RaidClock(2, 1, 45, .75);
    expect(c.update(60, 'ongoing')).toBeNull();
    expect(c.phase).toBe('overview');
    expect(c.overview).toBe(1);
    c.ready();
    c.update(.375, 'ongoing');
    expect(c.overview).toBeCloseTo(.5);
    c.ready();
    expect(c.update(.375, 'ongoing')).toBe('place');
    expect(c.placeLeft).toBe(45);
    expect(c.overview).toBe(0);
    c.ready();
    expect(c.update(0, 'ongoing')).toBe('warn');
    expect(c.update(2, 'ongoing')).toBe('fight');
  });

  it('동료가 있으면 배치부터: 시간이 다 되거나 준비를 마치면 경고', () => {
    const c = new RaidClock(2, 1, 10);
    expect(c.phase).toBe('place');
    expect(c.placeLeft).toBe(10);
    expect(c.update(4, 'ongoing')).toBeNull();
    expect(c.placeLeft).toBe(6);
    expect(c.update(7, 'ongoing')).toBe('warn');
    expect(c.placeLeft).toBe(0);
    const d = new RaidClock(2, 1, 10);
    d.ready();
    expect(d.update(0.1, 'ongoing')).toBe('warn');
    d.ready();
    expect(d.update(0.1, 'ongoing')).toBeNull();
  });

  it('집 정리 시간: 실제 시간으로 줄고, 남은 초가 바뀔 때와 끝날 때 저장, 끝나는 순간 한 번 ended', () => {
    const p = newProgress();
    expect(stepCleanup(p, 1)).toEqual({ ended: false, save: false });
    p.cleanup = { classes: ['archer', 'mage'], remaining: 2.5 };
    expect(stepCleanup(p, 0.3)).toEqual({ ended: false, save: false });
    expect(p.cleanup.remaining).toBeCloseTo(2.2);
    expect(stepCleanup(p, 0.3)).toEqual({ ended: false, save: true });
    expect(stepCleanup(p, 5)).toEqual({ ended: true, save: true });
    expect(p.cleanup).toEqual({ classes: [], remaining: 0 });
    expect(stepCleanup(p, 1)).toEqual({ ended: false, save: false });
  });
});

describe('습격 화면: 마당 구도·가림·조준 안내선', () => {
  it('마당 가림(파티 과녁)은 마당·습격·공격 박자 동안, 그 밖에는 아니다', () => {
    expect(yardViewHeld('yard', false)).toBe(true);
    expect(yardViewHeld('raid', false)).toBe(true);
    expect(yardViewHeld('run', true)).toBe(true);
    expect(yardViewHeld('run', false)).toBe(false);
    expect(yardViewHeld('result', false)).toBe(false);
    expect(yardViewHeld('ending', false)).toBe(false);
  });

  it('조준 안내선은 마당에서 차지 중일 때만', () => {
    expect(aimGuideOn('yard', true)).toBe(true);
    expect(aimGuideOn('raid', true)).toBe(false);
    expect(aimGuideOn('raid', false)).toBe(false);
    expect(aimGuideOn('run', true)).toBe(false);
  });

  it('습격 카메라와 피격 연출 설정은 양수', () => {
    const r = B.raid;
    for (const v of Object.values(r.camera)) expect(v).toBeGreaterThan(0);
    expect(r.breachFlash).toBeGreaterThan(0);
    expect(r.breachShake).toBeGreaterThan(0);
    expect(B.ending.shake).toBeGreaterThan(0);
    expect(B.ending.eye).toHaveLength(3);
    expect(B.ending.lookHeight).toBeGreaterThan(0);
    expect(B.ending.focusBack).toBeGreaterThan(0);
  });
});

describe('RaidUnionDelay', () => {
  it('혼자서는 발사하지 않고 둘 이상 고른 뒤 마지막 선택부터 기다린다', () => {
    const delay = new RaidUnionDelay(0.8);
    expect(delay.update(10, 0, false)).toBe(false);
    expect(delay.update(1, 1, false)).toBe(false);
    expect(delay.update(0, 2, true)).toBe(false);
    expect(delay.update(.7, 2, false)).toBe(false);
    expect(delay.update(.1, 3, true)).toBe(false);
    expect(delay.update(.7, 3, false)).toBe(false);
    expect(delay.update(.1, 3, false)).toBe(true);
  });
});
