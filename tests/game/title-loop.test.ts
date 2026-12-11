import { describe, expect, it } from 'vitest';
import { STRIKE, SWING_EVERY, TitleLoop } from '../../src/title-loop';

const at = (l: TitleLoop, d: number) => { const o = { down: 0, hop: 0 }; l.fallen(d, o); return o; };

describe('메인 화면의 되풀이', () => {
  it('내리치면 자명종이 찌그러지고 가까운 고블린부터 나자빠졌다가 다음 번 전에 다 일어난다', () => {
    const l = new TitleLoop();
    l.swing();
    expect(l.crush).toBe(0);
    l.update(STRIKE + 0.3);
    expect(l.crush).toBe(1);
    expect(at(l, 5).down).toBeGreaterThan(0);
    expect(at(l, 60).down).toBe(0);
    l.update(2);
    expect(at(l, 60).down).toBe(1);
    l.update(SWING_EVERY - STRIKE - 2.4);
    expect(at(l, 5).down).toBe(0);
    expect(l.crush).toBe(0);
    expect(l.ringing).toBe(true);
  });
});
