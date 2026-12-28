import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Assault } from '../../src/motion/assault';
import { siegeStrike } from '../../src/motion/siege-strikes';
import { SWING_HIT } from '../../src/sim/yard-visitors';
import { createActor, preloadAssets, WEAPON_TIP, type ManifestEntry } from '../../src/render/assets';
import manifest from '../../src/render/asset-manifest.json';
import { monsterModel } from '../../src/render/monster-model';
import { createPrimitiveActor } from '../../src/render/primitive-actors';

const types = ['demon', 'orc', 'golem', 'skeleton', 'goblin'];

describe('마당 습격의 공격 자세', () => {
  beforeAll(async () => {
    // 실제 뼈대와 무기를 사용하고 GPU에 올릴 그림만 생략한다.
    vi.stubGlobal('self', globalThis);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
    const loader = new GLTFLoader();
    const loaded = await preloadAssets({
      manifest: Object.fromEntries(Object.entries(manifest).filter(([key]) => types.includes(key))) as unknown as Record<
        string,
        ManifestEntry
      >,
      original: true,
      fileUrl: (f) => join(import.meta.dirname, '../../public/assets', f),
      load: async (path) => loader.parseAsync(Uint8Array.from(await readFile(path)).buffer, ''),
    });
    await loaded.background;
  });
  afterAll(() => vi.unstubAllGlobals());

  function attacker(kind: string) {
    const actor = createActor(kind),
      body = actor.object,
      a = new Assault(0.5);
    actor.setVisitorPose!('bash', 0, true, a);
    actor.play('idle');
    return (phase: number) => {
      a.swingAt(kind, phase);
      body.scale.set(1 + 0.4 * a.compress, 1 - a.compress, 1 + 0.4 * a.compress);
      body.position.set(0, a.lift, a.push);
      actor.update(0);
      body.updateMatrixWorld(true);
      const joint = (name: string) => body.getObjectByName(name)!.getWorldPosition(new Vector3());
      return {
        right: joint('hand_r'),
        left: joint('hand_l'),
        grip: kind === 'demon' ? joint('heldWeapon') : null,
        tip: kind === 'demon' ? joint(WEAPON_TIP) : null,
      };
    };
  }

  it('악마는 창을 뒤로 당겨 겨눈 뒤 양손보다 창끝을 먼저 울타리에 꽂는다', () => {
    const at = attacker('demon'),
      guard = at(0),
      loaded = at(0.39),
      hit = at(SWING_HIT);
    expect(loaded.tip!.y).toBeLessThan(loaded.grip!.y);
    expect(hit.tip!.z - loaded.tip!.z).toBeGreaterThan(0.55);
    expect(hit.tip!.z).toBeGreaterThan(0.83);
    expect(hit.tip!.z).toBeLessThan(1.06);
    expect(hit.tip!.y).toBeGreaterThan(0.42);
    expect(hit.tip!.y).toBeLessThan(0.81);
    expect(hit.tip!.z - hit.grip!.z).toBeGreaterThan(0.62);
    expect(hit.tip!.z - hit.left.z).toBeGreaterThan(0.4);
    expect(at(1).tip!.distanceTo(guard.tip!)).toBeLessThan(0.001);
  });

  it('오크는 오른팔을 뒤로 열었다가 몸 앞을 가로지르고 반대팔은 거둔다', () => {
    const at = attacker('orc'),
      load = at(0.39),
      hit = at(SWING_HIT);
    expect(load.right.x).toBeLessThan(-0.6);
    expect(hit.right.x - load.right.x).toBeGreaterThan(0.4);
    expect(hit.right.z - load.right.z).toBeGreaterThan(1);
    expect(hit.right.z).toBeGreaterThan(0.8);
    expect(hit.left.z).toBeLessThan(load.left.z);
  });

  it('모델이 로드되지 않아도 삼지창 끝을 앞으로 내밀고 원래 자세로 돌아온다', () => {
    const actor = createPrimitiveActor('demon'),
      a = new Assault(0.5);
    actor.setVisitorPose!('bash', 0, true, a);
    const tip = (phase: number) => {
      a.swingAt('demon', phase);
      actor.update(0);
      return actor.object.getObjectByName(WEAPON_TIP)!.getWorldPosition(new Vector3());
    };
    const start = tip(0),
      load = tip(0.39),
      hit = tip(SWING_HIT);
    expect(hit.z - load.z).toBeGreaterThan(0.5);
    expect(hit.y).toBeLessThan(load.y);
    expect(tip(1).distanceTo(start)).toBeLessThan(0.001);
  });

  it('해골은 왼손을 내리치되 울타리 반대쪽으로 손이 빠져나오지 않는다', () => {
    const at = attacker('skeleton'),
      load = at(0.39),
      hit = at(SWING_HIT);
    expect(load.left.y - hit.left.y).toBeGreaterThan(0.5);
    expect(hit.left.z).toBeGreaterThan(0.76);
    expect(hit.left.z).toBeLessThan(0.9);
  });

  it('골렘은 두 주먹을 머리 바깥으로 들고 양쪽을 함께 내리친다', () => {
    const at = attacker('golem'),
      up = at(0.39),
      down = at(SWING_HIT);
    expect(up.left.x - up.right.x).toBeGreaterThan(2);
    for (const hand of ['left', 'right'] as const) {
      expect(up[hand].y - down[hand].y).toBeGreaterThan(1.15);
      expect(down[hand].z).toBeGreaterThan(0.59);
      expect(at(0.65)[hand].distanceTo(down[hand])).toBeLessThan(0.001);
    }
  });

  it.each(types)('%s의 대열은 가속과 반동을 별도 자세로 그리고 합성 비율을 지킨다', (kind) => {
    const a = new Assault(0.5),
      move = siegeStrike(kind)!;
    const geo = monsterModel(kind, true).geometry;
    expect(geo.morphAttributes.position).toHaveLength(8);
    expect(geo.morphAttributes.normal).toHaveLength(8);
    const weights = Array(8).fill(0);
    [0.39, move.drive, SWING_HIT, move.recover].forEach((k, i) => {
      a.swingAt(kind, k);
      a.weights(weights);
      expect(weights[4 + i]).toBeCloseTo(1);
    });
    for (let i = 0; i <= 100; i++) {
      a.swingAt(kind, i / 100);
      a.weights(weights);
      expect(Math.min(...weights)).toBeGreaterThanOrEqual(-1e-8);
      expect(weights.reduce((sum, w) => sum + w, 0)).toBeLessThanOrEqual(1.00001);
    }
  });
});
