import { expect, it } from 'vitest';
import { blessingStyle } from '../../src/render/blessing-style';
import { GAME_DATA as data } from '../../src/sim/data';
import { buyNode, newProgress } from '../../src/sim/progress';

it('성직자 고용 직후 세 축복을 독립적으로 구매해 연출실의 여덟 색을 만든다', () => {
  const colors = ['#eeeaff', '#ff2343', '#1676ff', '#ab49ff', '#20df57', '#ff7224', '#00e4dc', '#ffc01b'];
  for (let mask = 0; mask < 8; mask++) {
    const p = newProgress();
    p.gold = 100000;
    for (const id of ['sword_root', 'common_flight', 'priest_unlock', 'priest_long', 'priest_often']) {
      expect(buyNode(p, id, data), id).toBe(true);
    }
    ['priest_pray', 'priest_hum', 'priest_open'].forEach((id, i) => {
      if (mask & (1 << i)) expect(buyNode(p, id, data), id).toBe(true);
    });
    expect(blessingStyle(data.nodes, p.levels)).toMatchObject({ mask, color: colors[mask] });
  }
});

it('성직자 강화는 축복 전용이며 최대로 올리면 금색 광륜이 완성된다', () => {
  const buffs = data.nodes.filter(n => n.branch === 'priest' && n.id !== 'priest_unlock' && n.effects.some(e => e.stat.startsWith('bless.')));
  for (const n of buffs) expect(n.effects.every(e => e.stat.startsWith('bless.')), n.id).toBe(true);
  const max = Object.fromEntries(buffs.map(n => [n.id, n.maxLevel]));
  expect(blessingStyle(data.nodes, max)).toMatchObject({ mask: 7, strength: 1 });
});
