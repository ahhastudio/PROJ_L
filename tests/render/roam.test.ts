import { describe, expect, it } from 'vitest';
import { ROAM_SPOTS, Roam } from '../../src/render/roam';
import { GAME_DATA } from '../../src/sim/data';
import { Rng } from '../../src/sim/rng';

const make = (seed = 1) => { const r = new Rng(seed); return new Roam(() => r.next()); };
const FAR = { x: 999, y: 999 };
const at = (r: Roam, c: 'archer' | 'mage' | 'priest') => ROAM_SPOTS.indexOf(r.spot(c));

describe('Roam: 동료는 마당에서 제멋대로 논다', () => {
  it('자리는 모두 울타리 안, 집 밖이다', () => {
    for (const s of ROAM_SPOTS) {
      const d = Math.hypot(s.x, s.y);
      expect(d).toBeGreaterThan(GAME_DATA.balance.houseRadius + 0.7);
      expect(d).toBeLessThan(GAME_DATA.balance.yardRadius - 0.7);
    }
  });

  it('저마다 다른 자리에 머물다가, 때가 되면 다른 자리로 옮긴다', () => {
    const r = make();
    const seen = new Set<number>();
    for (let i = 0; i < 3000; i++) {
      const now = (['archer', 'mage', 'priest'] as const).map((c) => { r.step(c, true, 0.1, FAR); return at(r, c); });
      expect(new Set(now).size).toBe(3);
      seen.add(now[0]);
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('도착하기 전에는 자리를 바꾸지 않는다', () => {
    const r = make(), s = r.spot('mage');
    for (let i = 0; i < 1000; i++) r.step('mage', false, 0.1, FAR);
    expect(r.spot('mage')).toBe(s);
  });

  it('주인공이 선 자리 가까이로는 옮기지 않는다', () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = make(seed), hero = ROAM_SPOTS[2], s = r.spot('mage');
      while (r.spot('mage') === s) r.step('mage', true, 0.5, hero);
      const to = r.spot('mage');
      expect(Math.hypot(to.x - hero.x, to.y - hero.y)).toBeGreaterThan(3);
    }
  });
});
