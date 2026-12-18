import { Stage } from '../../src/render/scene';
import { Yard } from '../../src/render/yard';
import { propModels } from '../../src/render/models';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { PILE_RELICS, RelicPile } from '../../src/render/relic-pile';
import { relicModel } from '../../src/render/relic-models';

const all = data.relics.map((r) => r.id);
const body = (pile: RelicPile) => pile.root.children[0] as THREE.Mesh;

it('도감의 모든 유물이 하나씩 있어도 고유한 입체 모델이 놓인다', () => {
  expect([...PILE_RELICS].sort()).toEqual([...all].sort());
  const pile = new RelicPile();
  const distinct = new Set<string>();
  for (const id of PILE_RELICS) {
    const model = relicModel(id);
    model.computeBoundingBox();
    const size = model.boundingBox!.getSize(new THREE.Vector3());
    expect(Math.min(size.x, size.y, size.z), id).toBeGreaterThan(0);
    const vertices = model.getAttribute('position');
    distinct.add(Buffer.from(vertices.array.buffer).toString('base64'));
    expect(pile.set([id]), id).toBe(true);
    expect(body(pile).geometry.getAttribute('position').count).toBeGreaterThan(vertices.count);
  }
  expect(distinct.size).toBe(all.length);
});

it('빈 마당, 중복, 순서가 다른 저장, 초기화와 재획득을 처리한다', () => {
  const pile = new RelicPile();
  pile.set(['unknown']);
  expect(pile.root.visible).toBe(false);
  pile.set(['gold_ring', 'steel_longsword']);
  const original = body(pile);
  expect(pile.set(['steel_longsword', 'gold_ring', 'unknown', 'gold_ring'])).toBe(false);
  expect(body(pile)).toBe(original);
  let disposed = 0;
  original.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.addEventListener('dispose', () => disposed++);
  });
  pile.set([]);
  expect(disposed).toBe(2);
  expect(pile.root.visible).toBe(false);
  expect(pile.root.children).toHaveLength(0);
  pile.set(['gold_ring']);
  expect(pile.root.visible).toBe(true);
});

it('1·5·20·40개를 모아도 본체와 외곽선 한 쌍으로 마당 한쪽에 들어간다', () => {
  const pile = new RelicPile();
  for (const n of [1, 5, 20, 40]) {
    pile.set(all.slice(0, n));
    expect(pile.root.children).toHaveLength(1);
    const mesh = body(pile);
    expect(mesh.children.map((o) => o.name)).toEqual(['outline']);
    const bounds = new THREE.Box3().setFromObject(pile.root);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeLessThan(2.6);
    expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThan(2.55);
    expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThan(1.7);
  }
});

it('유물이 시야를 가리면 숨기고 수집이나 초기화 후에도 현재 더미만 표시한다', () => {
  const stage = { origin: new THREE.Group(), place: Stage.prototype.place } as Stage;
  const yard = new Yard(stage, data, propModels());
  const pile = stage.origin.getObjectByName('relic-pile')!;
  const aimThroughPile = () => yard.update(-11, 1.4, 1.5, -3, 1.4, 1);
  const aimAway = () => yard.update(0, 6, 2, 0, 11, 1);
  yard.setRelics(all, stage);
  expect(pile.visible).toBe(true);
  aimThroughPile();
  expect(pile.visible).toBe(false);
  aimAway();
  expect(pile.visible).toBe(true);
  aimThroughPile();
  yard.setRelics(['gold_ring'], stage);
  expect(pile.visible).toBe(true);
  expect((pile.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.opacity).toBe(1);
  yard.setRelics([], stage);
  aimAway();
  expect(pile.visible).toBe(false);
});
