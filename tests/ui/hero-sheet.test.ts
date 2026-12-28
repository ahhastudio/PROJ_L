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
    expect(card(cards, 'priest').rows.map((r) => r.label)).toEqual(['Blessing power', 'Blessing speed', 'Blessing range', 'Blessing time', 'Visits the hero every', 'Blessing shared', 'Holy grenade']);
    expect(cards.every((c) => c.hired)).toBe(true);
  });

  it('습격 줄은 기본값에선 없고 노드를 사면 나타난다', () => {
    const labels = (cls: string, lv: Record<string, number>) => card(heroSheet(at(lv), GAME_DATA), cls).rows.map((r) => r.label);
    expect(labels('sword', {})).not.toContain('Raid heavy swing');
    expect(labels('mage', { mage_unlock: 1 })).not.toContain('Raid burning ground');
    expect(labels('mage', { mage_unlock: 1 })).not.toContain('Raid wildfire reach');
    for (const l of ['Raid slow zone', 'Raid slow', 'Raid judgment']) expect(labels('priest', { priest_unlock: 1 })).not.toContain(l);
    expect(labels('archer', { archer_unlock: 1 })).not.toContain('Raid range');
    const cards = heroSheet(at({ archer_unlock: 1, sword_swing: 5, sword_shove: 3, archer_ricochet: 2, archer_tower: 2, mage_unlock: 1, mage_scorch: 3, mage_wildfire: 2, priest_unlock: 1, priest_lullaby: 2, priest_judgment: 2 }), GAME_DATA);
    const row = (cls: string, label: string) => card(cards, cls).rows.find((r) => r.label === label);
    expect(row('sword', 'Raid heavy swing')).toMatchObject({ unit: 'pct' });
    expect(row('sword', 'Raid heavy swing')!.now).toBeCloseTo(2.0, 9);
    expect(row('mage', 'Raid burning ground')).toMatchObject({ unit: 's', now: 3 });
    expect(row('mage', 'Raid wildfire reach')).toMatchObject({ unit: 'm', now: 3 });
    expect(row('priest', 'Raid slow zone')).toMatchObject({ unit: 'x' });
    expect(row('priest', 'Raid slow zone')!.now).toBeCloseTo(1.1 ** 2, 9);
    expect(row('priest', 'Raid slow')!.now).toBeCloseTo(0.93 ** 2, 9);
    expect(row('priest', 'Raid judgment')).toMatchObject({ unit: 'pct' });
    expect(row('priest', 'Raid judgment')!.now).toBeCloseTo(0.12, 9);
    expect(row('sword', 'Raid shove')).toMatchObject({ unit: 'm', now: 6 });
    expect(row('archer', 'Raid wall bounces')?.now).toBe(2);
    expect(row('archer', 'Raid range')).toMatchObject({ unit: 'x' });
    expect(row('archer', 'Raid range')!.now).toBeCloseTo(1.06 ** 2, 9);
  });

  it('습격 노드를 미리 보면 숨겨진 줄이 next와 함께 나타난다', () => {
    const r = card(heroSheet(at({ sword_edge: 1 }), GAME_DATA, 'sword_swing'), 'sword').rows.find((x) => x.label === 'Raid heavy swing');
    expect(r).toMatchObject({ now: 0 });
    expect(r!.next).toBeCloseTo(0.4, 9);
  });

  it('노드를 미리 보면 한 레벨 올린 값이 바뀌는 줄에만 붙는다', () => {
    const cards = heroSheet(at({ sword_root: 1 }), GAME_DATA, 'sword_root');
    const sword = card(cards, 'sword');
    expect(sword.rows[0]).toMatchObject({ now: 15, next: 25 });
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

  it('값 글자', () => {
    expect(sheetValue('power', 346.4)).toBe('346');
    expect(sheetValue('power', 346.6)).toBe('347');
    expect(sheetValue('pct', 0.25)).toBe('25%');
    expect(sheetValue('x', 4)).toBe('×4');
    expect(sheetValue('x', 1.15)).toBe('×1.15');
    expect(sheetValue('m', 4)).toBe('4m');
    expect(sheetValue('m', 5.25)).toBe('5.3m');
    expect(sheetValue('s', 1.5)).toBe('1.5s');
  });
});
