import { describe, expect, it } from 'vitest';
import { CoinFlow, COIN_LIFE, GoldRoll, MAX_COINS, gainHeat } from '../../src/ui/coin-flow';

describe('CoinFlow: 금화는 터진 자리에서 톡 튀었다가 사라진다', () => {
  it('화면을 가로지르지 않고 제자리 가까이에서 끝난다', () => {
    for (const r of [0, .5, 1]) {
      const c = new CoinFlow(() => r);
      c.add(400, 300);
      const coin = c.coins[0];
      expect(c.at(coin)).toMatchObject({ x: 400, y: 300 });
      for (; coin.t < COIN_LIFE; coin.t += .02) {
        const p = c.at(coin);
        expect(Math.hypot(p.x - 400, p.y - 300)).toBeLessThan(90);
      }
      expect(c.at(coin).scale).toBe(0);
      c.update(0);
      expect(c.coins).toHaveLength(0);
    }
  });

  it('많이 부숴도 화면을 덮지 않는다', () => {
    const c = new CoinFlow();
    for (let i = 0; i < 100; i++) c.add(0, 0);
    expect(c.coins).toHaveLength(MAX_COINS);
  });
});

describe('GoldRoll: 보유 골드가 굴러 올라간다', () => {
  it('처음 값은 바로, 번 돈은 굴러서, 쓴 돈은 바로 보인다', () => {
    let ticks = 0;
    const g = new GoldRoll(() => { ticks++; });
    expect(g.step(500, .016)).toBe(500);
    const first = g.step(1500, .016);
    expect(first).toBeGreaterThan(500);
    expect(first).toBeLessThan(1500);
    let last = first;
    for (let i = 0; i < 60; i++) { const v = g.step(1500, .016); expect(v).toBeGreaterThanOrEqual(last); last = v; }
    expect(last).toBe(1500);
    expect(ticks).toBeGreaterThan(2);
    expect(ticks).toBeLessThan(10);
    expect(g.step(200, .016)).toBe(200);
    g.snap();
    expect(g.step(9000, .016)).toBe(9000);
  });
});

it('가진 돈에 견주어 많이 벌수록 뜨겁다', () => {
  expect([[5, 10_000], [1000, 10_000], [3000, 10_000], [6000, 10_000], [10, 10]].map(([gain, gold]) => gainHeat(gain, gold))).toEqual([0, 1, 2, 3, 1]);
});
