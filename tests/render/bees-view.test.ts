import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BeeModel } from '../../src/render/bee-model';
import { BeesView, KNOCK_SECONDS } from '../../src/render/bees-view';
import type { Stage } from '../../src/render/scene';
import { GAME_DATA } from '../../src/sim/data';
import { QUEEN, Swarm, type BeeSpot } from '../../src/sim/bees';

const DT = 1 / 60;
const tree = GAME_DATA.wonders.find(w => w.id === 'tree')!;
const spot = (id: number, over: Partial<BeeSpot> = {}): BeeSpot => ({ id, wx: tree.x + id * 200, wy: tree.y, h: 1100, resting: true, brace: 0, ...over });

function setup() {
  const origin = new THREE.Group(), view = new BeesView({ origin, camera: new THREE.PerspectiveCamera() } as unknown as Stage);
  /** 그려지는 메시. 벌은 몸, 머리, 얼굴, 날개를 거느린 묶음 하나다. */
  const drawn = () => { const out: THREE.Object3D[] = []; origin.traverseVisible(o => { if (o instanceof THREE.Mesh) out.push(o); }); return out; };
  const bees = () => origin.children.filter(o => o.visible && o.children.length === 1 && o.children[0].children.length === 3);
  return { origin, view, drawn, bees };
}
const triangles = (o: THREE.Object3D) => {
  let n = 0;
  o.traverseVisible(m => { if (m instanceof THREE.Mesh) n += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3 * (m instanceof THREE.InstancedMesh ? m.count : 1); });
  return n;
};

describe('세계수의 벌', () => {
  it('자리마다 한 마리씩 그 자리에 그리고, 멈춘 벌은 10m 안에서만 까딱인다', () => {
    const { view, bees } = setup(), spots = [spot(0), spot(2)];
    for (let i = 0; i < 300; i++) {
      view.update(DT, spots, true);
      expect(bees()).toHaveLength(2);
      bees().forEach((b, k) => expect(b.position.distanceTo(new THREE.Vector3(spots[k].wx, spots[k].h, -spots[k].wy))).toBeLessThan(10));
    }
    view.update(DT, [], true);
    expect(bees()).toHaveLength(0);
  });

  it('멈추면 집을 보고, 날면 가는 쪽으로 돌아서고, 놀릴 때는 등을 돌렸다가 돌아온다', () => {
    const { view, bees } = setup(), s = spot(0), front = (v = new THREE.Vector3()) => bees()[0].getWorldDirection(v);
    const home = new THREE.Vector3(-s.wx, 0, s.wy).normalize();
    view.update(DT, [s], true);
    expect(front().dot(home)).toBeGreaterThan(.95);
    s.resting = false;
    for (let i = 0; i < 40; i++) { s.wx += 5; view.update(DT, [s], true); }
    expect(front().x).toBeGreaterThan(.6);
    s.resting = true;
    for (let i = 0; i < 90; i++) view.update(DT, [s], true);
    expect(front().dot(home)).toBeGreaterThan(.95);
    view.tease(0);
    for (let i = 0; i < 36; i++) view.update(DT, [s], true);
    expect(front().dot(home)).toBeLessThan(-.4);
    for (let i = 0; i < 90; i++) view.update(DT, [s], true);
    expect(front().dot(home)).toBeGreaterThan(.95);
  });

  it('맞은 벌은 자리에 남아 있어도 두 번 그리지 않고, 쏜 쪽 하늘로 날아가 사라진다', () => {
    const { view, bees, drawn } = setup(), s = spot(1), bearing = Math.atan2(s.wx, s.wy);
    view.update(DT, [s], true);
    expect(view.falling).toBeNull();
    view.knock(1, bearing);
    const from = view.falling!.at.clone();
    expect(from.distanceTo(new THREE.Vector3(s.wx, s.h, -s.wy))).toBeLessThan(1);
    expect(view.falling!.span).toBe(200);
    let t = 0, last = from.clone();
    for (; view.falling; t += DT) {
      expect(bees().length).toBeLessThan(2);
      last = view.falling.at.clone();
      expect(view.falling.t).toBeCloseTo(t, 5);
      view.update(DT, t < .2 ? [s] : [], true);
    }
    expect(t).toBeCloseTo(KNOCK_SECONDS, 1);
    expect(last.y - from.y).toBeGreaterThan(1000);
    expect(last.sub(from).dot(new THREE.Vector3(Math.sin(bearing), 0, -Math.cos(bearing)))).toBeGreaterThan(1000);
    expect(drawn()).toHaveLength(0);
    // 자리 목록에서 빠졌다가 새로 나오면 다시 그린다(새 게임)
    view.update(DT, [s], true);
    expect(bees()).toHaveLength(1);
  });

  it('두 번째 벌을 맞혀도 카메라는 원래 벌의 같은 시간대 위치를 따라간다', () => {
    const { view } = setup(), spots = [spot(0), spot(1)], a = new THREE.Vector3(), b = new THREE.Vector3();
    view.update(0, spots, true);
    view.knock(0, 0);
    view.update(.68, spots, true);
    expect(view.follow(0, a)).toBe(true);
    view.knock(1, 1);
    expect(view.follow(0, b)).toBe(true);
    expect(a.distanceTo(b)).toBeLessThan(.001);
    view.update(KNOCK_SECONDS - .6, [], true);
    expect(view.follow(0, b)).toBe(false);
    expect(view.follow(1, b)).toBe(true);
  });

  it('숨기면 날아가던 벌까지 아무것도 그리지 않는다', () => {
    const { view, drawn } = setup(), all = [spot(0), spot(1), spot(2)];
    view.update(DT, all, true);
    view.knock(0, 1);
    for (let i = 0; i < 40; i++) view.update(DT, all, true);
    expect(drawn().length).toBeGreaterThan(0);
    view.update(DT, all, false);
    expect(drawn()).toHaveLength(0);
    expect(view.falling).toBeNull();
    view.knock(9, 1); view.tease(9);
    expect(view.falling).toBeNull();
  });

  it('실제로 나는 벌을 5초 동안 따라가며 맞히고 놀려도 자리와 자세가 깨지지 않는다', () => {
    const { origin, view } = setup();
    let seed = 7;
    const swarm = new Swarm(GAME_DATA, () => (seed = seed * 16807 % 2147483647) / 2147483647);
    const check = (o: THREE.Object3D) => {
      o.updateMatrix();
      expect(o.matrix.elements.every(Number.isFinite)).toBe(true);
      if (o instanceof THREE.InstancedMesh) expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    };
    let left = [0, 1, 2];
    for (let i = 0; i < 300; i++) {
      swarm.step(DT, left);
      view.update(i % 50 ? DT : 0, swarm.spots, true);
      if (i === 30) { view.knock(0, 1); left = [1, 2]; }
      if (i === 60) { view.knock(1, 1); view.tease(2); left = [2]; }
      if (i === 90) { view.knock(2, 1); left = [QUEEN]; }
      if (i % 5 === 0) origin.traverseVisible(check);
    }
  });

  it('왕벌은 1만 5천, 여왕벌은 2만 5천 삼각형을 넘지 않는다', () => {
    expect(triangles(new BeeModel(false).group)).toBeLessThan(15000);
    expect(triangles(new BeeModel(true).group)).toBeLessThan(25000);
  });
});
