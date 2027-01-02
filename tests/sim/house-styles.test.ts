import { describe, expect, it } from 'vitest';
import { loadProgress, resetProgress, saveProgress, temporaryStorage } from '../../src/save/save';
import { GAME_DATA as data } from '../../src/sim/data';
import { availableHouse, houseGoals } from '../../src/sim/house-styles';
import { applyRaidResult, newProgress } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';

describe('집 외장 해금', () => {
  it('새 저장에서는 기본 집만 쓸 수 있고, 기존 옵션으로 우회할 수 없다', () => {
    const goals = houseGoals(newProgress(), data);
    expect(Object.keys(goals).filter(id => goals[id as keyof typeof goals].unlocked)).toEqual(['original']);
    expect(availableHouse('kr', goals)).toBe('original');
  });

  it('처음 고른 언어의 집만 목표 없이 열리고, 다른 집의 조건은 그대로다', () => {
    const goals = houseGoals(newProgress(), data, 'kr');
    expect(Object.entries(goals).filter(([, g]) => g.unlocked).map(([id]) => id)).toEqual(['original', 'kr']);
    expect(goals.jp).toEqual(houseGoals(newProgress(), data).jp);
    expect(availableHouse('kr', goals)).toBe('kr');
  });

  it('최고 거리 달성 직전과 달성 후를 구분한다', () => {
    const p = newProgress();
    p.bestDistance = 199.99;
    expect(houseGoals(p, data).us).toMatchObject({ unlocked: false, value: 199, target: 200 });
    p.bestDistance = 200;
    expect(houseGoals(p, data).us.unlocked).toBe(true);
    expect(houseGoals(p, data).jp.unlocked).toBe(false);
    p.bestDistance = 4000;
    expect(houseGoals(p, data).jp.unlocked).toBe(true);
  });

  it('첫 패배도 인정하되, 보복전과 일반 습격 승리를 구별한다', () => {
    const p = newProgress(), rng = new Rng(1);
    applyRaidResult(p, false, 0, ['sword'], data, rng);
    expect(houseGoals(p, data).de.unlocked).toBe(true);
    expect(houseGoals(p, data).tr.unlocked).toBe(false);
    applyRaidResult(p, true, 0, ['sword'], data, rng, 'bones');
    expect(houseGoals(p, data).tr.unlocked).toBe(false);
    expect(houseGoals(p, data).cn.unlocked).toBe(false);
    applyRaidResult(p, true, 0, ['sword'], data, rng);
    expect(houseGoals(p, data).tr.unlocked).toBe(true);
  });

  it('유물은 중복을 빼고, 영입한 영웅은 청소 중에도 센다', () => {
    const p = newProgress();
    const ids = data.relics.filter(r => r.source.kind === 'landmark').map(r => r.source.id);
    p.landmarksDone = [...ids.slice(0, 4), ids[0]!];
    expect(houseGoals(p, data).es).toMatchObject({ unlocked: false, value: 4 });
    p.landmarksDone.push(ids[4]!);
    expect(houseGoals(p, data).es.unlocked).toBe(true);
    p.levels = { archer_unlock: 1, priest_unlock: 1 };
    expect(houseGoals(p, data).br).toMatchObject({ unlocked: false, value: 3 });
    p.levels.mage_unlock = 1;
    p.cleanup = { classes: ['mage'], remaining: 10 };
    expect(houseGoals(p, data).br.unlocked).toBe(true);
  });

  it('기존 저장의 용 처치와 마왕 처치를 따로 인정하고 새 게임에서는 초기화한다', () => {
    const kv = temporaryStorage(), p = newProgress();
    p.wondersDone = ['dragon'];
    p.sealSeen = true;
    expect(houseGoals(p, data).kr.unlocked).toBe(false);
    p.demonLordDefeated = true;
    saveProgress(kv, p);
    const goals = houseGoals(loadProgress(kv, data), data);
    expect(availableHouse('cn', goals)).toBe('cn');
    expect(availableHouse('kr', goals)).toBe('kr');
    resetProgress(kv);
    expect(availableHouse('kr', houseGoals(loadProgress(kv, data), data))).toBe('original');
  });
});
