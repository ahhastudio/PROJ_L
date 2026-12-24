// 드워프 야영지: 마법사의 불만 모닥불에 붙고, 몸을 녹인 드워프들이 이사 와서 금을 캔다.
import { describe, expect, it } from 'vitest';
import { loadProgress, saveProgress, temporaryStorage } from '../../src/save/save';
import { GAME_DATA as data } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { minerRate, Takings } from '../../src/sim/dwarf-camp';
import { applyRunResult, newProgress } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';
import type { ClassId, Launch, Monster, Progress } from '../../src/sim/types';

const hall = data.wonders.find(w => w.id === 'dwarf')!;
const FAR = Math.hypot(hall.x, hall.y);

function shoot(main: ClassId, launch: Partial<Launch> = {}, members: ClassId[] = [], power = 1, p: Progress = newProgress()) {
  const bearing = Math.atan2(hall.x, hall.y), stats = { ...computeStats(p, data), main };
  for (const c of ['sword', 'archer', 'mage'] as const) (stats as Record<string, unknown>)[c] = { ...stats[c], power };
  const only = corridorMonsters(3, 0, 0, bearing, data, p).filter(m => m.key.startsWith('wonder'));
  const sim = new RunSim(data, stats, only, { ox: 0, oy: 0, bearing, chargeRatio: 1, pitch: 0, ...launch }, members);
  let gems = 0;
  for (let i = 0; i < 20000 && !sim.finished; i++) for (const e of sim.step(1 / 60)) if (e.type === 'gems') gems += e.gold;
  return { ...sim.result(), gems };
}

describe('드워프 야영지', () => {
  it('설원 가운데, 용의 둥지보다 가까이 있다', () => {
    const dragon = data.wonders.find(w => w.id === 'dragon')!;
    expect(FAR).toBeGreaterThan(2400);
    expect(FAR).toBeLessThan(2600);
    expect(FAR).toBeLessThan(Math.hypot(dragon.x, dragon.y));
    // 똑바로 서쪽을 겨눈 공격은 야영지에 막히지 않는다
    expect(Math.abs(hall.y)).toBeGreaterThan(110 + 100);
  });

  it('마법사의 불은 약해도 붙고, 센 불이라고 더 받지 않는다', () => {
    const weak = shoot('mage', {}, [], 1), strong = shoot('mage', {}, [], 1e12);
    for (const r of [weak, strong]) {
      expect(r.campfire).toBe(true);
      expect(r.wonders?.dwarf).toBe('hit');
      expect(r.distance).toBeLessThanOrEqual(FAR + 1);
    }
    expect(weak.gems).toBeGreaterThan(0);
    expect(strong.gems).toBe(weak.gems);
  });

  it.each(['sword', 'archer'] as const)('%s의 공격은 아무것도 없는 듯 지나간다', cls => {
    const r = shoot(cls, {}, [], 1e12), done: Progress = { ...newProgress(), wondersDone: ['dwarf'] };
    expect(r.campfire).toBeUndefined();
    expect(r.wonders?.dwarf).toBeUndefined();
    expect(r.gold).toBe(0);
    expect(r.distance).toBeGreaterThan(FAR + 500);
    expect(r.distance).toBeCloseTo(shoot(cls, {}, [], 1e12, done).distance);
  });

  it('마법사가 낀 합동기는 불이 붙고, 빠진 합동기는 붙지 않는다', () => {
    expect(shoot('sword', {}, ['sword', 'mage'], 1e6).campfire).toBe(true);
    expect(shoot('sword', {}, ['sword', 'archer'], 1e6).campfire).toBeUndefined();
  });

  it('덜 모았거나 저절로 나간 공격은 야영지를 건드리지 않는다', () => {
    expect(shoot('mage', { chargeRatio: .6 }, [], 1e6).campfire).toBeUndefined();
    expect(shoot('mage', { auto: true }, [], 1e6).campfire).toBeUndefined();
  });

  it('한 번 붙으면 이사를 떠나고, 그 뒤에는 마법사의 공격도 막히지 않는다', () => {
    const p = newProgress(), fire = shoot('mage');
    applyRunResult(p, shoot('sword'), data);
    expect(p.wondersDone).toEqual([]);
    applyRunResult(p, fire, data);
    applyRunResult(p, fire, data);
    expect(p.wondersDone).toEqual(['dwarf']);
    const after = shoot('mage', {}, [], 1e12, p);
    expect(after.wonders?.dwarf).toBeUndefined();
    expect(after.distance).toBeGreaterThan(FAR + 500);
  });
});

describe('광부', () => {
  const kill = (type = 'goblin', key = 'g1') => ({ type, key }) as unknown as Monster;

  it('영웅들이 가장 잘 번 30초의 1%를 초마다 캔다. 이사 오기 전에는 없다', () => {
    const p = newProgress(), t = new Takings();
    for (let i = 0; i < 31; i++) { t.add(100, kill()); t.tick(1, p); }
    expect(p.bestGoldRate).toBeCloseTo(100);
    expect(minerRate(p, computeStats(p, data))).toBe(0);
    p.wondersDone.push('dwarf');
    expect(minerRate(p, computeStats(p, data))).toBeCloseTo(1);
    // 쉬는 동안에도 최고는 줄지 않는다
    for (let i = 0; i < 60; i++) t.tick(1, p);
    expect(p.bestGoldRate).toBeCloseTo(100);
  });

  it('30초를 다 채우기 전과 한 번뿐인 큰 골드는 치지 않는다', () => {
    const p = newProgress(), t = new Takings();
    t.add(9000, kill());
    for (let i = 0; i < 29; i++) t.tick(1, p);
    expect(p.bestGoldRate).toBeUndefined();
    t.tick(1, p);
    expect(p.bestGoldRate).toBeCloseTo(300);
    for (const m of [kill('chest', 'c1'), kill('miniboss', 'm1'), kill('dragonNest', 'wonder:dragon'), kill('goblin', 'landmark:x')]) t.add(1e9, m);
    for (let i = 0; i < 40; i++) t.tick(1, p);
    expect(p.bestGoldRate).toBeCloseTo(300);
  });
});

describe('저장', () => {
  it('이사 온 광부와 최고 벌이를 기억한다', () => {
    const kv = temporaryStorage();
    saveProgress(kv, { ...newProgress(), wondersDone: ['dwarf'], miner: true, bestGoldRate: 12.5 });
    expect(loadProgress(kv, data)).toMatchObject({ wondersDone: ['dwarf'], miner: true, bestGoldRate: 12.5 });
  });
});
