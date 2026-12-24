import { expect, it } from 'vitest';
import { BoxGeometry, MeshBasicMaterial, SkinnedMesh, Vector3 } from 'three';
import { CatRig } from '../../src/render/cat-rig';
import { bound, Flow, flop, gallop, stalk, type Body } from '../../src/render/cat-gait';

const jump = (a: Body, b: Body): number => Math.max(...(Object.keys(a) as (keyof Body)[]).map(k => Math.abs(a[k] - b[k])));

it('달리는 걸음은 한 바퀴를 돌아도 끊기지 않고, 앞다리와 뒷다리가 반대로 움직인다', () => {
  expect(jump(gallop(.9999), gallop(0))).toBeLessThan(.01);
  for (let p = 0; p < 1; p += .01) expect(jump(gallop(p), gallop(p + .01))).toBeLessThan(.12);
  expect(gallop(0).front).toBeLessThan(-1);
  expect(gallop(0).hind).toBeGreaterThan(1);
  expect(gallop(.5).front).toBeGreaterThan(gallop(.5).hind);
});

it('동작이 바뀌어도 한 프레임에 튀지 않고 새 동작까지 이어진다', () => {
  const flow = new Flow(), moves: [string, (t: number) => Body][] = [['gallop', t => gallop(t * 2.7 % 1)], ['leap', t => bound(t / .6)], ['flop', t => flop(t / .5)], ['stalk', t => stalk(t)]];
  let last: Body | undefined;
  for (const [name, at] of moves) for (let t = 0; t < .5; t += 1 / 60) {
    const now = flow.to(name, at(t), 1 / 60);
    if (last) expect(jump(last, now)).toBeLessThan(.75);
    last = now;
  }
  expect(jump(last!, stalk(.5 - 1 / 60))).toBeLessThan(.4);
});

it('엉덩이를 흔드는 동안 네 발은 땅에 붙어 제자리를 딛는다', () => {
  const rig = new CatRig(), mesh: SkinnedMesh = rig.skin(new BoxGeometry(), new MeshBasicMaterial());
  for (let t = 0; t < .5; t += .05) {
    rig.pose(stalk(t, 1.5));
    rig.root.updateMatrixWorld(true);
    // 아래쪽 다리뼈가 옮긴 발바닥 한가운데
    [4, 6, 8, 10].forEach((bone, i) => {
      const x = (i % 2 ? -1 : 1) * (i < 2 ? .584 : .654), z = i < 2 ? .85 : -1.14;
      const sole = new Vector3(x, 0, z + .06).applyMatrix4(mesh.skeleton.boneInverses[bone]).applyMatrix4(mesh.skeleton.bones[bone].matrixWorld);
      expect(Math.abs(sole.y)).toBeLessThan(.02);
      expect(Math.abs(sole.x - x)).toBeLessThan(.02);
    });
  }
});
