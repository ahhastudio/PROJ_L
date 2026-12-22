import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GroundRift } from '../../src/render/ground-rift';

const DT = 1 / 60;
const make = () => {
  const root = new THREE.Group(), rift = new GroundRift(root, [0xffffff, 0x2f8cff, 0xff4d1c, 0x1fd8b4]);
  const u = (rift.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms;
  return { rift, u };
};

describe('4인 합동기가 가르는 땅', () => {
  it('기술 머리 아래에 진행 방향으로 놓이고, 아무리 빨라도 무늬는 한 프레임에 2m 넘게 흐르지 않는다', () => {
    const { rift, u } = make();
    expect(rift.group.visible).toBe(false);
    rift.start();
    rift.drive(120, 340, Math.PI / 2, 6000, DT);
    rift.update(DT);
    expect(rift.group.visible).toBe(true);
    expect(rift.group.position.toArray()).toEqual([120, 0, -340]);
    const ahead = new THREE.Vector3(0, 0, -1).applyEuler(rift.group.rotation);
    expect(ahead.x).toBeCloseTo(1);      // 방위 90도는 동쪽(+x)
    expect(u.uD.value).toBeGreaterThan(0);
    expect(u.uD.value).toBeLessThan(2);
  });

  it('느리게 날 때는 땅에 붙어 실제 거리만큼 흐른다', () => {
    const { rift, u } = make();
    rift.start();
    for (let i = 0; i < 60; i++) { rift.drive(0, i, 0, 30, DT); rift.update(DT); }
    expect(u.uD.value).toBeCloseTo(30);
  });

  it('화면이 멎은 동안은 그대로 있고, 기술이 떠나면 제자리에서 닫힌 뒤 사라진다', () => {
    const { rift, u } = make();
    rift.start();
    rift.drive(5, 6, 0, 500, DT);
    rift.update(DT);
    rift.update(0);
    expect(u.uShut.value).toBe(1);
    rift.update(DT);
    expect(u.uShut.value).toBeLessThan(1);
    expect(rift.group.position.x).toBe(5);
    for (let i = 0; i < 60; i++) rift.update(DT);
    expect(rift.group.visible).toBe(false);
  });

  it('박자마다 지금 머리 자리에서 크게 터지고, 새로 시작하면 지난 자국이 남지 않는다', () => {
    const { rift, u } = make(), beats = u.uBeat.value as number[];
    rift.start();
    for (let i = 0; i < 30; i++) { rift.drive(0, 0, 0, 500, DT); rift.update(DT); }
    rift.beat();
    expect(Math.max(...beats)).toBeCloseTo(u.uD.value + 2);
    rift.start();
    expect(u.uD.value).toBe(0);
    expect(beats.filter((b) => b > -100)).toEqual([2]);
  });
});
