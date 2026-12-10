import { describe, expect, it } from 'vitest';
import { GAME_DATA as D } from '../../src/sim/data';
import { applyRaidResult, newProgress, setMain } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import { computeStats } from '../../src/sim/stats';
import { CLASS_ORDER, type Progress } from '../../src/sim/types';
import { loadProgress, saveProgress, SAVE_KEY, type KV } from '../../src/save/save';

const ALL = { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 };
const P = (levels: Record<string, number> = {}, over: Partial<Progress> = {}): Progress =>
  ({ ...newProgress(), levels: { ...levels }, ...over });

describe('main hero: stats', () => {
  it('a new game starts with the sword', () => {
    expect(newProgress().main).toBe('sword');
    expect(computeStats(P(), D).main).toBe('sword');
  });

  it('uses the saved main when that class can act', () => {
    expect(computeStats(P(ALL, { main: 'priest' }), D).main).toBe('priest');
  });

  it('falls back to the sword when the saved main is not hired', () => {
    expect(computeStats(P({}, { main: 'mage' }), D).main).toBe('sword');
  });

  it('while the main cleans the house (old saves) the first active class stands in', () => {
    const p = P(ALL, { main: 'sword', cleanup: { classes: ['sword'], remaining: 30 } });
    expect(computeStats(p, D).main).toBe('archer');
  });

  it('is still defined when everybody is cleaning', () => {
    const p = P(ALL, { cleanup: { classes: [...CLASS_ORDER], remaining: 30 } });
    expect(computeStats(p, D).main).toBe('sword');
  });
});

describe('setMain', () => {
  it('switches to a hired class', () => {
    const p = P(ALL);
    expect(setMain(p, 'mage', D)).toBe(true);
    expect(p.main).toBe('mage');
  });

  it('refuses a class that is not hired, leaving the main alone', () => {
    const p = P();
    expect(setMain(p, 'mage', D)).toBe(false);
    expect(p.main).toBe('sword');
  });

  it('refuses a class that is cleaning the house', () => {
    const p = P(ALL, { cleanup: { classes: ['mage'], remaining: 30 } });
    expect(setMain(p, 'mage', D)).toBe(false);
    expect(p.main).toBe('sword');
  });
});

describe('a failed raid', () => {
  it('never sends the main hero to clean', () => {
    for (let s = 1; s <= 50; s++) {
      const picked = applyRaidResult(P(ALL, { main: 'mage' }), false, 0, CLASS_ORDER, D, new Rng(s));
      expect(picked).toHaveLength(2);
      expect(picked).not.toContain('mage');
    }
  });

  it('with two heroes sends the companion', () => {
    const p = P({ archer_unlock: 1 }, { main: 'archer' });
    expect(applyRaidResult(p, false, 0, ['sword', 'archer'], D, new Rng(3))).toEqual(['sword']);
  });
});

describe('main hero: save', () => {
  function kvWith(over: Record<string, unknown>): KV {
    let raw: string | null = JSON.stringify({ ...newProgress(), ...over });
    return { getItem: (k) => (k === SAVE_KEY ? raw : null), setItem: (_k, v) => { raw = v; }, removeItem: () => { raw = null; } };
  }

  it('round-trips', () => {
    const kv = kvWith({});
    saveProgress(kv, P({ archer_unlock: 1 }, { main: 'archer' }));
    expect(loadProgress(kv, D).main).toBe('archer');
  });

  it('a bad or missing value means the sword and keeps the rest of the save', () => {
    for (const bad of ['wizard', 'union', 3, null, undefined]) {
      const p = loadProgress(kvWith({ main: bad, gold: 77 }), D);
      expect(p.main).toBe('sword');
      expect(p.gold).toBe(77);
    }
  });
});
