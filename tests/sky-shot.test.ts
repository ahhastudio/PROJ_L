import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SKY_SECONDS, SKY_YARD, skyReach } from '../src/sky-shot';
import { GAME_DATA as data } from '../src/sim/data';
import { corridorMonsters } from '../src/sim/field';
import { newProgress } from '../src/sim/progress';
import { RunSim } from '../src/sim/run';
import { computeStats } from '../src/sim/stats';
import type { ClassId, Launch } from '../src/sim/types';
import { looseCloud, SKY_LANE, SkyRoad, wallCloud } from '../src/render/sky-road';

const b = data.balance, slope = Math.tan(20 * Math.PI / 180);
const fly = (launch: Partial<Launch>, members: ClassId[] = []) => {
  const p = newProgress(), stats = computeStats(p, data);
  const sim = new RunSim(data, stats, corridorMonsters(1, 0, 11.5, 0, data, p, [], undefined as never, 0, 400, 6), { ox: 0, oy: 11.5, bearing: 0, chargeRatio: 1, pitch: 0, ...launch }, members);
  let reason: string | undefined, blast = false;
  for (let i = 0; i < 6000 && !sim.finished; i++) for (const e of sim.step(1 / 60)) {
    if (e.type === 'projEnd') reason = e.reason;
    if (e.type === 'explode') blast = true;
  }
  return { sim, reason, blast, result: sim.result() };
};

describe('하늘로 쏜 공격', () => {
  it('비행 구름은 중심을 비우고 폭발 직후 걷힌다', () => {
    const origin = new THREE.Group(), sky = new SkyRoad(origin);
    const clouds = origin.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
    for (let d = 100; d < 2000; d += 43) {
      sky.update({ wx: 0, wy: d, h: 320, d, bearing: 0, slope }, .25);
      expect(clouds.count).toBeGreaterThan(0);
      expect(clouds.count).toBeLessThanOrEqual(21);
      for (let i = 0; i < clouds.count; i++) {
        clouds.getMatrixAt(i, matrix);
        point.setFromMatrixPosition(matrix);
        const gap = Math.hypot(point.x, point.y + point.z * slope) - matrix.getMaxScaleOnAxis();
        expect(gap).toBeGreaterThanOrEqual(.24 * Math.max(0, -point.z));
      }
    }
    sky.update(null, .3);
    expect(clouds.visible).toBe(false);
  });

  it('천장을 넘어 정한 거리까지 올라가 터지고, 땅의 기록에는 들지 않는다', () => {
    const end = skyReach(computeStats(newProgress(), data).flightSpeed, SKY_SECONDS, b);
    const { reason, result } = fly({ pitch: Math.atan(slope), sky: { slope, end } });
    expect(reason).toBe('sky');
    expect(result.distance).toBeCloseTo(end, 0);
    expect(end * slope).toBeGreaterThan(b.shot.ceiling);
    expect(result.peaceful).toBe(true);
    expect(result.bearing).toBeUndefined();
  });

  it('합동기도 하늘 끝에서 크게 터진다', () => {
    const { reason, blast } = fly({ pitch: Math.atan(slope), sky: { slope, end: 900 } }, ['sword', 'archer']);
    expect(reason).toBe('sky');
    expect(blast).toBe(true);
  });

  it('겨눈 값이 없으면 예전처럼 천장에서 끝난다(습격·봇)', () => {
    const { result } = fly({ pitch: Math.atan(slope) });
    expect(result.distance).toBeLessThanOrEqual((b.shot.ceiling - b.shot.launchHeight) / slope + 1);
    expect(result.peaceful).toBeUndefined();
  });

  it('처음이나 다 키운 뒤나 2초 가까이 난다', () => {
    for (const v of [30, 60, 160, 400]) {
      const reach = skyReach(v, SKY_SECONDS, b);
      expect(reach).toBeGreaterThan(v * SKY_SECONDS * .99);
      expect(skyReach(v, SKY_SECONDS / 2, b)).toBeLessThan(reach);
    }
    expect(SKY_YARD).toBeGreaterThan(100);
  });
});

describe('구름 길', () => {
  const puff = { far: 0, right: 0, up: 0, size: 0 };
  it('흩어진 구름은 언제나 공격과 카메라의 길을 비운다', () => {
    for (let n = 0; n < 400; n++) { looseCloud(n, 0, puff); expect(Math.hypot(puff.right, puff.up)).toBeGreaterThan(SKY_LANE * .84 + puff.size); }
  });
  it('구름 벽은 멀리서는 막혀 있다가 공격이 닿기 전에 고리로 열린다', () => {
    for (let n = 1; n < 12; n++) for (let i = 0; i < 15; i++) {
      wallCloud(n, i, n * 620 - 600, puff);
      if (i === 0) expect(Math.hypot(puff.right, puff.up)).toBeLessThan(SKY_LANE);
      wallCloud(n, i, n * 620 + 60, puff);
      expect(Math.hypot(puff.right, puff.up)).toBeGreaterThan(SKY_LANE + puff.size);
    }
  });
});
