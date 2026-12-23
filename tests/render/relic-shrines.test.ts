import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUBBLE_RANGE, RelicShrines, SHRINE_RANGE } from '../../src/render/relic-shrines';
import type { Stage } from '../../src/render/scene';
import { GAME_DATA } from '../../src/sim/data';

const chests = GAME_DATA.landmarks.filter(l => l.kind === 'chest');
const near = (hidden: boolean) => chests.filter(l => !!l.hidden === hidden).sort((a, b) => a.r - b.r)[0];
function setup() {
  const stage = { origin: new THREE.Group(), camera: new THREE.PerspectiveCamera(), focusX: 0, focusY: 0,
    place(o: THREE.Object3D, wx: number, wy: number, h = 0, b?: number) { o.position.set(wx, h, -wy); if (b !== undefined) o.rotation.y = -b; } };
  const view = new RelicShrines(stage as unknown as Stage, GAME_DATA);
  /** 그 상자에서 집 쪽으로 back m 물러난 곳을 본다 */
  const lookAt = (l: (typeof chests)[number], back = 0) => {
    const a = l.bearingDeg * Math.PI / 180;
    stage.focusX = (l.r - back) * Math.sin(a); stage.focusY = (l.r - back) * Math.cos(a);
    view.update(1 / 30, true);
  };
  return { stage, view, lookAt };
}

describe('유물이 잠든 자리', () => {
  it('가까이 가면 서고, 숨은 제단은 훨씬 가까이 가야 보인다', () => {
    const { view, lookAt } = setup(), hidden = near(true), open = near(false);
    lookAt(open, 100);
    expect(view.shown).toContain(open.id);
    lookAt(hidden, SHRINE_RANGE + 20);
    expect(view.shown).not.toContain(hidden.id);
    lookAt(hidden, SHRINE_RANGE - 20);
    expect(view.shown).toContain(hidden.id);
    expect(BUBBLE_RANGE).toBeGreaterThan(SHRINE_RANGE);
  });
  it('30개 모두 제 유물 모델로 세워지고 습격에서는 숨는다', () => {
    const { view, lookAt } = setup();
    for (const l of chests) { lookAt(l); expect(view.shown).toContain(l.id); }
    view.update(0, false);
    expect(view.shown).toEqual([]);
  });
  it('열리면 잠깐 연출한 뒤 사라지고, 저장되기 전에 표식을 다시 세워도 돌아오지 않는다', () => {
    for (const hidden of [false, true]) {
      const { view, lookAt } = setup(), l = near(hidden);
      lookAt(l);
      view.hit(l.id);
      view.update(1 / 30, true);
      view.open(l.id);
      view.update(.5, true);
      expect(view.shown).toContain(l.id);
      view.setDone([]);
      for (let i = 0; i < 90; i++) view.update(1 / 30, true);
      expect(view.shown).not.toContain(l.id);
    }
  });
  it('이미 연 것은 서지 않고, 새 게임이면 다시 잠든다', () => {
    const { view, lookAt } = setup(), l = near(false);
    view.setDone([l.id]);
    lookAt(l);
    expect(view.shown).not.toContain(l.id);
    view.reset();
    lookAt(l);
    expect(view.shown).toContain(l.id);
  });
});
