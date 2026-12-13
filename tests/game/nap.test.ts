import { describe, expect, it } from 'vitest';
import { Blackout, FADE_OUT } from '../../src/nap';

const run = (b: Blackout, s: number) => { for (let t = 0; t < s; t += 0.02) b.update(0.02); };

describe('판 사이의 검은 화면', () => {
  it('까맣게 닫혔다가 다시 열린다', () => {
    const b = new Blackout();
    expect(b.dark).toBe(0);
    b.close();
    run(b, FADE_OUT + 3);
    expect(b.dark).toBe(1);
    b.reopen();
    expect(b.dark).toBe(1);
    run(b, 1);
    expect(b.dark).toBe(0);
  });
  it('까매진 적 없으면 아무것도 안 한다', () => {
    const b = new Blackout();
    b.reopen();
    expect(b.dark).toBe(0);
  });
});
