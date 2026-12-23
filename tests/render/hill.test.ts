import { describe, expect, it } from 'vitest';
import { NEST, NEST_SIZE, flightHeight, flightSlope, hillLift } from '../../src/render/hill';
import { GAME_DATA } from '../../src/sim/data';

const home = GAME_DATA.wonders.find(w => w.id === 'dragon')!, far = Math.hypot(home.x, home.y);
const low = { h0: 1, slope: 0, ox: 0, oy: 0, bearing: Math.atan2(home.x, home.y) };

describe('둥지 산을 타고 오르는 공격', () => {
  it('산에서 멀면 그대로 낮게 날고, 용 앞에서는 봉우리 위에 올라와 있다', () => {
    for (const d of [0, 500, 1500]) expect(flightHeight(low, d)).toBe(1);
    expect(flightHeight(low, far - GAME_DATA.balance.dragon.front)).toBeGreaterThan(NEST);
    expect(flightHeight(low, far + 1500)).toBe(1);
  });

  it('산비탈(반지름 450 → 255, 높이 156에 배율) 속으로 들어가지 않는다', () => {
    for (let r = 0; r < 1400; r += 10) {
      const slope = Math.max(0, Math.min(1, (450 * NEST_SIZE - r) / (195 * NEST_SIZE))) * NEST;
      expect(hillLift(home.x + r, home.y), `${r}m`).toBeGreaterThanOrEqual(slope);
    }
  });

  it('끊기지 않고 완만하게 오른다', () => {
    for (let d = 10; d < far + 1400; d += 10) {
      const rise = (flightHeight(low, d) - flightHeight(low, d - 10)) / 10;
      expect(Math.abs(rise)).toBeLessThan(.4);
      expect(flightSlope(low, d - 5)).toBeCloseTo(rise, 1);
    }
  });

  it('하늘로 쏜 공격은 제 기울기를 지킨다', () => {
    const up = { ...low, slope: .3 };
    expect(flightHeight(up, far)).toBeCloseTo(1 + far * .3, 6);
    expect(flightSlope(up, far - 600)).toBe(.3);
  });
});
