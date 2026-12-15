import { describe, expect, it } from 'vitest';
import { mainMenu } from '../../src/ui/title';

describe('mainMenu', () => {
  it('저장이 없어도 팻말 4개를 다 채우고, Continue만 흐리게 막는다', () => {
    const m = mainMenu(false);
    expect(m.map((x) => x.label)).toEqual(['Continue', 'New Game', 'Options', 'Quit']);
    expect(m.map((x) => !!x.off)).toEqual([true, false, false, false]);
  });
  it('저장이 있으면 넷 다 누를 수 있다', () => {
    const m = mainMenu(true);
    expect(m.map((x) => x.label)).toEqual(['Continue', 'New Game', 'Options', 'Quit']);
    expect(m.some((x) => x.off)).toBe(false);
  });
});
