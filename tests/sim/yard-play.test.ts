import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { newProgress, nodeCost } from '../../src/sim/progress';
import { YardPlay } from '../../tools/yard-play';

describe('마당 플레이 봇', () => {
  it('정령 등장과 완전 각성을 각 단계의 구매 시각으로 구분한다', () => {
    const p = newProgress();
    const id = data.balance.union.beasts.sword;
    p.levels.sword_master = 1;
    const def = data.nodes.find(n => n.id === id)!;
    for (let level = 0; level < def.maxLevel; level++) p.gold += nodeCost(def, level);
    const play = new YardPlay(data, 1, { progress: p, replay: [
      { f: 0, k: 'tree', buy: [id] },
      { f: 1, k: 'tree', buy: [id, id, id, id] },
    ] });
    play.frame();
    expect(play.milestones.firstSpirit).toBe(play.minutes);
    expect(play.milestones.firstAwakening).toBeUndefined();
    play.frame();
    expect(play.milestones.firstAwakening).toBe(play.minutes);
    expect(play.milestones.firstSpirit).toBeLessThan(play.milestones.firstAwakening);
    expect(play.milestones.spirit_sword_5).toBe(play.milestones.firstAwakening);
    expect(play.milestones.beastsMax).toBeUndefined();
  });

  it('같은 입력을 다시 넣으면 사건·인구·골드가 같고, 골드는 시작 + 수입 − 지출과 맞는다', () => {
    const start = newProgress();
    const live = new YardPlay(data, 3, { style: 'mixed', maxMinutes: 6, progress: start }).run();
    const again = new YardPlay(data, 3, { style: 'mixed', maxMinutes: 6, progress: start, replay: live.record }).run();
    expect(again.events).toEqual(live.events);
    expect(again.p.gold).toBe(live.p.gold);
    expect(again.world.remaining).toBe(live.world.remaining);
    expect(live.summary().gold.auditError).toBeCloseTo(0, 6);
    expect(live.inputs.autoShots).toBeGreaterThan(0);
    expect(live.milestones.autoFireUnlock).toBeGreaterThanOrEqual(3);
    expect(live.milestones.autoFireUnlock).toBeLessThanOrEqual(5);
    expect(live.milestones.firstPurchase).toBeLessThan(.5);
  }, 120_000);

  it('자동 발사는 임의로 방향을 바꾸지 않고, 동시에 세 발을 넘지 않는다', () => {
    const p = newProgress();
    p.levels = { lazy_autofire: 1 };
    let most = 0;
    const play = new YardPlay(data, 1, { style: 'auto', progress: p, maxMinutes: 3, onFrame: (y) => { most = Math.max(most, y.flyingCount); } }).run();
    const bearings = new Set(play.events.filter(e => e.type === 'settle' && e.auto).map(e => e.bearing));
    expect(bearings.size).toBeLessThanOrEqual(play.inputs.aimChanges + 1);
    expect(most).toBeLessThanOrEqual(3);
  }, 120_000);

  it('봉인한 포탈은 진행의 landmarksDone으로 인구 모델에 이어진다', () => {
    const p = newProgress();
    p.landmarksDone.push('portal_west', 'portal_north', 'portal_east');
    const play = new YardPlay(data, 1, { progress: p, maxMinutes: 2 });
    expect(play.world.sealed).toBe(true);
  });
});
