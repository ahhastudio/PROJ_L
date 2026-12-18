import { expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { PILE_RELICS, RelicPile } from '../../src/render/relic-pile';

it('마당 유물 더미는 가진 유물만 놓고, 모델이 있는 유물이 없으면 상자도 두지 않는다', () => {
  for (const id of PILE_RELICS) expect(data.relics.some(r => r.id === id)).toBe(true);
  const pile = new RelicPile();
  pile.set(['gold_ring']);
  expect(pile.root.visible).toBe(false);
  pile.set(['steel_longsword', 'gold_ring']);
  expect(pile.root.visible).toBe(true);
  const shown = () => pile.root.children.filter(c => c.visible).length;
  expect(shown()).toBe(2);
  pile.set(data.relics.map(r => r.id));
  expect(shown()).toBe(1 + PILE_RELICS.length);
  pile.set([]);
  expect(pile.root.visible).toBe(false);
});
