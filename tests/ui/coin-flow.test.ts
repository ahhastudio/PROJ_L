import { describe, expect, it } from 'vitest';
import { CoinFlow, MAX_COINS } from '../../src/ui/coin-flow';

const mk = () => new CoinFlow(() => 0.5);
const fly = (c: CoinFlow, seconds: number) => {
  let got = 0;
  for (let i = 0; i < seconds * 60; i++) got += c.update(1 / 60);
  return got;
};

describe('CoinFlow: 금화가 터진 자리에서 튀어나와 골드 표시로 빨려 간다', () => {
  it('닿기 전에는 pending, 닿으면 금액을 돌려준다', () => {
    const c = mk();
    c.add(12, 100, 200);
    expect(c.pending).toBe(12);
    expect(c.update(0.1)).toBe(0);
    expect(fly(c, 2)).toBe(12);
    expect(c.pending).toBe(0);
    expect(c.coins).toHaveLength(0);
  });

  it('터진 자리에서 시작해 과녁에서 끝난다', () => {
    const c = mk();
    c.add(1, 100, 200);
    expect(c.at(c.coins[0], 900, 20)).toMatchObject({ x: 100, y: 200 });
    c.coins[0].t = 99;
    expect(c.at(c.coins[0], 900, 20)).toMatchObject({ x: 900, y: 20 });
  });

  it('금화가 너무 많으면 합치되 금액은 잃지 않는다', () => {
    const c = mk();
    for (let i = 0; i < MAX_COINS * 3; i++) c.add(2, 0, 0);
    expect(c.coins.length).toBe(MAX_COINS);
    expect(c.pending).toBe(MAX_COINS * 6);
    expect(fly(c, 3)).toBe(MAX_COINS * 6);
  });

  it('clear: 날던 금화를 거둔다', () => {
    const c = mk();
    c.add(5, 0, 0);
    c.clear();
    expect(c.pending).toBe(0);
  });
});
