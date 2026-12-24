import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { corridorMonsters } from '../../src/sim/field';
import { FieldLife, STRAY, type Critter } from '../../src/sim/field-life';
import { Population } from '../../src/sim/population';
import { newProgress } from '../../src/sim/progress';

const DT = 1 / 30;
const make = () => { const pop = new Population(GAME_DATA); return { pop, life: new FieldLife(pop, GAME_DATA.balance.cellSize) }; };
const cat = (wx: number, wy: number, ready = 0, aim = 0) => ({ wx, wy, ready, aim });
const near = (life: FieldLife, wx: number, wy: number) => [...life.values()].map(c => Math.hypot(c.at.wx - wx, c.at.wy - wy));

describe('field life', () => {
  it('고양이가 걸어가면 몬스터가 놀라 갈라지고, 가고 나면 돌아온다', () => {
    const { life } = make();
    life.step(DT, cat(0, 900));
    expect(life.size).toBeGreaterThan(300);
    const crowded = near(life, 0, 900).filter(d => d < 9).length;
    expect(crowded).toBeGreaterThan(3);
    const moods = new Set<string>();
    for (let i = 0; i < 180; i++) { life.step(DT, cat(0, 900)); for (const c of life.values()) moods.add(c.mood); }
    expect([...moods].sort()).toEqual(['calm', 'flee', 'startle', 'watch']);
    expect(near(life, 0, 900).filter(d => d < 7).length).toBe(0);
    // 걸으면 앞길이 비켜난다
    let under = 0;
    for (let i = 0; i < 240; i++) { life.step(DT, cat(0, 900 + i * 14 * DT)); under += near(life, 0, 900 + i * 14 * DT).filter(d => d < 3).length; }
    expect(under / 240).toBeLessThan(.35);
    const strayed = [...life.values()].filter(c => Math.hypot(c.at.wx - c.bx, c.at.wy - c.by) > 12).map(c => c.id);
    expect(strayed.length).toBeGreaterThan(5);
    for (const c of life.values()) expect(Math.hypot(c.at.wx - c.bx, c.at.wy - c.by)).toBeLessThanOrEqual(STRAY + 1e-6);
    for (let i = 0; i < 900; i++) life.step(DT);
    for (const id of strayed) { const c = life.get(id)!; expect(c.mood).toBe('calm'); expect(Math.hypot(c.at.wx - c.bx, c.at.wy - c.by)).toBeLessThan(18); }
  });

  it('평소에는 여러 가지를 하고 제각각 다른 쪽을 본다', () => {
    const { life } = make();
    const poses = new Set<string>();
    for (let i = 0; i < 300; i++) { life.step(DT, cat(0, 900)); for (const c of life.values()) if (c.mood === 'calm') poses.add(c.pose); }
    for (const p of ['sit', 'chat', 'sleep', 'taunt', 'walk', 'wait']) expect(poses, p).toContain(p);
    const calm = [...life.values()].filter(c => c.mood === 'calm'), home = calm.filter((c: Critter) => Math.cos(c.yaw - Math.atan2(c.at.wx, c.at.wy)) > .8);
    expect(home.length / calm.length).toBeLessThan(.5);
  });

  it('달아난 자리에서 맞고, 원래 자리에서는 맞지 않는다', () => {
    const { pop, life } = make();
    for (let i = 0; i < 150; i++) life.step(DT, cat(0, 900));
    const shot = new Map(corridorMonsters(1, 0, 0, 0, GAME_DATA, newProgress(), [], pop, 0, 1500, 30).filter(m => m.worldId !== undefined).map(m => [m.worldId!, m]));
    for (const c of life.values()) {
      const inside = Math.abs(c.at.wx) <= 30;
      expect(shot.has(c.id)).toBe(inside);
      if (inside) expect(shot.get(c.id)!.wy).toBe(c.at.wy);
    }
  });

  it('쓰러지면 잊고, 치우면 모두 원래 자리로 돌아간다', () => {
    const { pop, life } = make();
    for (let i = 0; i < 90; i++) life.step(DT, cat(0, 900));
    const [first, second] = [...life.values()];
    pop.kill(first.id);
    life.step(DT, cat(0, 900));
    expect(life.get(first.id)).toBeUndefined();
    const before = pop.revision;
    life.clear();
    expect(pop.position(second.id)).toEqual(pop.base(second.id));
    expect(pop.placed.size).toBe(0);
    expect(pop.revision).toBeGreaterThan(before);
  });

  it('한 프레임 계산이 가볍다', () => {
    const { life } = make();
    life.step(DT, cat(0, 2500));
    const from = performance.now();
    for (let i = 0; i < 120; i++) life.step(DT, cat(0, 2500 + i * .4));
    const each = (performance.now() - from) / 120;
    console.log(`몬스터 ${life.size}마리, 프레임마다 ${each.toFixed(2)}ms`);
    expect(each).toBeLessThan(12);
  });
});
