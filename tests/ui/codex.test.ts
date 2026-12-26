import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { codexEntries, relicsUnseen, shelfRows, shelfTotals, syncJournal, latestUnread } from '../../src/ui/codex';

describe('codexEntries', () => {
  it('40칸, 등급 순서(일반·희귀·영웅·전설)로 묶인다', () => {
    const e = codexEntries(newProgress(), data);
    expect(e).toHaveLength(40);
    const order = ['common', 'rare', 'epic', 'legendary'];
    const ranks = e.map((x) => order.indexOf(x.def.rarity));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });
  it('얻은 것만 owned', () => {
    const p = newProgress();
    p.wondersDone.push('dwarf');
    const owned = codexEntries(p, data).filter((x) => x.owned).map((x) => x.def.id);
    expect(owned).toEqual(['dwarf_king_hammer']);
  });
  it('첫 유물을 얻기 전에는 메뉴가 없고, 얻은 뒤에는 아직 안 본 수를 센다', () => {
    const p = newProgress();
    expect(relicsUnseen(p, data)).toBeUndefined();
    p.castleFallen = true;
    expect(relicsUnseen(p, data)).toBe(1);
    p.codexSeen = 1;
    expect(relicsUnseen(p, data)).toBe(0);
  });
  it('선반은 전설부터 서고, 넓은 화면은 다섯 줄 좁은 화면은 다섯 개씩 여덟 줄이다', () => {
    const e = codexEntries(newProgress(), data);
    expect(shelfRows(e, 10).map(r => [r[0].def.rarity, r.length])).toEqual([['legendary', 5], ['epic', 5], ['rare', 10], ['common', 10], ['common', 10]]);
    const narrow = shelfRows(e, 5);
    expect(narrow.map(r => r.length)).toEqual(Array(8).fill(5));
    expect(new Set(narrow.flat().map(x => x.def.id)).size).toBe(40);
  });
  it('선반 합계는 얻은 유물의 효과만 곱하고 더한다', () => {
    const p = newProgress();
    expect(shelfTotals(p, data)).toEqual([['Power', '×1'], ['Gold', '×1'], ['Crit chance', '0%'], ['Charge time', '×1']]);
    p.landmarksDone.push('relic_toolbox');       // 강철 장검: 위력 ×1.06
    expect(shelfTotals(p, data)[0]).toEqual(['Power', '×1.06']);
  });
});

it('이전 확인 수를 이관하고 읽지 않은 유물을 획득 역순으로 찾는다', () => {
  const p = newProgress();
  p.castleFallen = true;
  p.codexSeen = 1;
  syncJournal(p, data);
  expect(latestUnread(p)).toBeUndefined();
  p.wondersDone.push('dwarf');
  const [first] = syncJournal(p, data);
  p.wondersDone.push('tree');
  const [last] = syncJournal(p, data);
  expect(syncJournal(p, data)).toEqual([]);
  expect(latestUnread(p)).toBe(last.id);
  p.codexRead!.push(last.id);
  expect(relicsUnseen(p, data)).toBe(1);
  expect(latestUnread(p)).toBe(first.id);
  p.codexRead!.push(first.id);
  expect(relicsUnseen(p, data)).toBe(0);
});
