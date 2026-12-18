import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { Population, PORTAL_INTERVAL, PORTAL_MIX, WORLD_TOTAL } from '../../src/sim/population';
import { monsterHp } from '../../src/sim/spawn';
import { YardVisitors } from '../../src/sim/yard-visitors';

const ids = (w: Population, from = WORLD_TOTAL, n = 40 * 9) => Array.from({ length: n }, (_, k) => from + k).filter(id => w.alive(id));

describe('포탈 증원의 종 구성', () => {
  it('무리마다 고블린 32 + 방면 종 8이고, 저장을 다시 읽어도 종이 같다', () => {
    const w = new Population(data);
    w.step(PORTAL_INTERVAL * 3 + .1, false);
    const spawned = ids(w);
    expect(spawned.length).toBe(360);
    const kinds = new Map<string, number>();
    for (const id of spawned) kinds.set(w.species(id), (kinds.get(id >= 0 ? w.species(id) : '') ?? 0) + 1);
    expect(kinds.get('goblin')).toBe(9 * 32);
    for (const kind of PORTAL_MIX) expect(kinds.get(kind)).toBe(3 * 8);
    const again = new Population(data, JSON.parse(JSON.stringify(w.save([]))));
    expect(spawned.map(id => again.species(id))).toEqual(spawned.map(id => w.species(id)));
  });

  it('섞인 종 이전의 저장은 이미 나온 고블린을 그대로 두고 그 뒤 물결부터 섞는다', () => {
    const w = new Population(data);
    w.step(PORTAL_INTERVAL * 2 + .1, false);
    const old = JSON.parse(JSON.stringify(w.save([])));
    delete old.portals.mixFrom;
    const loaded = new Population(data, old);
    const before = ids(loaded);
    expect(before.every(id => loaded.species(id) === 'goblin')).toBe(true);
    loaded.step(PORTAL_INTERVAL, false);
    const after = ids(loaded, WORLD_TOTAL + before.length, 120);
    expect(after.length).toBe(120);
    expect(after.some(id => loaded.species(id) !== 'goblin')).toBe(true);
    expect(ids(loaded).filter(id => id < WORLD_TOTAL + before.length).every(id => loaded.species(id) === 'goblin')).toBe(true);
  });

  it('처음 무리에서는 고블린만, 증원에서는 섞인 종까지 마당으로 와서 마당 거리의 체력을 쓴다', () => {
    const w = new Population(data);
    w.portalSpeed = 40;
    const v = new YardVisitors(data, [], w);
    expect(v.guests.filter(g => g.monster.alive).every(g => g.monster.type === 'goblin')).toBe(true);
    for (let t = 0; t < 900; t++) { w.step(1, false); v.step(1, 0, 11.5, 0, false, false); }
    const guests = v.guests.filter(g => g.monster.alive);
    const mixed = guests.filter(g => g.monster.type !== 'goblin');
    expect(mixed.length).toBeGreaterThan(0);
    for (const g of mixed) {
      expect(g.monster.worldId!).toBeGreaterThanOrEqual(WORLD_TOTAL);
      expect(g.monster.maxHp).toBeLessThanOrEqual(monsterHp(g.monster.type, 78, data) * data.balance.field.hp + 1e-9);
      expect(g.monster.demonic).toBe(data.monsters[g.monster.type].demonic);
    }
    const saved = JSON.parse(JSON.stringify(w.save(v.guests.map(g => g.monster), v.saveTroops())));
    const w2 = new Population(data, saved);
    const v2 = new YardVisitors(data, [], w2, saved);
    const pick = (y: YardVisitors) => y.guests.filter(g => g.monster.alive).map(g => [g.monster.worldId, g.monster.type, g.monster.maxHp, g.monster.gold]);
    expect(pick(v2)).toEqual(pick(v));
  }, 60_000);
});
