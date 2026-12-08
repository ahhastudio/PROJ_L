import { describe, expect, it } from 'vitest';
import { barPosition, bearingDelta, facesCastle, stripPosition } from '../../src/ui/hud';

const DEG = Math.PI / 180;

describe('bearingDelta', () => {
  it('가장 짧은 쪽의 부호 있는 차이(-π, π]', () => {
    expect(bearingDelta(10 * DEG, 0)).toBeCloseTo(10 * DEG);
    expect(bearingDelta(350 * DEG, 0)).toBeCloseTo(-10 * DEG);
    expect(bearingDelta(5 * DEG, 355 * DEG)).toBeCloseTo(10 * DEG);
    expect(bearingDelta(0, 180 * DEG)).toBeCloseTo(Math.PI);
  });
});

describe('stripPosition (방위 띠, ±60°)', () => {
  it('현재 방위가 가운데(0.5), -60°가 왼쪽 끝, +60°가 오른쪽 끝', () => {
    expect(stripPosition(90 * DEG, 90 * DEG)).toBeCloseTo(0.5);
    expect(stripPosition(30 * DEG, 90 * DEG)).toBeCloseTo(0);
    expect(stripPosition(150 * DEG, 90 * DEG)).toBeCloseTo(1);
    expect(stripPosition(120 * DEG, 90 * DEG)).toBeCloseTo(0.75);
  });

  it('정북을 넘어가도 이어진다', () => {
    // 350°를 볼 때 북(0°)은 오른쪽으로 10°
    expect(stripPosition(0, 350 * DEG)).toBeCloseTo(0.5 + 10 / 120);
    // 10°를 볼 때 330°는 왼쪽으로 40°
    expect(stripPosition(330 * DEG, 10 * DEG)).toBeCloseTo(0.5 - 40 / 120);
  });

  it('보이는 범위 밖이면 null', () => {
    expect(stripPosition(180 * DEG, 0)).toBeNull();
    expect(stripPosition(61 * DEG, 0)).toBeNull();
    expect(stripPosition(299 * DEG, 0)).toBeNull();
  });
});

describe('barPosition (거리 바)', () => {
  it('0~max를 0~1로, 밖은 끝에 붙인다', () => {
    expect(barPosition(0, 10_000)).toBe(0);
    expect(barPosition(3400, 10_000)).toBeCloseTo(0.34);
    expect(barPosition(10_000, 10_000)).toBe(1);
    expect(barPosition(12_000, 10_000)).toBe(1);
    expect(barPosition(-5, 10_000)).toBe(0);
  });

  it('NaN이나 max 0이면 0', () => {
    expect(barPosition(NaN, 10_000)).toBe(0);
    expect(barPosition(100, 0)).toBe(0);
  });
});

describe('facesCastle', () => {
  it('정북 ±1° 안이면 마왕성', () => {
    expect(facesCastle(0)).toBe(true);
    expect(facesCastle(0.9 * DEG)).toBe(true);
    expect(facesCastle(359.1 * DEG)).toBe(true);
    expect(facesCastle(1.1 * DEG)).toBe(false);
    expect(facesCastle(358.8 * DEG)).toBe(false);
    expect(facesCastle(180 * DEG)).toBe(false);
  });
});
