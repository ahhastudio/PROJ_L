import { describe, expect, it } from 'vitest';
import { DoubleTap, mainSwitchAllowed } from '../../src/game-flow';
import { GAME_DATA } from '../../src/sim/data';

describe('DoubleTap', () => {
  it('지도 전후에 같은 칸을 눌러도 주인공을 바꾸지 않는다', () => {
    const t = new DoubleTap(.35);
    t.press(1, 0);
    t.clear();
    expect(t.press(1, .2)).toBe('single');
  });

  it('두 번째 누르기가 시간 안에 같은 칸이면 double, 그 뒤는 처음부터', () => {
    const t = new DoubleTap(0.35);
    expect(t.press(1, 0)).toBe('single');
    expect(t.press(1, 0.3)).toBe('double');
    expect(t.press(1, 0.4)).toBe('single');
  });

  it('다른 칸이나 늦은 누르기는 single', () => {
    const t = new DoubleTap(0.35);
    expect(t.press(1, 0)).toBe('single');
    expect(t.press(2, 0.1)).toBe('single');
    expect(t.press(2, 0.5)).toBe('single');
    expect(t.press(2, 0.8)).toBe('double');      // 앞의 늦은 누르기가 새 첫 번째다
  });

  it('게임은 0.35초를 쓴다', () => {
    expect(GAME_DATA.balance.input.doubleTapSeconds).toBe(0.35);
  });
});

describe('mainSwitchAllowed', () => {
  it('마당에서는 차지 중이 아닐 때, 습격에서는 싸움 중이고 차지 중이 아닐 때만', () => {
    expect(mainSwitchAllowed('yard', false, false)).toBe(true);
    expect(mainSwitchAllowed('yard', true, false)).toBe(false);
    expect(mainSwitchAllowed('raid', false, true)).toBe(true);
    expect(mainSwitchAllowed('raid', true, true)).toBe(false);
    expect(mainSwitchAllowed('raid', false, false)).toBe(false);
    for (const m of ['run', 'result', 'tree', 'ending'] as const) expect(mainSwitchAllowed(m, false, false)).toBe(false);
  });
});
