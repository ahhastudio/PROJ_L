import { describe, expect, it } from 'vitest';
import { groundLight } from '../../src/render/ground-light';

describe('groundLight: 기술이 땅에 비추는 빛', () => {
  it('낮게 날수록 밝고, 높이 오르면 넓어지며 꺼진다', () => {
    const low = groundLight(1), mid = groundLight(6);
    expect(low.strength).toBeGreaterThan(mid.strength);
    expect(mid.size).toBeGreaterThan(low.size);
    expect(groundLight(30).strength).toBe(0);
  });

  it('땅 밑이어도 밝기는 1을 넘지 않는다', () => {
    expect(groundLight(-3).strength).toBe(1);
  });
});
