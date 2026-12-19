import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import type { GameData, Progress } from '../../src/sim/types';
import { OwnedKV, SAVE_KEY, loadProgress, resetProgress, saveProgress, temporaryStorage, type KV } from '../../src/save/save';

const DATA: GameData = {
  ...GAME_DATA,
  nodes: [
    { id: 'root', name: 'r', desc: 'r', branch: 'sword', pos: [0, 0], requires: [], maxLevel: 2,
      baseCost: 10, costGrowth: 1.5, effects: [] },
    { id: 'other', name: 'o', desc: 'o', branch: 'sword', pos: [0, 1], requires: [], maxLevel: 5,
      baseCost: 10, costGrowth: 1.5, effects: [] },
    { id: 'third', name: 't', desc: 't', branch: 'sword', pos: [0, 2], requires: [], maxLevel: 5,
      baseCost: 10, costGrowth: 1.5, effects: [] },
  ],
};

function memKV(): KV & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, v); },
    removeItem: (k) => { store.delete(k); },
  };
}
function loadRaw(raw: string): Progress {
  const kv = memKV();
  kv.setItem(SAVE_KEY, raw);
  return loadProgress(kv, DATA);
}
function save(over: Record<string, unknown>): string {
  return JSON.stringify({ ...newProgress(), ...over });
}

describe('save', () => {
  const loadG = (raw: string) => { const kv = memKV(); kv.setItem(SAVE_KEY, raw); return loadProgress(kv, GAME_DATA); };
  it('합친 노드는 쓴 골드만큼 레벨로 바꾸고 남는 골드를 돌려준다', () => {
    const p = loadG(save({ gold: 0, levels: { archer_unlock: 1, archer_power: 10, archer_heavy: 10 } }));
    expect(p.levels.archer_power).toBe(10);
    expect(p.levels.archer_heavy).toBeUndefined();
    expect(p.gold).toBeGreaterThanOrEqual(0);
  });
  it('fletch 6 + fletch_ii 4는 골드 환산으로 archer_fletch 레벨이 되고 _ii 이동 규칙에 다시 걸리지 않는다', () => {
    const p = loadG(save({ gold: 0, levels: { archer_fletch: 6, archer_fletch_ii: 4 } }));
    expect(p.levels.archer_fletch).toBeGreaterThan(0);
    expect(p.levels.archer_fletch_ii).toBeUndefined();
    const kv = memKV();
    saveProgress(kv, p);
    expect(loadProgress(kv, GAME_DATA)).toMatchObject({ gold: p.gold, levels: p.levels });
  });
  it('새 세이브(예전 id 없음)는 그대로', () => {
    const p = loadG(save({ gold: 5, archerNodes: 2, levels: { archer_power: 3 } }));
    expect(p.levels.archer_power).toBe(3);
    expect(p.gold).toBe(5);
  });
  it('표식 없는 예전 저장은 묶음 id 하나만 있어도 골드로 환산한다', () => {
    const p = loadG(save({ gold: 0, levels: { archer_power: 3 } }));
    expect(p.levels.archer_power).toBeUndefined(); // 15+34+79=128 < 165: 새 1레벨은 못 사고 전부 환급
    expect(p.gold).toBe(128);
  });
  it('저장 결과에는 archerNodes 표식이 들어간다', () => {
    const kv = memKV();
    saveProgress(kv, newProgress());
    expect(JSON.parse(kv.store.get(SAVE_KEY)!).archerNodes).toBe(2);
  });
  // 묶음별 정확한 환산: 예전 비용표(15×2.3^l 등)로 쓴 골드를 새 노드 비용으로 다시 산다
  const spend = (b: number, g: number, n: number) => { let t = 0; for (let l = 0; l < n; l++) t += Math.floor(b * g ** l); return t; };
  const rebuy = (id: string, gold: number) => {
    const def = GAME_DATA.nodes.find(n => n.id === id)!;
    let l = 0, g = gold;
    while (l < def.maxLevel && Math.floor(def.baseCost * def.costGrowth ** l) <= g + 10) g -= Math.floor(def.baseCost * def.costGrowth ** l++);
    return { level: l, left: Math.max(0, g) };
  };
  const cases: [string, Record<string, number>, number][] = [
    ['archer_power', { archer_power: 7, archer_heavy: 4 }, spend(15, 2.3, 7) + spend(150, 2.3, 4)],
    ['archer_fletch', { archer_fletch: 6, archer_fletch_ii: 3 }, spend(40, 2.35, 6) + spend(6737.009580625001, 2.35, 3)],
    ['archer_eagle', { archer_eagle: 8, archer_eagle_ii: 5 }, spend(500, 1.9, 8) + spend(84917.81520499996, 1.9, 5)],
    ['archer_keep', { archer_keep: 8, archer_through: 2 }, spend(400, 2.55, 8) + spend(6200, 9, 2)],
  ];
  for (const [id, lv, gold] of cases) {
    it(`${id} 묶음은 예전 비용표 골드 ${'${'}id}를 새 비용으로 환산한다`.replace('${id}', id), () => {
      const want = rebuy(id, gold);
      const p = loadG(save({ gold: 0, levels: lv }));
      expect(p.levels[id]).toBe(want.level);
      expect(p.gold).toBe(want.left);
      for (const k of Object.keys(lv)) if (k !== id) expect(p.levels[k]).toBeUndefined();
    });
  }
  it('Good Swing만 환급하고 영웅 고용과 다른 강화는 보존한다', () => {
    const kv = memKV();
    const kept = { archer_unlock: 1, priest_unlock: 1, mage_unlock: 1, sword_master: 2 };
    kv.setItem(SAVE_KEY, save({ levels: { ...kept, sword_heavy: 2 } }));
    const p = loadProgress(kv, GAME_DATA);
    expect(p.gold).toBe(150 + 345);
    expect(p.levels).toEqual(kept);
    saveProgress(kv, p);
    expect(loadProgress(kv, GAME_DATA).gold).toBe(p.gold);
  });
  it('영웅별 12개로 통합하면서 사라진 네 노드만 한 번 환급한다', () => {
    const kv = memKV();
    kv.setItem(SAVE_KEY, save({ levels: { sword_stroke: 1, archer_wire: 2, mage_kindle: 1, priest_bright: 1,
      sword_center: 3, archer_fletch: 6, archer_fletch_ii: 4, mage_heavy: 2, priest_noon: 1 } }));
    const p = loadProgress(kv, GAME_DATA);
    expect(p.gold).toBeGreaterThanOrEqual(1800 + 1150 + 8050 + 40 + 300);
    // 합친 곧은 깃(6+4)은 쓴 골드로 환산되고, 새 노드에 남는 골드는 환급된다
    expect(p.levels.archer_fletch_ii).toBeUndefined();
    expect(p.levels.archer_fletch).toBeGreaterThan(0);
    expect({ ...p.levels, archer_fletch: 0 }).toEqual({ sword_center: 3, archer_fletch: 0, mage_heavy: 2, priest_noon: 1 });
    saveProgress(kv, p);
    expect(loadProgress(kv, GAME_DATA).gold).toBe(p.gold);
  });
  it('10레벨이 넘던 노드를 둘로 나누면 예전 레벨을 그대로 옮긴다(골드 환급 없음)', () => {
    const load = (raw: string) => { const kv = memKV(); kv.setItem(SAVE_KEY, raw); return loadProgress(kv, GAME_DATA); };
    const p = load(save({ gold: 7, levels: { sword_master: 15, mage_radius: 3, archer_wide: 4 } }));
    expect(p.gold).toBe(7);
    expect(p.levels).toEqual({ sword_master: 8, sword_master_ii: 7, mage_radius: 3, archer_wide: 4 });
    // 다시 읽어도 그대로다
    expect(load(JSON.stringify(p)).levels).toEqual(p.levels);
  });
  it('삭제된 검사·궁수 기술은 골드로 한 번 환급하고 화살 범위는 보존한다', () => {
    const levels = { sword_echo: 1, sword_reprise: 2, sword_triple: 1, archer_fan: 2, archer_burst: 1,
      archer_seek: 1, archer_bounce: 1, archer_wide: 4 };
    const raw = save({ gold: 30, levels });
    const load = (value: string) => loadProgress({ ...memKV(), getItem: () => value }, GAME_DATA);
    const p = load(raw);
    expect(p.gold).toBe(30 + 1800 + 90 + 202 + 2800 + 1150 + 8050 + 6200 + 380 + 600);
    expect(p.levels).toEqual({ archer_wide: 4 });
    expect(load(JSON.stringify(p)).gold).toBe(p.gold);
  });
  it('없앤 합동기·연계 노드에 쓴 골드를 한 번 돌려준다', () => {
    // u_sword_archer: 2000×2.65^l, combo_fire: 10000×2.65^l
    const p = loadRaw(save({ gold: 100, levels: { u_sword_archer: 2, combo_fire: 1, nope: 3 } }));
    expect(p.gold).toBe(100 + 2000 + Math.floor(2000 * 2.65) + 10000);
    expect(p.levels.u_sword_archer).toBeUndefined();
    // 다시 읽어도 더 주지 않는다
    expect(loadRaw(JSON.stringify(p)).gold).toBe(p.gold);
    expect(loadRaw(save({ gold: 5, levels: { u_sword_archer: 99 } })).gold).toBeGreaterThan(5);
  });
  it('임시 골드 테스트의 구매·저장·초기화가 원본에 남지 않는다', () => {
    const real = memKV();
    saveProgress(real, { ...newProgress(), gold: 42, levels: { root: 1 } });
    const test = new OwnedKV(temporaryStorage(real));
    const p = loadProgress(test, DATA);
    expect(p.levels.root).toBe(1);
    p.gold += 1e14;
    p.levels.root++;
    saveProgress(test, p);
    expect(loadProgress(test, DATA).gold).toBe(1e14 + 42);
    resetProgress(test);
    expect(test.getItem(SAVE_KEY)).toBeNull();
    expect(loadProgress(real, DATA)).toMatchObject({ gold: 42, levels: { root: 1 } });
  });

  it('keeps per-map raid layouts of known heroes and supplies at finite [x, d], and drops the rest', () => {
    expect(loadRaw(save({ raidLayouts: { pine_fork: { sword: [3, 40], pillow: [-8.5, 30] } } })).raidLayouts).toEqual({ pine_fork: { sword: [3, 40], pillow: [-8.5, 30] } });
    expect(loadRaw(save({ raidLayouts: { a: { sword: [1, 2], ghost: [1, 1], fan: [1], clock: [1, 'x'], mage: 3 }, b: [1, 2] } })).raidLayouts).toEqual({ a: { sword: [1, 2] } });
    // 복사본과 바라보는 방위도 남긴다. 첫 복사본의 다른 이름(pillow:0)은 pillow로, 없는 복사본·모르는 이름은 버린다.
    expect(loadRaw(save({ raidLayouts: { a: { 'pillow:1': [1, 2], 'fan:0': [3, 4, 1.5], 'sofa:2': [5, 6, 0], 'pillow:7': [1, 1], 'bogus:1': [1, 1], sword: [1, 2, Infinity], clock: [1, 2, 3, 4] } } })).raidLayouts)
      .toEqual({ a: { 'pillow:1': [1, 2], fan: [3, 4, 1.5], 'sofa:2': [5, 6, 0] } });
    expect(loadRaw(save({})).raidLayouts).toEqual({});
  });

  it('old saves with a slot-number raidLayout load with no layouts (default spots)', () => {
    const p = loadRaw(save({ raidLayout: { sword: 2, pillow: 8 } }));
    expect(p.raidLayouts).toEqual({});
    expect('raidLayout' in p).toBe(false);
  });

  it('remembers that a raid was fought; older saves that cleared one count as seen', () => {
    expect(loadRaw(save({})).raidSeen).toBe(false);
    expect(loadRaw(save({ raidsCleared: 1 })).raidSeen).toBe(true);
    expect(loadRaw(save({ raidSeen: true })).raidSeen).toBe(true);
  });

  it('remembers the last archer type across save and load; unknown values are dropped', () => {
    for (const mode of ['multi', 'pierce'] as const) {
      const kv = memKV();
      saveProgress(kv, { ...loadRaw(save({})), archerMode: mode });
      expect(loadProgress(kv, DATA).archerMode).toBe(mode);
    }
    expect(loadRaw(save({})).archerMode).toBeUndefined();
    expect(loadRaw(save({ archerMode: 'laser' })).archerMode).toBeUndefined();
  });

  it('round-trips', () => {
    const kv = memKV();
    const p: Progress = {
      version: 1, gold: 123.5, levels: { root: 2, other: 3 }, bestDistance: 4321, runs: 7,
      raidsCleared: 2, raidPending: true, raidElapsed: 600, autoFireOff: true, cleanup: { classes: ['mage', 'sword'], remaining: 30 },
      sealSeen: true, demonLordDefeated: true, castleFallen: true, foePending: 'knights', wondersDone: ['dwarf'], landmarksDone: ['boar_chief', 'yeti_bro'],
      main: 'mage', cooldowns: { sword: 0, archer: 12, mage: 0, priest: 3.5 }, unionSeen: true, fog: 'AAAA',
      raidLayouts: { pine_fork: { sword: [3, 40], fan: [0, 26] } }, raidSeen: true, regionsCleared: ['north-meadow'],
    };
    saveProgress(kv, p);
    expect(loadProgress(kv, DATA)).toEqual(p);
  });

  it('remembers the seal independently of a victory and loads pre-seal saves', () => {
    const kv = memKV();
    saveProgress(kv, { ...newProgress(), sealSeen: true });
    expect(loadProgress(kv, DATA)).toMatchObject({ sealSeen: true, demonLordDefeated: false });
    expect(loadRaw(save({ sealSeen: undefined })).sealSeen).toBe(false);
    expect(loadRaw(save({ sealSeen: undefined, demonLordDefeated: true })).sealSeen).toBe(true);
  });

  it('empty store gives a fresh progress, new object each time', () => {
    const kv = memKV();
    const a = loadProgress(kv, DATA);
    expect(a).toEqual(newProgress());
    expect(loadProgress(kv, DATA)).not.toBe(a);
  });

  it('does not alias nested state between loads', () => {
    const kv = memKV();
    saveProgress(kv, { ...newProgress(), levels: { root: 1 }, cleanup: { classes: ['mage'], remaining: 5 } });
    const a = loadProgress(kv, DATA);
    const b = loadProgress(kv, DATA);
    expect(a.levels).not.toBe(b.levels);
    expect(a.cleanup).not.toBe(b.cleanup);
    expect(a.cleanup.classes).not.toBe(b.cleanup.classes);
  });

  it.each(['{깨진', 'null', '[]', '42', '"x"', '{"version":2}', '{"version":1,"gold":"많음"}',
    save({ gold: '많음' }), save({ runs: 'x' }), save({ bestDistance: '9' }), save({ raidsCleared: {} }),
    '{"version":1,"gold":5,"levels":3}', '{"version":1,"gold":5,"levels":[]}',
    '{"version":1,"gold":5,"levels":null}'])(
    'structurally bad save %s gives fresh progress', (raw) => {
      expect(loadRaw(raw)).toEqual(newProgress());
    });

  it('sanitises levels', () => {
    const p = loadRaw(save({ levels: { 없는노드: 3, root: 9999, other: -2, third: 1.7 } }));
    expect(p.levels).toEqual({ root: 2, other: 0, third: 1 });
  });

  it('non-numeric level values become 0', () => {
    const p = loadRaw(save({ levels: { root: 'x', other: null, third: 2 } }));
    expect(p.levels).toEqual({ root: 0, other: 0, third: 2 });
  });

  it('an Infinity level value becomes 0', () => {
    const raw = JSON.stringify({ ...newProgress(), levels: { root: 1 } }).replace('"root":1', '"root":1e999');
    expect(loadRaw(raw).levels).toEqual({ root: 0 });
  });

  it('a __proto__ key in levels is ignored and pollutes nothing', () => {
    const raw = JSON.stringify({ ...newProgress(), levels: { root: 1 } }).replace('"root":1', '"__proto__":{"x":1},"root":1');
    const p = loadRaw(raw);
    expect(p.levels).toEqual({ root: 1 });
    expect(Object.getPrototypeOf(p.levels)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('missing top-level fields use defaults and keep the rest', () => {
    const full = { ...newProgress(), gold: 50, runs: 4, levels: { root: 1 }, cleanup: { classes: ['mage'], remaining: 10 } };
    const noRuns: Record<string, unknown> = { ...full };
    delete noRuns.runs;
    expect(loadRaw(JSON.stringify(noRuns))).toEqual({ ...full, runs: 0 });
    const noCleanup: Record<string, unknown> = { ...full };
    delete noCleanup.cleanup;
    expect(loadRaw(JSON.stringify(noCleanup))).toEqual({ ...full, cleanup: { classes: [], remaining: 0 } });
  });

  it('gold NaN/Infinity/negative becomes 0', () => {
    expect(loadRaw(save({ gold: NaN })).gold).toBe(0);            // JSON.stringify gives null
    expect(loadRaw(save({}).replace('"gold":0', '"gold":1e999')).gold).toBe(0);
    expect(loadRaw(save({ gold: -5 })).gold).toBe(0);
    expect(loadRaw(save({ gold: 12.5 })).gold).toBe(12.5);
  });

  it('bestDistance is clamped to the road', () => {
    expect(loadRaw(save({ bestDistance: 99999 })).bestDistance).toBe(GAME_DATA.balance.roadLength);
    expect(loadRaw(save({ bestDistance: -1 })).bestDistance).toBe(0);
    expect(loadRaw(save({ bestDistance: NaN })).bestDistance).toBe(0);
    expect(loadRaw(save({}).replace('"bestDistance":0', '"bestDistance":1e999')).bestDistance).toBe(0);
    expect(loadRaw(save({ bestDistance: 250.5 })).bestDistance).toBe(250.5);
  });

  it('구버전은 방어 기록을 유지하고 시간 예약만 새로 시작한다', () => {
    expect(loadRaw(save({ runs: 40, raidsCleared: 4, raidAtRun: 30, raidElapsed: undefined, raidPending: true })))
      .toMatchObject({ raidsCleared: 4, raidPending: false, raidElapsed: 0, raidSeen: true });
    expect(loadRaw(save({ raidElapsed: 599.75 })).raidElapsed).toBe(599.75);
    expect(loadRaw(save({ raidElapsed: -3 })).raidElapsed).toBe(0);
    expect(loadRaw(save({ raidsCleared: 99 })).raidsCleared).toBe(99);
    expect(loadRaw(save({ raidsCleared: -3 })).raidsCleared).toBe(0);
    expect(loadRaw(save({ raidsCleared: 2.9 })).raidsCleared).toBe(2);
  });

  it('runs is a non-negative integer', () => {
    expect(loadRaw(save({ runs: 3.8 })).runs).toBe(3);
    expect(loadRaw(save({ runs: -1 })).runs).toBe(0);
    expect(loadRaw(save({ runs: NaN })).runs).toBe(0);
  });

  it('booleans of the wrong type become false', () => {
    const p = loadRaw(save({ raidPending: 'yes', demonLordDefeated: 1 }));
    expect(p.raidPending).toBe(false);
    expect(p.demonLordDefeated).toBe(false);
  });

  it('sanitises cleanup', () => {
    const cap = GAME_DATA.balance.cleanupSeconds;
    expect(loadRaw(save({ cleanup: { classes: ['sword', 'bogus', 'mage', 'sword', 3], remaining: 20 } })).cleanup)
      .toEqual({ classes: ['sword', 'mage'], remaining: 20 });
    expect(loadRaw(save({ cleanup: { classes: ['mage'], remaining: 9999 } })).cleanup)
      .toEqual({ classes: ['mage'], remaining: cap });
    expect(loadRaw(save({ cleanup: { classes: ['mage'], remaining: 0 } })).cleanup)
      .toEqual({ classes: [], remaining: 0 });
    expect(loadRaw(save({ cleanup: { classes: ['mage'], remaining: -4 } })).cleanup)
      .toEqual({ classes: [], remaining: 0 });
    expect(loadRaw(save({ cleanup: { classes: ['mage'], remaining: null } })).cleanup)
      .toEqual({ classes: [], remaining: 0 });
    for (const bad of [null, 'x', [], { classes: 'mage', remaining: 5 }, 7]) {
      expect(loadRaw(save({ cleanup: bad })).cleanup).toEqual({ classes: [], remaining: 0 });
    }
  });

  it('keeps the revealed map string, and drops a bad one', () => {
    expect(loadRaw(save({ fog: 'AAAA/+9z' })).fog).toBe('AAAA/+9z');
    expect(loadRaw(save({ fog: 42 })).fog).toBe('');
    expect(loadRaw(save({ fog: 'not base64!' })).fog).toBe('');
    expect(loadRaw(save({ fog: 'A'.repeat(20001) })).fog).toBe('');
    expect(loadRaw(save({})).fog).toBe('');
  });

  it('sanitises landmarksDone: known ids only, no duplicates, [] when missing or not a list', () => {
    expect(loadRaw(save({ landmarksDone: ['yeti_bro', 'bogus', 'yeti_bro', 3, null, 'boar_chief'] })).landmarksDone)
      .toEqual(['yeti_bro', 'boar_chief']);
    for (const bad of [null, 'yeti_bro', {}, 5]) expect(loadRaw(save({ landmarksDone: bad })).landmarksDone).toEqual([]);
    const old: Record<string, unknown> = { ...newProgress(), gold: 9 };
    delete old.landmarksDone;
    expect(loadRaw(JSON.stringify(old))).toEqual({ ...newProgress(), gold: 9 });
  });

  it('a throwing getItem gives fresh progress', () => {
    const kv: KV = { getItem: () => { throw new Error('denied'); }, setItem: () => {}, removeItem: () => {} };
    expect(loadProgress(kv, DATA)).toEqual(newProgress());
  });

  it('a throwing setItem does not throw from saveProgress', () => {
    const kv: KV = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
    expect(() => saveProgress(kv, newProgress())).not.toThrow();
  });

  it('resetProgress clears the save', () => {
    const kv = memKV();
    saveProgress(kv, { ...newProgress(), gold: 50 });
    resetProgress(kv);
    expect(loadProgress(kv, DATA)).toEqual(newProgress());
  });

  it('resetProgress swallows a throwing removeItem', () => {
    const kv: KV = { getItem: () => null, setItem: () => {}, removeItem: () => { throw new Error('x'); } };
    expect(() => resetProgress(kv)).not.toThrow();
  });
});

describe('OwnedKV', () => {
  it('마지막으로 읽거나 쓴 값과 다르면(다른 탭·도구가 바꿨으면) 바뀐 것으로 본다', () => {
    const store = new Map<string, string>();
    const raw: KV = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); } };
    const kv = new OwnedKV(raw);
    expect(kv.changedElsewhere('s')).toBe(false);
    kv.setItem('s', 'a');
    expect(kv.changedElsewhere('s')).toBe(false);
    store.set('s', 'b');
    expect(kv.changedElsewhere('s')).toBe(true);
    // 남이 바꾼 저장은 덮어쓰지 않는다(다른 탭의 더 새 진행을 지우지 않게)
    kv.setItem('s', 'c');
    expect(store.get('s')).toBe('b');
    expect(kv.getItem('s')).toBe('b');
    expect(kv.changedElsewhere('s')).toBe(false);
    kv.setItem('s', 'd');
    expect(store.get('s')).toBe('d');
  });
});
