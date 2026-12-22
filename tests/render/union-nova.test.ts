import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Stage } from '../../src/render/scene';
import { NOVA_SECONDS, UnionNova } from '../../src/render/union-nova';
import { CLASS_ORDER, type ClassId } from '../../src/sim/types';
import { BLAST_FREEZE, NOVA_BEATS, impactShot } from '../../src/union-cinema';

vi.mock(import('../../src/render/toon-fx'), async (original) => ({ ...await original(), shapeTexture: () => new THREE.Texture() }));

const R = 15;
const setup = () => {
  const origin = new THREE.Group();
  const stage = { origin, place: (o: THREE.Object3D, x: number, y: number, h = 0) => { o.position.set(x, h, -y); } } as unknown as Stage;
  const nova = new UnionNova(stage), group = origin.children[0] as THREE.Group;
  const fire = (n: number, h = 0) => nova.detonate(0, 0, h, R, 'sword_mage', CLASS_ORDER.slice(0, n) as ClassId[], 0);
  const box = new THREE.Box3(), at = new THREE.Vector3(), m = new THREE.Matrix4();
  /** 지금 보이는 뭉게구름이 차지한 폭과 높이 */
  const cloud = () => {
    const mesh = group.children.find((c) => c instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    box.makeEmpty();
    for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); if (m.getMaxScaleOnAxis() > .01) box.expandByPoint(at.setFromMatrixPosition(m)); }
    return box.isEmpty() ? { wide: 0, tall: 0 } : { wide: box.max.x - box.min.x, tall: box.max.y - box.min.y };
  };
  return { nova, group, fire, cloud, shown: () => group.children.filter((c) => c.visible).length };
};

describe('인원수마다 다른 폭발', () => {
  it('2인은 구름 없이 돔만 부풀다가 한 점에서 터지고, 3인은 넓게 퍼지고, 4인은 높이 솟는다', () => {
    const { nova, fire, cloud } = setup();
    fire(2); nova.at(BLAST_FREEZE + .8, BLAST_FREEZE);
    expect(cloud().wide).toBe(0);
    nova.at(BLAST_FREEZE + NOVA_BEATS[2][1][0] + .6, BLAST_FREEZE);
    const ball = cloud();
    expect(ball.wide).toBeGreaterThan(R);
    fire(3); nova.at(BLAST_FREEZE + 1.1, BLAST_FREEZE);
    const triad = cloud();
    fire(4); nova.at(BLAST_FREEZE + 1.1, BLAST_FREEZE);
    const tower = cloud();
    expect(ball.tall).toBeLessThan(R * .4);
    expect(triad.wide).toBeGreaterThan(R * 2);
    expect(tower.tall).toBeGreaterThan(triad.tall * 1.25);
  });

  it('3인은 세 폭심이 차례로 터진다', () => {
    const { nova, fire, cloud } = setup();
    fire(3);
    const wide = NOVA_BEATS[3].map(([at]) => { nova.at(BLAST_FREEZE + at + .1, BLAST_FREEZE); return cloud().wide; });
    expect(wide[0]).toBeGreaterThan(0);
    expect(wide[1]).toBeGreaterThan(wide[0] * 2);
    expect(NOVA_BEATS[3].map((b) => b[0])).toEqual([...NOVA_BEATS[3].map((b) => b[0])].sort((a, b) => a - b));
  });

  it.each([2, 3, 4])('%i인: 끝까지 그려도 값이 깨지지 않고 제때 사라진다(공중에서도)', (n) => {
    const { nova, group, fire, shown } = setup();
    for (const h of [0, 60]) {
      fire(n, h);
      for (let t = 0; t < NOVA_SECONDS; t += 1 / 30) {
        nova.at(t, BLAST_FREEZE);
        for (const c of group.children) if (c.visible) for (const v of [...c.position.toArray(), ...c.scale.toArray()]) expect(Number.isFinite(v)).toBe(true);
        expect(shown()).toBeGreaterThan(0);
      }
      nova.at(NOVA_SECONDS, BLAST_FREEZE);
      expect(nova.active).toBe(false);
    }
  });

  it.each([2, 3, 4])('%i인: 박자가 바뀌어도 카메라는 이어서 움직인다', (n) => {
    const at = (t: number) => impactShot(t, BLAST_FREEZE, R, 3, 16 / 9, n), step = 1 / 60;
    for (let t = BLAST_FREEZE; t < NOVA_SECONDS; t += step) {
      const a = at(t), b = at(t + step);
      expect(Math.abs(b.ahead - a.ahead), t.toFixed(2)).toBeLessThan(R * .14);
      expect(Math.abs(b.lookUp - a.lookUp), t.toFixed(2)).toBeLessThan(R * .1);
    }
  });
});
