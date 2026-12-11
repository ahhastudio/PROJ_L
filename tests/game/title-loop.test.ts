import { describe, expect, it } from 'vitest';
import { STRIKE, SWING_EVERY, TitleLoop, type Toss } from '../../src/title-loop';

const toss = (): Toss => ({ forward: 0, height: 0, spin: 0, size: 1 });

describe('메인 화면의 되풀이', () => {
  it('까딱하면 앞에서부터 차례로 날아가고 새 줄이 돌아온다', () => {
    const l = new TitleLoop(4, 3);
    l.swing();
    l.update(STRIKE + 0.05);
    expect(l.goblin(0, toss()).height).toBeGreaterThan(0);
    expect(l.goblin(3, toss()).height).toBe(0);
    l.update(0.4);
    expect(l.goblin(3, toss()).height).toBeGreaterThan(0);
    l.update(SWING_EVERY - 1);
    expect(l.goblin(0, toss())).toMatchObject({ height: 0, size: 1 });
  });

  it('걷는 동안 자리가 튀지 않는다(다음 까딱으로 넘어갈 때도)', () => {
    const l = new TitleLoop(4, 3);
    l.swing();
    l.update(5);
    let prev = l.goblin(2, toss()).forward;
    for (let i = 0; i < 100; i++) {
      l.update(0.02);
      const g = l.goblin(2, toss());
      if (g.height > 0) return;
      expect(Math.abs(g.forward - prev)).toBeLessThan(0.05);
      prev = g.forward;
    }
  });
});
