import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';
import type { Monster, PartyStats, SimEvent } from '../../src/sim/types';

const b = GAME_DATA.balance;

/** 힘 100, 폭 3, 악마속성 2배, 성역 없음(reach 0). */
function stats(reach = 0): PartyStats {
  const s = computeStats({ ...newProgress(), levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, main: 'priest' }, GAME_DATA);
  return { ...s, flightSpeed: 1000, priest: { reach, powerSave: 0.25, demonDps: 0, power: 100, halfWidth: 3, demonMult: 2, range: 1e5 } };
}

function mk(hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: 1, key: 't', type: 't', d: 50, x: 0, wx: 0, wy: 50, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    demonic: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}

function wave(m: Monster, s = stats()) {
  const p = createProjectile(1, 'priest', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
  const out: SimEvent[] = [];
  stepProjectile(p, [m], s, b, 0.1, 0, out);
  return { p, out, m };
}

describe('priest light wave', () => {
  it('never spends its power, whatever it kills', () => {
    const { p, m, out } = wave(mk(40));
    expect(m.alive).toBe(false);
    expect(p.power).toBe(100);
    expect(out.find((e) => e.type === 'kill')).toMatchObject({ by: 'priest' });
  });

  it('hurts the demonic demonMult times as much, stacking with the burned bonus', () => {
    expect(wave(mk(150)).m.hp).toBe(50);
    expect(wave(mk(250, { demonic: true })).m.hp).toBe(50);
    const s = stats();
    s.combo = { ...s.combo, shatter: 0.5 };
    expect(wave(mk(350, { demonic: true, burned: true }), s).m.hp).toBe(50);
  });

  it('reaches halfWidth plus the monster radius sideways', () => {
    expect(wave(mk(40, { x: 3.4 })).m.alive).toBe(false);
    expect(wave(mk(40, { x: 3.6 })).m.alive).toBe(true);
  });

  it('the demonic bonus is the wave\'s alone', () => {
    const s = { ...stats(), sword: { power: 100, halfWidth: 3, keep: 0 } };
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
    stepProjectile(p, [mk(40, { demonic: true })], s, b, 0.1, 0, []);
    expect(p.power).toBeCloseTo(60);
  });
});

describe('priest wave nodes', () => {
  const grown = (levels: Record<string, number>) => computeStats({ ...newProgress(), levels }, GAME_DATA).priest;
  const base = grown({});

  it('power, width, demonic damage and range grow with their nodes', () => {
    expect(base).toMatchObject({ power: 12, halfWidth: 3, demonMult: 4, range: 800 });
    expect(grown({ priest_wave: 2 }).power).toBeCloseTo(24);
    expect(grown({ priest_wave: 1, priest_wave2: 2, priest_noon: 1 }).power).toBeCloseTo(18 * 1.5 ** 2 * 2);
    expect(grown({ priest_wide: 2 }).halfWidth).toBeCloseTo(4.4);
    expect(grown({ priest_smite: 2 }).demonMult).toBeCloseTo(5.6);
    expect(grown({ priest_calm: 2 }).range).toBeCloseTo(800 * 1.3 ** 2);
  });
});
