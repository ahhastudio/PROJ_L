import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { createProjectile, stepProjectile } from '../../src/sim/projectiles';
import { newProgress } from '../../src/sim/progress';
import { computeStats, SAVE_CAP } from '../../src/sim/stats';
import type { Monster, PartyStats, SimEvent } from '../../src/sim/types';

const b = GAME_DATA.balance;

/** 힘 100, 폭 3, 언데드 2배, 힘 절약 50%, 성역 없음(reach 0). */
function stats(reach = 0): PartyStats {
  const s = computeStats({ ...newProgress(), levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, main: 'priest' }, GAME_DATA);
  return { ...s, flightSpeed: 1000, priest: { reach, powerSave: 0.25, undeadDps: 0, power: 100, halfWidth: 3, undeadMult: 2, keep: 0.5 } };
}

function mk(hp: number, over: Partial<Monster> = {}): Monster {
  return {
    id: 1, key: 't', type: 't', d: 50, x: 0, wx: 0, wy: 50, hp, maxHp: hp, gold: 3, radius: 0.5, height: 2,
    undead: false, blocksRoad: false, alive: true, burned: false, ...over,
  };
}

function wave(m: Monster, s = stats()) {
  const p = createProjectile(1, 'priest', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
  const out: SimEvent[] = [];
  stepProjectile(p, [m], s, b, 0.1, 0, out);
  return { p, out, m };
}

describe('priest light wave', () => {
  it('cuts through like a sword wave, spending power reduced by keep', () => {
    const { p, m, out } = wave(mk(40));
    expect(m.alive).toBe(false);
    expect(p.alive).toBe(true);
    expect(p.power).toBeCloseTo(80);            // 100 - 40 x 0.5
    expect(out.find((e) => e.type === 'kill')).toMatchObject({ by: 'priest' });
  });

  it('hurts the undead undeadMult times as much for the same power', () => {
    const { p, m } = wave(mk(40, { undead: true }));
    expect(m.alive).toBe(false);
    expect(p.power).toBeCloseTo(90);            // 40 체력 = 힘 20어치, x 0.5
    expect(wave(mk(150)).m.alive).toBe(true);
    expect(wave(mk(150, { undead: true })).m.alive).toBe(false);
  });

  it('stacks with the burned bonus', () => {
    const s = stats();
    s.combo = { ...s.combo, shatter: 0.5 };
    expect(wave(mk(60, { undead: true, burned: true }), s).p.power).toBeCloseTo(90);   // 60 / (2 x 1.5) x 0.5
  });

  it('saves power inside its own sanctuary', () => {
    expect(wave(mk(40), stats(150)).p.power).toBeCloseTo(85);   // 100 - 40 x 0.5 x 0.75
  });

  it('reaches halfWidth plus the monster radius sideways', () => {
    expect(wave(mk(40, { x: 3.4 })).m.alive).toBe(false);
    expect(wave(mk(40, { x: 3.6 })).m.alive).toBe(true);
  });

  it('the undead bonus is the wave\'s alone', () => {
    const s = { ...stats(), sword: { power: 100, halfWidth: 3 } };
    const p = createProjectile(1, 'sword', { ox: 0, oy: 0, bearing: 0, chargeRatio: 1, pitch: 0 }, s, b, 0);
    stepProjectile(p, [mk(40, { undead: true })], s, b, 0.1, 0, []);
    expect(p.power).toBeCloseTo(60);
  });
});

describe('priest wave nodes', () => {
  const grown = (levels: Record<string, number>) => computeStats({ ...newProgress(), levels }, GAME_DATA).priest;
  const base = grown({});

  it('power, width, undead damage and thrift grow with their nodes', () => {
    expect(base).toMatchObject({ power: 120, halfWidth: 3.5, undeadMult: 1.5, keep: 0 });
    expect(grown({ priest_wave: 2 }).power).toBeCloseTo(240);
    expect(grown({ priest_wave: 1, priest_wave2: 2 }).power).toBeCloseTo(180 * 1.25 ** 2);
    expect(grown({ priest_wide: 2 }).halfWidth).toBeCloseTo(4.3);
    expect(grown({ priest_smite: 2 }).undeadMult).toBeCloseTo(2.1);
    expect(grown({ priest_calm: 5 }).keep).toBeCloseTo(0.3);
  });

  it('thrift is capped', () => {
    expect(grown({ priest_calm: 100 }).keep).toBe(SAVE_CAP);
  });
});
