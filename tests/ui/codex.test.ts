import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { codexEntries, relicsUnseen, shelfRows, shelfTotals, syncJournal, latestUnread, TOTALS } from '../../src/ui/codex';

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
  const own = (...ids: string[]) => {
    const p = newProgress();
    for (const id of ids) {
      const { source } = data.relics.find(r => r.id === id)!;
      if (source.kind === 'landmark') p.landmarksDone.push(source.id);
      else if (source.kind === 'wonder') (p.wondersDone as string[]).push(source.id);
      else p.castleFallen = true;
    }
    return p;
  };
  const rows = (...ids: string[]) => Object.fromEntries(shelfTotals(own(...ids), data).flatMap(c => c.rows));
  it('선반 합계는 얻은 유물의 효과만 곱하고 더한다', () => {
    expect(shelfTotals(newProgress(), data)).toEqual([]);
    expect(shelfTotals(own('steel_longsword'), data)).toEqual([{ title: 'Attack', rows: [['Power', '×1.06']] }]);
    expect(rows('steel_longsword', 'primordial_greatsword', 'silver_cloak', 'world_tree_bow')).toEqual({ Power: '×1.33', 'Team attack power': '×1.38' });
    expect(rows('hawk_ring', 'mana_bracelet', 'seraph_tome', 'abyss_grimoire')).toEqual({
      'Crit chance': '+8%', 'Ally attack interval (s)': '-0.1', 'Blessing time': '+6s', 'Pull reach': '6m',
    });
  });
  it('어떤 유물이든 합계에 빠짐없이 나온다', () => {
    const shown = new Set(TOTALS.flatMap(c => c.rows.map(r => r[1])));
    // 영웅마다 같은 값으로 붙는 효과는 검사 줄 하나로 보여 준다
    const twin: Record<string, string> = {
      'archer.power': 'sword.power', 'mage.power': 'sword.power', 'archer.halfWidth': 'sword.halfWidth', 'mage.radius': 'sword.halfWidth', 'archer.pierceKeep': 'sword.keep',
    };
    for (const r of data.relics) for (const e of r.effects) {
      const lead = twin[e.stat];
      expect(shown.has(lead ?? e.stat), `${r.id} ${e.stat}`).toBe(true);
      if (lead) expect(r.effects.find(x => x.stat === lead), r.id).toMatchObject({ op: e.op, value: e.value });
    }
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
