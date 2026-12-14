import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BeastPack } from '../../src/render/beasts';
import { beastPhase } from '../../src/beast-phase';
import { CLASS_ORDER } from '../../src/sim/types';
import { CameraRig } from '../../src/render/camera';
import type { Stage } from '../../src/render/scene';
import { MAKERS, bindEnergy, flightEnergy, setArrowWidth, setWaveScale } from '../../src/render/skill-visuals';
import { makeBlast } from '../../src/render/toon-fx';
import { makeUnionBody } from '../../src/render/union-bodies';
import { GAME_DATA } from '../../src/sim/data';

vi.mock(import('../../src/render/toon'), async (original) => ({
  ...await original(),
  glowTexture: () => new THREE.CanvasTexture({} as HTMLCanvasElement),
}));

vi.mock('../../src/render/prop-assets', () => ({
  bakedProp: () => new THREE.BufferGeometry(),
}));

describe('신수 동행', () => {
  it.each(CLASS_ORDER)('%s 차지 중에는 옆에 서고 발사 후에는 공격 중심을 유지한다', cls => {
    const pack = new BeastPack();
    pack.setMembers([cls], [cls]);
    const actor = pack.group.children.find(c => c.visible && c instanceof THREE.Group)!;
    pack.flank(.3, 1, true);
    expect(Math.abs(actor.position.x)).toBeGreaterThan(1);
    for (const time of [0, .12, .6, 1.4]) {
      pack.flank(time, 1);
      expect(actor.position.x).toBe(0);
    }
  });

  it.each([2, 3])('%i인 합동기는 열린 신수만 같은 방향으로 돌며 지면 위에 남는다', n => {
    const pack = new BeastPack();
    const members = CLASS_ORDER.slice(0, n);
    const phase = beastPhase(Infinity, n);
    const height = 2.2;
    pack.setMembers(members, members.slice(1));
    const actors = pack.group.children.filter(c => c.visible && c instanceof THREE.Group);
    expect(actors).toHaveLength(n);
    for (let step = 0; step < 12; step++) {
      const spin = step * Math.PI / 6;
      pack.update(phase, step / 12, spin, 3.22, true, height);
      actors.forEach((actor, i) => {
        expect(actor.children[0].visible).toBe(i > 0);
        const angle = spin + i * 2 * Math.PI / n;
        expect(actor.position.x).toBeCloseTo(3.22 * 1.47 * Math.cos(angle));
        expect(actor.position.y + height).toBeGreaterThan(1.5);
        expect(actor.rotation.z).toBeCloseTo(angle - Math.PI / 2);
      });
    }
  });
});

describe('공격 이펙트', () => {
  it('검기는 폭과 추적 거리가 변해도 앞날 전체가 수평이고 중앙이 진행 방향으로 앞선다', () => {
    const wave = MAKERS.sword();
    const blade = wave.group.children.find(o => o.renderOrder === 2) as THREE.Mesh;
    const pos = blade.geometry.getAttribute('position'), uv = blade.geometry.getAttribute('uv');
    for (const [width, view] of [[2, 1], [5, 2.4], [2, 2.4]]) {
      setWaveScale(wave, width, 1, view, 1.5);
      const edge: THREE.Vector3[] = [];
      for (let i = 0; i < pos.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(pos, i).multiply(wave.group.scale);
        expect(point.y + wave.height).toBeGreaterThan(0);
        if (uv.getY(i) === 0) edge.push(point);
      }
      const span = width;
      expect(edge[0].x).toBeCloseTo(-span);
      expect(edge.at(-1)!.x).toBeCloseTo(span);
      expect(edge.every(p => p.y === edge[0].y)).toBe(true);
      expect(edge[Math.floor(edge.length / 2)].z).toBeLessThan(edge[0].z);
    }
  });

  it.each(['sword', 'priest', 'archer', 'mage'] as const)('%s 남은 힘은 빛만 바꾸며 재사용하면 복구된다', cls => {
    const v = MAKERS[cls]();
    bindEnergy(v);
    const size = v.group.scale.clone();
    const shader = v.group.getObjectsByProperty('isMesh', true).find(o =>
      (o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms?.uEnergy) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const u = shader.material.uniforms.uEnergy;
    expect(flightEnergy(v, 1, 0)).toBe(1);
    flightEnergy(v, 0, 0.1);
    expect(u.value).toBeGreaterThan(0);
    expect(u.value).toBeLessThan(1);
    flightEnergy(v, 0, 1);
    expect(u.value).toBeCloseTo(0);
    expect(v.group.scale).toEqual(size);
    bindEnergy(v);
    expect(u.value).toBe(1);
  });

  it('검사·마법사·성직자 등불은 확대와 흔들림 중에도 받침이 땅 위에 남는다', () => {
    const lamp = makeUnionBody('sword_mage_priest')!;
    const visual = new THREE.Group();
    visual.add(lamp.group);
    const base = lamp.group.children[0].children[0] as THREE.Mesh;
    const point = new THREE.Vector3();
    for (const scale of [1, Math.sqrt(2.4), 3]) {
      visual.scale.setScalar(scale);
      visual.position.y = lamp.minHeight!(scale);
      for (const tilt of [-0.65, 0, 0.65]) {
        visual.rotation.set(0.25, 0, tilt, 'YXZ');
        for (const t of [0, Math.PI / 8, 3 * Math.PI / 8]) {
          lamp.update(t, 0);
          visual.updateMatrixWorld(true);
          const pos = base.geometry.attributes.position;
          let y = Infinity;
          for (let i = 0; i < pos.count; i++) y = Math.min(y, point.fromBufferAttribute(pos, i).applyMatrix4(base.matrixWorld).y);
          expect(y - 0.07 * scale).toBeGreaterThan(0.29);
        }
      }
    }
    expect(makeUnionBody('sword_archer_mage')!.minHeight).toBeUndefined();
  });

  it('회오리는 양 끝에서 사라지는 띠가 회전하고, 바닥에서 위로 넓어진다', () => {
    const body = makeUnionBody('sword_archer')!;
    const ribbons = body.group.children.filter(o => o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) as THREE.Mesh[];
    expect(ribbons.length).toBeGreaterThan(1);
    for (const ribbon of ribbons) {
      const pos = ribbon.geometry.getAttribute('position');
      const row = pos.count / 2;
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
      expect(at(0).distanceTo(at(row))).toBeCloseTo(0);
      expect(at(row - 1).distanceTo(at(pos.count - 1))).toBeCloseTo(0);
      expect(at(0).y).toBeLessThan(at(row - 1).y);
      expect(Math.hypot(at(0).x, at(0).z)).toBeLessThan(Math.hypot(at(row - 1).x, at(row - 1).z));
    }
    body.update(0, 0);
    const angle = ribbons[0].rotation.y;
    body.update(0.1, 2);
    expect(ribbons[0].rotation.y).not.toBe(angle);
  });

  it('성직자의 공격 폭은 넓어져도 별의 가로세로 비율은 일정하다', () => {
    const wave = MAKERS.priest();
    for (const width of [3, 6.5, 3]) {
      setWaveScale(wave, width, 1, 1.8, 1.2);
      const seal = wave.anim[0].getWorldScale(new THREE.Vector3());
      expect(seal.x).toBeCloseTo(seal.y);
      expect(wave.group.scale.x).toBeCloseTo(width);
    }
  });

  it('강화한 화살을 풀에서 다시 꺼내 쓸 때 폭과 높이가 돌아온다', () => {
    const v = MAKERS.archer();
    const arrow = v.anim[1], height = v.height;
    setArrowWidth(v, 3);
    expect(arrow.scale.x).toBeGreaterThan(1);
    expect(v.height).toBeGreaterThan(height);
    setArrowWidth(v, 0.5);
    expect(arrow.scale.toArray()).toEqual([1, 1, 1]);
    expect(v.height).toBe(height);
  });

  it('파이어볼의 앞은 입체로 둥글고 꼬리는 비행 방향의 뒤로만 뻗는다', () => {
    const v = MAKERS.mage();
    const core = v.anim[0] as THREE.Mesh, tail = v.anim[3] as THREE.Mesh;
    const front = new THREE.Box3().setFromObject(core);
    const wake = new THREE.Box3().setFromObject(tail);
    expect(front.min.z).toBeLessThan(-.8);
    expect(front.max.z).toBeGreaterThan(1);
    expect(wake.min.z).toBeGreaterThanOrEqual(0);
    expect(wake.max.z).toBeGreaterThan(6);
    expect(wake.max.y).toBeLessThan(1);
    v.group.rotation.y = -Math.PI / 2;
    const turned = new THREE.Box3().setFromObject(v.group);
    expect(turned.min.x).toBeLessThan(-6);
  });

  it('화살, 불덩이, 폭발은 가려짐을 검사하되 잉크 후처리에 깊이를 남기지 않는다', () => {
    for (const obj of [MAKERS.archer().group, MAKERS.mage().group, makeBlast().ball]) {
      obj.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        expect(child.material.depthTest).toBe(true);
        expect(child.material.depthWrite).toBe(false);
      });
    }
  });

  it.each([60, 900])('세로 화면에서 합동기의 중심을 따라간다 (속도 %i)', (speed) => {
    const camera = new THREE.PerspectiveCamera(55, 390 / 844, 0.1, 40000);
    const rig = new CameraRig({ camera } as Stage, GAME_DATA.balance.camera);
    rig.drama = 1;
    for (let i = 0; i < 120; i++) {
      rig.follow(0, 0, Math.PI / 4, 1 / 30, 1.2, speed);
      rig.update(1 / 30);
      if (i < 60) continue;
      camera.updateMatrixWorld();
      const center = new THREE.Vector3(0, 2.2, 0).project(camera);
      expect(Math.abs(center.x)).toBeLessThan(0.2);
    }
  });
});
