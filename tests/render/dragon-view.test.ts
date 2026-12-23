import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { dragonHeight, dragonSpan } from '../../src/render/dragon-view';
import { NEST } from '../../src/render/hill';

const { hover } = GAME_DATA.balance.dragon, home = GAME_DATA.wonders.find(w => w.id === 'dragon')!, far = Math.hypot(home.x, home.y);
const path = Array.from({ length: 80 }, (_, i) => far + (hover - far) * i / 79);

describe('날아오는 용의 모습', () => {
  it('둥지에서 솟구쳐 높은 하늘로 온다: 마당에서 올려다보면 위쪽 안내에 가리지 않을 만큼 높다', () => {
    expect(dragonHeight(far)).toBeGreaterThan(NEST);
    for (const r of path.filter(r => r < far - 1100)) {
      const rise = dragonHeight(r) / r;
      expect(rise).toBeGreaterThan(.2);
      expect(rise).toBeLessThan(.3);
    }
  });

  it('다가올수록 커 보이고, 막판 전에는 하늘을 덮지 않는다', () => {
    const looks = path.map(r => dragonSpan(r) / r);
    for (let i = 1; i < looks.length; i++) expect(looks[i]).toBeGreaterThan(looks[i - 1] - 1e-3);
    expect(dragonSpan(1400) / 1400).toBeLessThan(.17);
    expect(dragonSpan(hover) / hover).toBeGreaterThan(.3);
  });
});
