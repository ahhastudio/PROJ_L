import { describe, expect, it } from 'vitest';
import { guideAlpha, guideLength, shotLine, type ShotLine } from '../../src/aim-guide';
import { firedPitch } from '../../src/game-flow';
import { GAME_DATA } from '../../src/sim/data';
import { createProjectile, projectileHeight } from '../../src/sim/projectiles';
import { computeStats } from '../../src/sim/stats';
import { loadProgress } from '../../src/save/save';

const b = GAME_DATA.balance;
const DEG = Math.PI / 180;
const memKV = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };

describe('aim guide draws exactly the fired trajectory', () => {
  const stats = computeStats(loadProgress(memKV(), GAME_DATA), GAME_DATA);
  const line: ShotLine = { h0: 0, slope: 0, length: 0, end: null };

  it('matches the sim projectile (launch height, slope, ground/sky end) for camera pitches in and out of the level band', () => {
    for (const aimDeg of [-15, -9, -8, -3, 0, 6, 10, 11, 20, 30]) {
      const fired = firedPitch(aimDeg * DEG, b.camera);
      const p = createProjectile(1, 'archer', { ox: 0, oy: 5, bearing: 0.3, chargeRatio: 0.5, pitch: fired }, stats, b, 0);
      shotLine(fired, b.shot, 1e6, line);
      expect(line.h0).toBe(p.h0);
      expect(line.slope).toBeCloseTo(p.slope, 12);
      for (const d of [0, 10, 50, 200]) expect(line.h0 + line.slope * d).toBeCloseTo(projectileHeight(p, d), 9);
      if (p.endReason) {
        expect(line.end).toBe(p.endReason);
        expect(line.length).toBeCloseTo(p.endD, 9);
      } else {
        expect(line.end).toBeNull();
        expect(line.slope).toBe(0);         // 수평 띠 안: 수평으로 끝없이(그리는 길이만큼)
      }
    }
  });

  it('inside the level band the guide is level even though the camera pitches', () => {
    for (const aimDeg of [-b.camera.levelDownDeg + 0.5, 0, b.camera.levelUpDeg - 0.5]) {
      shotLine(firedPitch(aimDeg * DEG, b.camera), b.shot, 300, line);
      expect(line.slope).toBe(0);
      expect(line.length).toBe(300);
    }
  });

  it('fades in past the hero, fades out with distance; longer when zoomed', () => {
    expect(guideAlpha(0, 100, 1.6, 0.6)).toBe(0);
    expect(guideAlpha(1.6, 100, 1.6, 0.6)).toBeGreaterThan(0.5);
    expect(guideAlpha(50, 100, 1.6, 0.6)).toBeLessThan(guideAlpha(10, 100, 1.6, 0.6));
    expect(guideAlpha(100, 100, 1.6, 0.6)).toBe(0);
    expect(guideLength(1, 70, 1400)).toBeGreaterThan(guideLength(0, 70, 1400));
    expect(guideLength(0, 70, 1400)).toBe(70);
    expect(guideLength(Number.NaN, 70, 1400)).toBe(70);
  });
});
