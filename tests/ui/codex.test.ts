import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { codexEntries, codexUnseen, syncJournal, latestUnread } from '../../src/ui/codex';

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
  it('새로 얻었는데 아직 도감을 안 열었으면 점', () => {
    const p = newProgress();
    expect(codexUnseen(p, data)).toBe(false);
    p.castleFallen = true;
    expect(codexUnseen(p, data)).toBe(true);
    p.codexSeen = 1;
    expect(codexUnseen(p, data)).toBe(false);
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
  expect(codexUnseen(p, data)).toBe(true);
  expect(latestUnread(p)).toBe(first.id);
  p.codexRead!.push(first.id);
  expect(codexUnseen(p, data)).toBe(false);
});
