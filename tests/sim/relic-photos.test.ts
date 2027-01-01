import { describe, expect, it } from 'vitest';
import { catBarred } from '../../src/sim/cat-dash';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { photoSpot, photoWaiting, pickPhotos } from '../../src/sim/relic-photos';
import { loadProgress, saveProgress, temporaryStorage } from '../../src/save/save';

describe('relic photos', () => {
  const relic = GAME_DATA.relics.find(r => r.source.kind === 'landmark')!, at = photoSpot(relic, GAME_DATA);
  it('lies where the cat can walk', () => {
    for (const r of GAME_DATA.relics) { const s = photoSpot(r, GAME_DATA); expect(catBarred(s.wx, s.wy, GAME_DATA), r.id).toBe(false); }
  });
  it('waits for the cat only after the relic is found, and only once', () => {
    const p = newProgress();
    expect(pickPhotos(p, GAME_DATA, at.wx, at.wy)).toEqual([]);
    p.landmarksDone.push(relic.source.id);
    expect(photoWaiting(relic, p)).toBe(true);
    expect(pickPhotos(p, GAME_DATA, at.wx + 30, at.wy)).toEqual([]);
    expect(pickPhotos(p, GAME_DATA, at.wx + 3, at.wy)).toEqual([relic]);
    expect(pickPhotos(p, GAME_DATA, at.wx, at.wy)).toEqual([]);
    const kv = temporaryStorage();
    saveProgress(kv, p);
    expect(loadProgress(kv, GAME_DATA).photos).toEqual([relic.id]);
  });
});
