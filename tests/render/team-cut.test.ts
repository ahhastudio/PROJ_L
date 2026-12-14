import { describe, expect, it, vi } from 'vitest';
import { coversScene } from '../../src/render/screen-fx';
import { cutActProgress, orderCutCast } from '../../src/render/cut-in';
import { CLASS_ORDER } from '../../src/sim/types';
import { CutIn, cutInSeconds, hasTeamCut } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';

const tuning = GAME_DATA.balance.spectacle;

describe('합동기 컷인 배역', () => {
  it('모든 3인 조합에서 누구나 지각할 수 있고 나머지 두 사람의 순서와 원래 대형은 유지된다', () => {
    for (const u of GAME_DATA.unions.filter(u => u.members.length === 3)) {
      const party = u.members.map(cls => ({ cls }));
      for (let i = 0; i < 3; i++) {
        const random = vi.fn(() => (i + 0.5) / 3);
        const cast = orderCutCast(party.slice(), party[0].cls, random);
        expect(random).toHaveBeenCalledTimes(1);
        expect(cast[2]).toBe(party[i]);
        expect(cast.slice(0, 2)).toEqual(party.filter((_, j) => j !== i));
        expect(party.map(m => m.cls)).toEqual(u.members);
      }
    }
  });

  it('2인은 주인공이 앞에 서고 4인은 분할 컷 순서를 유지한다', () => {
    const party = CLASS_ORDER.map(cls => ({ cls }));
    const random = vi.fn(() => 0);
    expect(orderCutCast(party.slice(0, 2), 'archer', random)[0].cls).toBe('archer');
    expect(orderCutCast(party.slice(), 'priest', random)).toEqual(party);
    expect(random).not.toHaveBeenCalled();
    expect([1, 2, 3, 4].map(hasTeamCut)).toEqual([false, true, true, true]);
  });

  it.each([2, 3, 4])('%i인 동작은 한 방향으로 진행하고 원래 발사 시점에 끝난다', count => {
    let previous = cutActProgress(count, 0);
    expect(previous).toBe(0);
    for (let i = 1; i <= 100; i++) {
      const t = cutActProgress(count, i / 100);
      expect(t).toBeGreaterThan(previous);
      previous = t;
    }
    expect(previous).toBeCloseTo(1);
  });

  it.each([2, 3, 4])('%i인 합류가 화면을 덮는 동안에만 들판을 생략한다', cutCount => {
    const state = { cutCount, cutProgress: 0.05, cutOut: 0 };
    expect(coversScene(state)).toBe(false);
    state.cutProgress = 0.6;
    expect(coversScene(state)).toBe(true);
    state.cutOut = 0.1;
    expect(coversScene(state)).toBe(false);
  });

  it.each([2, 3, 4])('%i인 합류 중에 건너뛰어도 컷인이 끝나고 전투 시간이 흐른다', count => {
    const cut = new CutIn(tuning.cutIn);
    cut.start(cutInSeconds(count, tuning), count);
    cut.update(cut.total * 0.35);
    expect(cut.timeScale).toBe(0);
    cut.skip();
    cut.update(tuning.cutIn.snapSeconds + 0.001);
    expect(cut.active).toBe(false);
    expect(cut.timeScale).toBe(1);
  });
});
