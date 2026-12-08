import { describe, expect, it } from 'vitest';
import manifest from '../../src/render/asset-manifest.json';
import { FACE_SIZE_DEFAULT } from '../../src/render/assets';
import { cutBandHeight, faceSpan } from '../../src/render/cut-in';
import { CLASS_ORDER } from '../../src/sim/types';

describe('cut-in framing follows the head size from the face socket', () => {
  it('every GLB hero declares a face socket size, smaller than the primitive head', () => {
    const m = manifest as unknown as Record<string, { sockets?: { face?: { size?: number } } }>;
    for (const cls of CLASS_ORDER) {
      const size = m[cls].sockets?.face?.size;
      expect(size).toBeGreaterThan(0.15);
      expect(size).toBeLessThan(FACE_SIZE_DEFAULT);
    }
  });

  it('the head fills the same share of the panel as a primitive head, for 1..4 slivers', () => {
    for (let n = 1; n <= 4; n++) {
      const band = cutBandHeight(n);
      const prim = FACE_SIZE_DEFAULT / faceSpan(band, FACE_SIZE_DEFAULT);
      for (const head of [0.22, 0.27, 0.35]) expect(head / faceSpan(band, head)).toBeCloseTo(prim, 9);
    }
    expect(faceSpan(0.42, Number.NaN)).toBe(faceSpan(0.42, FACE_SIZE_DEFAULT));
  });
});
