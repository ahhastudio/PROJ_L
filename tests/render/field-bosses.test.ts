import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { landmarkMonster } from '../../src/sim/field';
import { createActor } from '../../src/render/assets';
import { fieldBossKind } from '../../src/render/field-bosses';
import { MonsterView } from '../../src/render/monster-view';
import type { Stage } from '../../src/render/scene';

const bosses = GAME_DATA.landmarks.filter(l => l.kind === 'miniboss');

describe('중간보스의 외형과 전투 상태', () => {
  it('전투 규칙은 공통이고 다섯 중간보스의 외형은 서로 다르다', () => {
    const monsters = bosses.map(l => landmarkMonster(l, GAME_DATA));
    expect(monsters.every(m => m.type === 'miniboss')).toBe(true);
    expect(new Set(monsters.map(m => fieldBossKind(m.key))).size).toBe(5);
    expect(fieldBossKind('landmark:unknown')).toBe('miniboss');
  });

  it.each(bosses.filter(l => l.id !== 'boar_chief'))('$id의 피격, 쓰러짐, 재사용', ({ id }) => {
    const a = createActor(id);
    a.play('idle');
    a.update(0.1);
    const size = new THREE.Box3().setFromObject(a.object).getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(3.8);
    expect(size.y).toBeLessThan(5.9);
    a.play('hit');
    a.update(0.15);
    a.play('death');
    a.update(1);
    expect(a.object.visible).toBe(false);
    a.play('idle');
    a.update(0.1);
    expect(a.object.visible).toBe(true);
  });

  it('다른 보스가 등장한 뒤에도 같은 보스의 모델을 다시 쓴다', () => {
    const origin = new THREE.Group();
    const view = new MonsterView({ origin, place() {} } as unknown as Stage, GAME_DATA);
    const show = (id: string) => {
      const m = landmarkMonster(bosses.find(l => l.id === id)!, GAME_DATA);
      view.setRun([m]);
      view.update(m.wx, m.wy, 0.2);
      const actor = origin.children.find(c => c instanceof THREE.Group && c.visible);
      expect(actor).toBeDefined();
      m.alive = false;
      view.onEvent({ type: 'kill', monsterId: m.id, gold: 1, by: 'sword' });
      view.update(m.wx, m.wy, 1.1);
      expect(actor!.visible).toBe(false);
      return actor;
    };
    const mole = show('sand_mole');
    expect(show('yeti_bro')).not.toBe(mole);
    expect(show('sand_mole')).toBe(mole);
  });
});
