import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { heroSheet, sheetValue } from '../../src/ui/hero-sheet';

const at = (levels: Record<string, number>) => ({ ...newProgress(), levels });
const card = (cards: ReturnType<typeof heroSheet>, cls: string) => cards.find((c) => c.cls === cls)!;

describe('영웅 상태표', () => {
  it('영웅 넷과 파티 카드, 처음에는 검사만 고용', () => {
    const cards = heroSheet(newProgress(), GAME_DATA);
    expect(cards.map((c) => c.cls)).toEqual(['sword', 'archer', 'mage', 'priest', 'party']);
    expect(cards.filter((c) => c.hired).map((c) => c.cls)).toEqual(['sword', 'party']);
    expect(card(cards, 'sword').rows[0]).toEqual({ label: 'Power', unit: 'power', now: GAME_DATA.classes.sword.power });
  });

  it('영웅마다 특기 줄이 있다: 관통·폭발·축복', () => {
    const cards = heroSheet(at({ archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }), GAME_DATA);
    expect(card(cards, 'archer').rows.map((r) => r.label)).toContain('Power kept when piercing');
    expect(card(cards, 'mage').rows.map((r) => r.label)).toContain('Blast radius');
    expect(card(cards, 'priest').rows.map((r) => r.label)).toEqual(['Blessing power', 'Blessing speed', 'Blessing range', 'Blessing time', 'Visits the hero every', 'Blessing shared']);
    expect(cards.every((c) => c.hired)).toBe(true);
  });

  it('노드를 미리 보면 한 레벨 올린 값이 바뀌는 줄에만 붙는다', () => {
    const cards = heroSheet(at({ sword_root: 1 }), GAME_DATA, 'sword_root');
    const sword = card(cards, 'sword');
    expect(sword.rows[0]).toMatchObject({ now: 40, next: 50 });
    expect(sword.rows.slice(1).every((r) => r.next === undefined)).toBe(true);
    expect(card(cards, 'archer').rows.every((r) => r.next === undefined)).toBe(true);
  });

  it('고용 노드를 미리 보면 그 영웅이 고용된 것으로 보인다', () => {
    expect(card(heroSheet(newProgress(), GAME_DATA, 'archer_unlock'), 'archer').hired).toBe(true);
  });

  it('최대 레벨 노드는 미리 보기가 없다', () => {
    const cards = heroSheet(at({ sword_root: 10 }), GAME_DATA, 'sword_root');
    expect(card(cards, 'sword').rows[0].next).toBeUndefined();
  });

  it('궁수 카드: Type 줄, Multishot을 열면 Arrows·Fan 줄', () => {
    const labels = (levels: Record<string, number>, extra = {}) =>
      card(heroSheet({ ...at(levels), ...extra }, GAME_DATA), 'archer').rows;
    const before = labels({ archer_unlock: 1 });
    expect(before.map((r) => r.label)).toContain('Type');
    expect(before.map((r) => r.label)).not.toContain('Arrows');
    expect(before.map((r) => r.label)).toContain('Siege Arrow');
    expect(sheetValue('type', before.find((r) => r.label === 'Type')!.now)).toBe('Pierce');
    const multi = labels({ archer_unlock: 1, archer_multi: 1 }, { archerMode: 'multi' });
    expect(sheetValue('type', multi.find((r) => r.label === 'Type')!.now)).toBe('Multishot');
    expect(multi.find((r) => r.label === 'Arrows')).toMatchObject({ unit: 'count', now: 3 });
    expect(multi.find((r) => r.label === 'Fan')).toMatchObject({ unit: 'deg', now: 12 });
    const both = labels({ archer_unlock: 1, archer_multi: 1, archer_final: 5 });
    expect(sheetValue('type', both.find((r) => r.label === 'Type')!.now)).toBe('Both');
  });

  it('값 글자', () => {
    expect(sheetValue('power', 346.4)).toBe('346');
    expect(sheetValue('power', 346.6)).toBe('347');
    expect(sheetValue('pct', 0.25)).toBe('25%');
    expect(sheetValue('x', 4)).toBe('×4');
    expect(sheetValue('x', 1.15)).toBe('×1.15');
    expect(sheetValue('m', 4)).toBe('4m');
    expect(sheetValue('m', 5.25)).toBe('5.3m');
    expect(sheetValue('s', 1.5)).toBe('1.5s');
    expect(sheetValue('count', 4)).toBe('4');
    expect(sheetValue('deg', 12)).toBe('12°');
  });
});
