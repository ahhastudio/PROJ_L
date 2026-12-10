import { describe, expect, it } from 'vitest';
import { hireNotice } from '../../src/game-view';
import { GAME_DATA } from '../../src/sim/data';

describe('hireNotice (트리를 닫을 때 새 동료 알림)', () => {
  it('새로 고용한 직업과 주인공으로 바꾸는 법을 알린다', () => {
    expect(hireNotice(['sword'], ['sword', 'archer'], false)).toBe('궁수 합류! 숫자키 2를 두 번 누르면 주인공이 된다');
    expect(hireNotice(['sword'], ['sword', 'archer'], true)).toBe('궁수 합류! 초상화를 두 번 누르면 주인공이 된다');
  });

  it('여럿이면 모두 부르고 마지막 사람의 키를 알린다', () => {
    expect(hireNotice(['sword'], ['sword', 'archer', 'mage'], false)).toBe('궁수·마법사 합류! 숫자키 3을 두 번 누르면 주인공이 된다');
  });

  it('새 동료가 없으면(초기화 포함) 없다', () => {
    expect(hireNotice(['sword', 'archer'], ['sword', 'archer'], false)).toBeNull();
    expect(hireNotice(['sword', 'archer'], ['sword'], false)).toBeNull();
  });
});

describe('고용 노드 설명', () => {
  it('판에서 함께 쏜다고 하지 않고, 주인공으로 고를 수 있다고 알린다', () => {
    for (const id of ['archer_unlock', 'mage_unlock', 'priest_unlock']) {
      const desc = GAME_DATA.nodes.find((n) => n.id === id)!.desc;
      expect(desc).toContain('주인공으로 고를 수 있다');
      expect(desc).not.toContain('함께');
    }
  });
});
