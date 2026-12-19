import { describe, expect, it } from 'vitest';
import { DoubleTap, mainSwitchAllowed, shotMode } from '../../src/game-flow';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';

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

describe('shotMode (궁수 직접 발사 타입)', () => {
  const stats = (levels: Record<string, number>, archerMode?: 'pierce' | 'multi') =>
    computeStats({ ...newProgress(), levels, archerMode }, GAME_DATA);

  it('왼쪽 Pierce, 오른쪽 Multishot', () => {
    const s = stats({ archer_unlock: 1, archer_multi: 1 }, 'multi');
    expect(shotMode('left', s, true)).toBe('pierce');
    expect(shotMode('right', stats({ archer_unlock: 1, archer_multi: 1 }), true)).toBe('multi');
  });

  it('Spread Quiver 전에는 오른쪽도 Pierce', () => {
    expect(shotMode('right', stats({ archer_unlock: 1 }), false)).toBe('pierce');
  });

  it('스페이스·터치는 마지막으로 쓴 타입', () => {
    expect(shotMode(null, stats({ archer_unlock: 1, archer_multi: 1 }, 'multi'), true)).toBe('multi');
    expect(shotMode(null, stats({ archer_unlock: 1, archer_multi: 1 }), true)).toBe('pierce');
  });

  it('합쳐진 뒤에는 버튼과 상관없이 그대로', () => {
    const s = stats({ archer_unlock: 1, archer_multi: 1, archer_final: 5 }, 'multi');
    expect(shotMode('left', s, true)).toBe('multi');
    expect(shotMode('right', s, true)).toBe('multi');
  });
});
