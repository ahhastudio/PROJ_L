import { expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { FieldLife } from '../../src/sim/field-life';
import { Population } from '../../src/sim/population';

it('공격이 끝난 자리의 마물이 놀라 뛰어오른 뒤 그 길로 집을 향해 달린다', () => {
  const w = new Population(data), life = new FieldLife(w, data.balance.cellSize), b = .3, x = 150 * Math.sin(b), y = 150 * Math.cos(b);
  expect(life.rouse(x, y, b)).toBeGreaterThan(50);
  const angry = [...life.values()].filter((c) => c.mood === 'rage'), was = angry.map((c) => [Math.hypot(c.at.wx, c.at.wy), Math.abs(c.at.wx * Math.cos(b) - c.at.wy * Math.sin(b))]);
  const poses = new Set<string>();
  let high = 0;
  for (let t = 0; t < 2.8; t += 1 / 60) { life.step(1 / 60); for (const c of angry) { poses.add(c.pose); high = Math.max(high, c.hop); } }
  for (const pose of ['startle', 'taunt', 'walk']) expect(poses.has(pose)).toBe(true);
  expect(high).toBeGreaterThan(.7);
  const mean = (xs: number[]) => xs.reduce((a, c) => a + c, 0) / xs.length;
  expect(mean(angry.map((c, i) => was[i][0] - Math.hypot(c.at.wx, c.at.wy)))).toBeGreaterThan(8);
  expect(mean(angry.map((c, i) => was[i][1] - Math.abs(c.at.wx * Math.cos(b) - c.at.wy * Math.sin(b))))).toBeGreaterThan(2);
  // 첫 결계가 서 있으면 그 너머의 무리는 화만 내고 넘어오지 못한다
  life.clear();
  life.rouse(190 * Math.sin(b), 190 * Math.cos(b), b, 200);
  const held = [...life.values()].filter((c) => c.held), stood = held.map((c) => ({ ...c.at }));
  expect(held.length).toBeGreaterThan(10);
  for (let t = 0; t < 2.8; t += 1 / 60) life.step(1 / 60);
  held.forEach((c, i) => expect(Math.hypot(c.at.wx - stood[i].wx, c.at.wy - stood[i].wy)).toBeLessThan(.01));
  life.clear();
  expect(w.placed.size).toBe(0);
});
