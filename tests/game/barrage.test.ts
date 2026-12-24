import { describe, expect, it } from 'vitest';
import { MAX_TAPS, StowGate, YardTally, shotsInAir } from '../../src/barrage';
import { GAME_DATA as D } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { computeStats } from '../../src/sim/stats';

const idle = { firePressed: false, moveX: 0, moveY: 0 };

describe('연속공격', () => {
  it('노드를 찍은 만큼 공격을 동시에 날릴 수 있다', () => {
    const p = newProgress();
    expect(computeStats(p, D).barrage ?? 0).toBe(0);
    expect(computeStats({ ...p, levels: { lazy_barrage: 2 } }, D).barrage).toBe(2);
  });
  it('짧게 연타한 공격은 따로 세어 연속공격·자동 발사 자리를 쓰지 않는다', () => {
    const tap = { run: { fromYard: true, launch: {} } }, auto = { run: { fromYard: true, launch: { auto: true } } }, full = { run: { launch: {} } };
    expect(shotsInAir([tap, tap, auto, tap, full])).toEqual({ taps: 3, others: 2 });
    expect(MAX_TAPS).toBeGreaterThanOrEqual(30);     // 1초에 7~8번씩 5초를 눌러도 버려지지 않는다
  });
  it('누르거나 움직이면 마당으로 돌아간다', () => {
    const g = new StowGate();
    expect(g.update(idle)).toBe(false);
    expect(g.update({ ...idle, moveX: 1 })).toBe(true);
    g.reset();
    expect(g.update({ ...idle, firePressed: true })).toBe(true);
  });
  it('쏘기 전부터 누르고 있던 이동은 한 번 떼야 친다', () => {
    const g = new StowGate();
    expect(g.update({ ...idle, moveY: 1 })).toBe(false);
    g.update(idle);
    expect(g.update({ ...idle, moveY: 1 })).toBe(true);
  });
  it('겹쳐 날아가는 동안에는 먼저 끝난 공격의 처치와 보상도 합산한다', () => {
    const tally = new YardTally();
    tally.add(0, 0);
    expect(tally.value).toBeNull();
    tally.add(2, 30);
    tally.tick(3, true);
    tally.add(1, 10);
    tally.add(0, 5);
    expect(tally.value).toEqual({ kills: 3, gold: 45 });
    tally.tick(1, false);
    tally.tick(1, true);
    tally.tick(1.9, false);
    expect(tally.value?.kills).toBe(3);
    tally.tick(0.1, false);
    expect(tally.value).toBeNull();
    tally.add(1, 3);
    expect(tally.value).toEqual({ kills: 1, gold: 3 });
  });
});
