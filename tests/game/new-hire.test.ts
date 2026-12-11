import { describe, expect, it } from 'vitest';
import { newlyHired } from '../../src/game-view';
import { GAME_DATA } from '../../src/sim/data';

describe('newlyHired', () => {
  it('새로 고용한 직업만(초기화로 줄면 없다)', () => {
    expect(newlyHired(['sword'], ['sword', 'archer', 'mage'])).toEqual(['archer', 'mage']);
    expect(newlyHired(['sword', 'archer'], ['sword', 'archer'])).toEqual([]);
    expect(newlyHired(['sword', 'archer'], ['sword'])).toEqual([]);
  });
});

describe('고용 노드 설명', () => {
  it('판에서 함께 쏜다고 하지 않고, chosen as the hero고 알린다', () => {
    for (const id of ['archer_unlock', 'mage_unlock', 'priest_unlock']) {
      const desc = GAME_DATA.nodes.find((n) => n.id === id)!.desc;
      expect(desc).toContain('chosen as the hero');
      expect(desc).not.toContain('together');
    }
  });
});
