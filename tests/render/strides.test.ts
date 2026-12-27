import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createActor, type Actor } from '../../src/render/assets';
import { catPath } from '../../src/render/yard-cat';

const turns = (a: Actor) => {
  const out: number[] = [];
  a.object.traverse((o: THREE.Object3D) => out.push(o.rotation.x, o.rotation.y, o.rotation.z));
  return out;
};
const gap = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

it('늑대와 거미는 달리기마다 다리를 다르게 놀리고, 풀면 제 걸음으로 돌아온다', () => {
  for (const [kind, runs] of [['wolf', ['gallop']], ['spider', ['scuttle', 'pounce']]] as const) for (const run of runs) {
    vi.spyOn(Math, 'random').mockReturnValue(.5);
    const actor = createActor(kind), twin = createActor(kind);
    for (const a of [actor, twin]) { a.play('walk'); a.update(.1); }
    actor.setStride!(run, .1); actor.update(.01);
    const early = turns(actor);
    actor.setStride!(run, .5); actor.update(.01);
    expect(gap(early, turns(actor))).toBeGreaterThan(.3);
    actor.setStride!(null, 0); actor.update(.01);
    twin.update(.03);
    expect(gap(turns(twin), turns(actor))).toBeLessThan(.02);
  }
});

it('고양이가 도는 길은 나무를 비키면서 이어진다', () => {
  const trees = [{ wx: 0, wy: 34, radius: 2 }, { wx: 30, wy: -16, radius: 3 }], path = catPath(trees);
  path.forEach((d, i) => {
    const a = i * Math.PI * 2 / path.length;
    expect(Math.abs(d - path[(i + 1) % path.length])).toBeLessThanOrEqual(1);
    for (const t of trees) expect(Math.hypot(d * Math.sin(a) - t.wx, d * Math.cos(a) - t.wy) - t.radius).toBeGreaterThan(3.3);
  });
});
