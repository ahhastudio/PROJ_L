import { describe, expect, it } from 'vitest';
import { buildHudView, firstPlayHint, nearestRaider, type HudState } from '../../src/game-view';
import type { Monster } from '../../src/sim/types';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';

const DEG = Math.PI / 180;

function state(over: Partial<HudState> = {}): HudState {
  const progress = over.progress ?? newProgress();
  return {
    mode: 'yard', bearing: 0, progress, stats: computeStats(progress, GAME_DATA),
    unlocked: ['sword'], charge: 0, run: null, ...over,
  };
}

describe('buildHudView', () => {
  it('마당: phase yard, 차지 그대로, 기술 위치 없음, 빨리 감기 1, 습격 숨김', () => {
    const v = buildHudView(state({ charge: 0.4, bearing: 1.1 }), GAME_DATA);
    expect(v.phase).toBe('yard');
    expect(v.charge).toBe(0.4);
    expect(v.bearing).toBe(1.1);
    expect(v.skillDistance).toBeNull();
    expect(v.run).toBeNull();
    expect(v.fastForward).toBe(1);
    expect(v.raidBearing).toBeNull();
    expect([v.cooldowns, v.ready, v.joined]).toEqual([{}, [], []]);
    expect(v.unlocked).toEqual(['sword']);
  });

  it('궁수 타입 표시: Pierce·Multi, 합쳐지면 Both', () => {
    const at = (levels: Record<string, number>, archerMode?: 'pierce' | 'multi') => {
      const progress = { ...newProgress(), levels, archerMode };
      return buildHudView(state({ progress, stats: computeStats(progress, GAME_DATA) }), GAME_DATA).archerType;
    };
    expect(at({ archer_unlock: 1 })).toBe('pierce');
    expect(at({ archer_unlock: 1, archer_multi: 1 }, 'multi')).toBe('multi');
    expect(at({ archer_unlock: 1, archer_multi: 1, archer_final: 5 }, 'multi')).toBe('both');
  });

  it('합류 순서에 상관없이 실제 발동하는 기술명을 표시하고 해제하면 감춘다', () => {
    const s = state();
    for (const u of GAME_DATA.unions) {
      const [main, ...rest] = u.members;
      const v = buildHudView({ ...s, stats: { ...s.stats, main }, joined: rest.reverse() }, GAME_DATA);
      expect(v.teamName).toBe(u.name);
    }
    expect(buildHudView(s, GAME_DATA).teamName).toBeUndefined();
  });

  it('주인공은 지금 쏠 수 있는 주인공(stats.main)', () => {
    const s = state();
    expect(buildHudView(s, GAME_DATA).main).toBe('sword');
    expect(buildHudView({ ...s, stats: { ...s.stats, main: 'mage' } }, GAME_DATA).main).toBe('mage');
  });

  it('초상화: 동료의 남은 쿨타임 비율, 고를 수 있는 동료, 합류한 동료(주인공·정리 중·고용 전은 빠진다)', () => {
    const progress = newProgress();
    progress.levels = { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 };
    const full = GAME_DATA.balance.union.cooldown;
    progress.cooldowns = { sword: full, archer: full / 4, mage: 0, priest: 0 };
    progress.cleanup = { classes: ['priest'], remaining: 10 };
    const v = buildHudView(state({ progress, joined: ['mage'] }), GAME_DATA);
    expect(v.cooldowns).toEqual({ sword: { left: 1, seconds: full }, archer: { left: 0.25, seconds: full / 4 } });
    expect(v.ready).toEqual(['mage']);
    expect(v.joined).toEqual(['mage']);
  });

  it('판: phase run, 맨 앞 기술 거리·처치·골드·배속, 차지 0', () => {
    const v = buildHudView(state({ mode: 'run', charge: 0.9, run: { kills: 3, gold: 12.5, lead: 140, fastForward: 3.5 } }), GAME_DATA);
    expect(v.phase).toBe('run');
    expect(v.skillDistance).toBe(140);
    expect(v.run).toEqual({ kills: 3, gold: 12.5 });
    expect(v.fastForward).toBe(3.5);
    expect(v.charge).toBe(0);
  });

  it('결과 패널 뒤에서는 판 기록을 그대로 보이되 빨리 감기는 끈다', () => {
    const v = buildHudView(state({ mode: 'result', run: { kills: 3, gold: 12.5, lead: 189, fastForward: 6 } }), GAME_DATA);
    expect(v.phase).toBe('run');
    expect(v.run).toEqual({ kills: 3, gold: 12.5 });
    expect(v.fastForward).toBe(1);
  });

  it('스킬트리가 열려 있으면 HUD 전체를 숨긴다', () => {
    expect(buildHudView(state({ mode: 'tree' }), GAME_DATA).phase).toBe('hidden');
  });

  it('남은 이벤트 대상만, 방위는 라디안, 역대 최고 거리 안이면 밝게', () => {
    const p = newProgress();
    const [first, second] = GAME_DATA.landmarks;
    p.landmarksDone = [first.id];
    p.bestDistance = second.r;
    const v = buildHudView(state({ progress: p }), GAME_DATA);
    const shown = GAME_DATA.landmarks.filter((l) => !l.hidden);
    expect(v.landmarks).toHaveLength(shown.length - 1);
    const mark = v.landmarks.find((l) => Math.abs(l.bearing - second.bearingDeg * DEG) < 1e-9 && l.kind === second.kind);
    expect(mark?.reachable).toBe(true);
    const far = shown.filter((l) => l.id !== first.id && l.r > p.bestDistance);
    expect(v.landmarks.filter((l) => !l.reachable)).toHaveLength(far.length);
    expect(v.bestDistance).toBe(second.r);
  });

  it('숨은 상자는 미니맵에 나오지 않는다', () => {
    const v = buildHudView(state({ progress: newProgress() }), GAME_DATA);
    const hidden = GAME_DATA.landmarks.filter((l) => l.hidden);
    expect(hidden.length).toBe(10);
    for (const h of hidden) expect(v.landmarks.some((l) => Math.abs(l.bearing - h.bearingDeg * DEG) < 1e-9 && l.r === h.r)).toBe(false);
  });

  it('골드·정리 중 직업·남은 시간은 진행 상태에서, 성역은 없다(성직자는 축복한다)', () => {
    const p = newProgress();
    p.gold = 777;
    const s0 = buildHudView(state({ progress: p }), GAME_DATA);
    expect(s0.gold).toBe(777);
    expect(s0.sanctuaryRadius).toBe(0);
    expect(s0.cleaning).toEqual([]);

    const stats = computeStats(p, GAME_DATA);
    const withPriest = { ...stats, active: [...stats.active, 'priest' as const] };
    expect(buildHudView(state({ progress: p, stats: withPriest }), GAME_DATA).sanctuaryRadius).toBe(0);

    p.cleanup = { classes: ['archer'], remaining: 12 };
    const s1 = buildHudView(state({ progress: p }), GAME_DATA);
    expect(s1.cleaning).toEqual(['archer']);
    expect(s1.cleanupRemaining).toBe(12);
  });

  it('조준점 상태: 수평 보정 띠 안이면 level, 아래로 벗어나면 ground, 위로 벗어나면 sky', () => {
    const c = GAME_DATA.balance.camera;
    expect(buildHudView(state(), GAME_DATA).aim).toBe('level');
    expect(buildHudView(state({ pitch: 5 * DEG }), GAME_DATA).aim).toBe('level');
    expect(buildHudView(state({ pitch: -(c.levelDownDeg + 1) * DEG }), GAME_DATA).aim).toBe('ground');
    expect(buildHudView(state({ pitch: (c.levelUpDeg + 1) * DEG }), GAME_DATA).aim).toBe('sky');
  });
});

function raider(id: number, wx: number, wy: number, alive = true): Monster {
  return {
    id, key: `raid:${id}`, type: 'goblin', d: Math.hypot(wx, wy), x: 0, wx, wy, hp: 1, maxHp: 1, gold: 1,
    radius: 0.5, height: 1, demonic: false, blocksRoad: false, alive, burned: false,
  };
}

describe('습격 HUD', () => {
  it('nearestRaider: 살아 있는 몬스터 수, 용사에게서 가장 가까운 놈까지 거리와 방위', () => {
    const ms = [raider(0, 0, 100), raider(1, 60, 11.5), raider(2, 0, 20, false)];
    const n = nearestRaider(ms, 0, 11.5)!;
    expect(n.left).toBe(2);
    expect(n.distance).toBeCloseTo(60);
    expect(n.bearing).toBeCloseTo(90 * DEG);
    const w = nearestRaider([raider(0, -50, 11.5)], 0, 11.5)!;
    expect(w.bearing).toBeCloseTo(270 * DEG);
  });

  it('nearestRaider: 다 쓰러졌으면 null', () => {
    expect(nearestRaider([raider(0, 0, 50, false)], 0, 0)).toBeNull();
    expect(nearestRaider([], 0, 0)).toBeNull();
  });

  it('습격 중: 마당 HUD(차지·슬롯)에 습격 방위와 남은 수·가장 가까운 거리', () => {
    const v = buildHudView(state({ mode: 'raid', charge: 0.6, raid: { left: 7, distance: 84.2, bearing: 1.2 }, house: 0.8, fence: 0.5 }), GAME_DATA);
    expect(v.phase).toBe('yard');
    expect(v.charge).toBe(0.6);
    expect(v.raidBearing).toBe(1.2);
    expect(v.raid).toEqual({ left: 7, distance: 84.2, house: 0.8, fence: 0.5 });
  });

  it('습격이 아니면 습격 칸은 비고, 엔딩 동안 HUD는 숨는다', () => {
    expect(buildHudView(state(), GAME_DATA).raid).toBeNull();
    expect(buildHudView(state({ mode: 'raid', raid: null }), GAME_DATA).raidBearing).toBeNull();
    expect(buildHudView(state({ mode: 'ending' }), GAME_DATA).phase).toBe('hidden');
  });
});

describe('firstPlayHint', () => {
  it('첫 조작에 맞춰 충전과 발사 안내를 바꾼다', () => {
    const p = newProgress();
    expect(firstPlayHint(p, 0, false, false)).toContain('Space');
    expect(firstPlayHint(p, 0, false, false)).toContain('left click');
    expect(firstPlayHint(p, 0, false, true)).toContain('Fire');
    expect(firstPlayHint(p, .3, false, true)).toContain('holding');
    expect(firstPlayHint(p, 1, false, false)).toContain('Release');
  });

  it('첫 발사 후 살 수 있을 때만 강화를 권하고, 두 번째 발사부터 안내를 거둔다', () => {
    const p = newProgress();
    p.runs = 1;
    expect(firstPlayHint(p, 0, false, false)).toContain('map');
    expect(firstPlayHint(p, 0, true, false)).toContain('Press T');
    expect(firstPlayHint(p, 0, true, true)).toContain('Skills');
    p.levels.sword_root = 1;
    expect(firstPlayHint(p, 0, true, false)).toContain('map');
    expect(firstPlayHint(p, .1, true, true)).toBeUndefined();
    p.runs++;
    expect(firstPlayHint(p, 0, true, false)).toBeUndefined();
  });
});
