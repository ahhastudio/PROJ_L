import { describe, expect, it } from 'vitest';
import { FACES, faceOf } from '../../src/render/face';

const at = (p: Partial<Parameters<typeof faceOf>[0]>) => faceOf({ charge: 0, shot: null, resting: false, clock: 1, ...p });

describe('faceOf: 용사의 표정', () => {
  it('평소엔 졸리고, 차지가 차거나 공격하면 눈을 번쩍 뜬다', () => {
    expect(at({})).toBe('sleepy');
    expect(at({ charge: 0.3 })).toBe('sleepy');
    expect(at({ charge: 0.7 })).toBe('fierce');
    expect(at({ shot: 'attack' })).toBe('fierce');
  });

  it('놀 때는 자고, 맞거나 쓰러지면 아파한다', () => {
    expect(at({ resting: true })).toBe('sleep');
    expect(at({ shot: 'hit', charge: 1 })).toBe('hurt');
    expect(at({ shot: 'death' })).toBe('hurt');
  });

  it('평소에는 가끔 깜빡이고 하품한다(대부분은 졸린 눈)', () => {
    const n: Record<string, number> = {};
    for (let t = 0; t < 60; t += 0.05) { const f = at({ clock: t }); n[f] = (n[f] ?? 0) + 1; }
    expect(Object.keys(n).sort()).toEqual(['blink', 'sleepy', 'yawn']);
    expect(n['sleepy']).toBeGreaterThan(0.75 * 1200);
  });

  it('모든 표정이 그림 칸에 있다', () => {
    expect(FACES).toEqual(['sleepy', 'blink', 'sleep', 'fierce', 'yawn', 'hurt']);
  });
});
