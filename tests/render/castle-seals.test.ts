import { describe, expect, it } from 'vitest';
import { SEALS_AT } from '../../src/render/ending/castle-ward';

describe('결계의 봉인', () => {
  it('넷이 광선이 부딪히는 자리 바로 위에 한 줄로, 어느 쪽으로도 치우치지 않고 같은 간격으로 선다', () => {
    expect(SEALS_AT).toHaveLength(4);
    expect(SEALS_AT.reduce((sum, [x]) => sum + x, 0)).toBeCloseTo(0);
    const gap = SEALS_AT[1][0] - SEALS_AT[0][0];
    SEALS_AT.forEach(([x, y, z], i) => {
      expect(y).toBe(SEALS_AT[0][1]); expect(z).toBe(SEALS_AT[0][2]);
      if (i) expect(x - SEALS_AT[i - 1][0]).toBeCloseTo(gap);
    });
    expect(SEALS_AT[0][1]).toBeGreaterThan(0);
  });
});
