import { describe, expect, it } from 'vitest';
import manifest from '../../src/render/asset-manifest.json';
import { FACE_SIZE_DEFAULT } from '../../src/render/assets';
import { CUT_SLANT, cutTileAspect, faceSpan } from '../../src/render/cut-in';
import { CLASS_ORDER } from '../../src/sim/types';

describe('컷인 칸의 얼굴 구도', () => {
  it('모든 용사 모델에 머리 크기가 적혀 있고 도형 머리보다 작다', () => {
    const m = manifest as unknown as Record<string, { sockets?: { face?: { size?: number } } }>;
    for (const cls of CLASS_ORDER) {
      const size = m[cls].sockets?.face?.size;
      expect(size).toBeGreaterThan(0.15);
      expect(size).toBeLessThan(FACE_SIZE_DEFAULT);
    }
  });

  it('머리 크기가 달라도 머리가 칸에서 차지하는 몫은 같다', () => {
    for (const aspect of [16 / 9, 9 / 19]) for (let n = 1; n <= 4; n++) {
      const tile = cutTileAspect(aspect, n);
      const prim = FACE_SIZE_DEFAULT / faceSpan(tile, FACE_SIZE_DEFAULT);
      for (const head of [0.22, 0.27, 0.35]) expect(head / faceSpan(tile, head)).toBeCloseTo(prim, 9);
    }
    expect(faceSpan(1, Number.NaN)).toBe(faceSpan(1, FACE_SIZE_DEFAULT));
  });

  it('가로 화면은 세로로 긴 칸, 세로 화면은 가로로 긴 칸으로 나눈다', () => {
    expect(cutTileAspect(16 / 9, 4)).toBeCloseTo(16 / 9 / 4 + CUT_SLANT);
    expect(cutTileAspect(16 / 9, 4)).toBeLessThan(1);
    expect(cutTileAspect(9 / 19, 4)).toBeGreaterThan(1);
  });
});
