import { describe, expect, it } from 'vitest';
import { barPosition, bearingDelta, boostText, facesCastle, hudScale } from '../../src/ui/hud';
import { mapPoint } from '../../src/ui/minimap';

const DEG = Math.PI / 180;

describe('bearingDelta', () => {
  it('가장 짧은 쪽의 부호 있는 차이(-π, π]', () => {
    expect(bearingDelta(10 * DEG, 0)).toBeCloseTo(10 * DEG);
    expect(bearingDelta(350 * DEG, 0)).toBeCloseTo(-10 * DEG);
    expect(bearingDelta(5 * DEG, 355 * DEG)).toBeCloseTo(10 * DEG);
    expect(bearingDelta(0, 180 * DEG)).toBeCloseTo(Math.PI);
  });
});

describe('mapPoint (미니맵: 지금 보는 쪽이 위)', () => {
  it('보는 방위의 것은 위, 오른쪽 것은 오른쪽, 뒤의 것은 아래(정북을 넘어가도)', () => {
    const up = mapPoint(350 * DEG, 10_000, 350 * DEG, 10_000);
    expect(up.x).toBeCloseTo(0); expect(up.y).toBeCloseTo(-1);
    const right = mapPoint(80 * DEG, 10_000, 350 * DEG, 10_000);
    expect(right.x).toBeCloseTo(1); expect(right.y).toBeCloseTo(0);
    expect(mapPoint(170 * DEG, 10_000, 350 * DEG, 10_000).y).toBeCloseTo(1);
  });
  it('집은 가운데, 멀수록 가장자리, 끝을 넘지 않는다. 가까운 곳은 넓게 편다', () => {
    const r = (d: number) => -mapPoint(0, d, 0, 10_000).y;
    expect(r(0)).toBeCloseTo(0);
    expect(r(1000)).toBeGreaterThan(0.1);
    expect(r(5000)).toBeGreaterThan(r(1000));
    expect(r(20_000)).toBeCloseTo(1);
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

describe('버프 상자', () => {
  it('배율을 한 줄로 보인다', () => {
    expect(boostText({ power: 3, range: 1.5, speed: 1.5 })).toBe('Power ×3 · Range ×1.5 · Speed ×1.5');
  });
});

describe('시계와 침대의 배율', () => {
  it('1280×720을 1로 창의 좁은 쪽을 따르고, 휴대폰에서도 누를 만큼 남긴다', () => {
    expect([hudScale(1280, 720), hudScale(1600, 900), hudScale(1920, 720), hudScale(3840, 2160)]).toEqual([1, 1.25, 1, 1.35]);
    expect([hudScale(844, 390), hudScale(390, 844), hudScale(360, 740)]).toEqual([.72, .72, .62]);
  });
});
