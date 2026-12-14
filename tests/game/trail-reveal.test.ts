import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { loadFog } from '../../src/sim/fog';
import { TrailReveal } from '../../src/trail-reveal';
import type { Projectile } from '../../src/sim/types';

const shot = (d: number, alive: boolean): Projectile => ({
  id: 1, cls: 'sword', d, x: 0, ox: 0, oy: 0, bearing: 0, power: 1, skipUntilD: 0, alive, blast: 0,
  h0: 1, slope: 0, endD: 2000, endReason: null,
});

describe('TrailReveal', () => {
  it('한 프레임 안에 날아가 끝난 기술도 발사 지점부터 끝난 자리까지 밝힌다', () => {
    const fog = loadFog('', GAME_DATA);
    const reveal = new TrailReveal();
    const p = shot(900, false);
    expect(fog.seen(0, 850)).toBe(false);
    expect(reveal.update(fog, [p])).toBe(true);
    expect(fog.seen(0, 500)).toBe(true);
    expect(fog.seen(0, 850)).toBe(true);
    // 끝난 기술은 한 번만 다룬다
    expect(reveal.update(fog, [p])).toBe(false);
  });

  it('날아가는 동안 지난 프레임 자리에서 이어 밝힌다', () => {
    const fog = loadFog('', GAME_DATA);
    const reveal = new TrailReveal();
    const p = shot(300, true);
    reveal.update(fog, [p]);
    expect(fog.seen(0, 250)).toBe(true);
    p.d = 700;
    reveal.update(fog, [p]);
    expect(fog.seen(0, 650)).toBe(true);
  });
});
