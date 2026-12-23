import { describe, expect, it } from 'vitest';
import { blendMood, MOODS, newMood } from '../../src/render/ending/lord-face';

describe('마왕의 표정', () => {
  it('맞는 동안의 표정은 모두 두 눈을 질끈 감고, 표정이 바뀌는 사이에도 눈을 뜨지 않는다', () => {
    const hit = [MOODS.grit, MOODS.scream, MOODS.hurt, MOODS.wail], m = newMood();
    for (const a of hit) for (const b of hit) for (let k = 0; k <= 1; k += .1) expect(blendMood(a, b, k, m).wince).toBeGreaterThan(.5);
    // 비웃을 때와 맞기 직전 놀란 얼굴만 눈을 뜬다
    for (const open of [MOODS.smug, MOODS.shock]) expect(open.wince).toBe(0);
  });
});
