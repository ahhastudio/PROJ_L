import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CRASH, DragonView, FALL_SECONDS, POOF } from '../../src/render/dragon-view';
import { CAMP_BOOM, CAMP_SECONDS, campCamera, DwarfCampView } from '../../src/render/dwarf-camp';
import { humanCastle } from '../../src/render/human-castle';
import { marchPose, MARCH_SECONDS, VANGUARD } from '../../src/render/royal-march';
import { ELF_LOOKS } from '../../src/render/elf-costumes';
import { worldTree } from '../../src/render/world-tree';
import type { Stage } from '../../src/render/scene';

describe('랜드마크 장면', () => {
  it('장궁 앞의 네 명은 머리와 표정, 옷 색이 모두 다르다', () => {
    const front = ELF_LOOKS.slice(-4);
    for (const key of [0, 1, 3, 4]) expect(new Set(front.map(look => look[key])).size).toBe(4);
    expect(new Set(ELF_LOOKS.map(look => look.join('/'))).size).toBe(ELF_LOOKS.length);
  });

  it('세계수 잎이 장궁을 건네는 동안에만 떨어진다', () => {
    const tree = worldTree();
    const petals = tree.group.children.find(o => o instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    tree.pose('idle', 0);
    expect(petals.visible).toBe(false);
    tree.pose('fallen', .6);
    expect(petals.visible).toBe(true);
    expect(petals.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    tree.pose('fallen', 1);
    expect(petals.visible).toBe(false);
  });

  it('용은 착지한 후에 금화를 터뜨리고, 정산할 때 다시 쓰러뜨려도 박자를 반복하지 않는다', () => {
    const origin = new THREE.Group();
    const view = new DragonView({ origin } as unknown as Stage);
    const beats: string[] = [];
    view.onFallBeat = beat => beats.push(beat);
    view.update(0);
    view.fall();
    for (let i = 1; i <= 100; i++) {
      const t = i / 23;
      view.update(t);
      if (i === 41) view.fall();
      expect(beats).toEqual(t < CRASH ? [] : t < POOF ? ['crash'] : ['crash', 'gold']);
      if (t > FALL_SECONDS) expect(view.model.group.visible).toBe(false);
    }
    expect(view.mode).toBe('gone');
    view.sleep();
    expect(view.model.group.visible).toBe(true);
    expect(view.fallTime).toBe(0);
  });

  it('장작이 타오를 때도 카메라가 앞에 있고, 야영지는 장면이 끝나면 사라진다', () => {
    const camp = new DwarfCampView(), eye = new THREE.Vector3(), look = new THREE.Vector3();
    camp.play();
    for (let t = 0; t <= CAMP_SECONDS; t += 1/30) {
      campCamera(t, eye, look);
      expect(eye.distanceTo(look)).toBeGreaterThan(20);
      expect(eye.y).toBeGreaterThan(look.y);
    }
    camp.seek(CAMP_BOOM + .2);
    const lit = camp.group.children.filter(o => o.visible);
    camp.rest(true);
    expect(camp.group.children.filter(o => o.visible).length).toBeLessThan(lit.length);
  });

  it('성문 두 짝은 문루에 붙어 있고, 선봉은 성문 밖에서 좌우로 벌어진다', () => {
    const castle = humanCastle();
    const left = castle.getObjectByName('royal-door--1')!, right = castle.getObjectByName('royal-door-1')!;
    expect(left.parent).toBe(right.parent);
    expect(left.position.x).toBe(-right.position.x);
    expect(marchPose(1, .7, false).elapsed).toBeGreaterThan(0);
    expect(marchPose(4, .7, false).elapsed).toBeLessThan(0);
    expect(marchPose(0, 2.5, false).x).toBeLessThan(marchPose(0, .7, false).x);
    expect(marchPose(2, 2.5, false).x).toBeGreaterThan(marchPose(2, .7, false).x);
  });

  it('폐허에서는 잔해 양옆에서 합류하고 두 경우 모두 끝까지 전진한다', () => {
    expect(marchPose(0, .7, true).x).toBeLessThan(-20);
    expect(marchPose(5, .7, true).x).toBeGreaterThan(20);
    for (const ruins of [false, true]) {
      for (let i = 0; i < VANGUARD * (ruins ? 2 : 1); i++) {
        const end = marchPose(i, MARCH_SECONDS, ruins);
        expect(end.elapsed).toBeGreaterThan(0);
        expect(end.z).toBeGreaterThan(marchPose(i, MARCH_SECONDS - .5, ruins).z);
        expect(end.z).toBeGreaterThan(7.29);
      }
    }
  });
});
