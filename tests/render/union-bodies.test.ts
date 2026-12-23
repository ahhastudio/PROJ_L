import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { makeUnionBody } from '../../src/render/union-bodies';
import { MAKERS, SQUAD_BEAM_WIDTH, SQUAD_REACH, animateRush, setUnionArms } from '../../src/render/skill-visuals';
import { CLASS_ORDER } from '../../src/sim/types';
import { GAME_DATA } from '../../src/sim/data';

vi.mock(import('../../src/render/toon'), async (original) => ({
  ...await original(),
  glowTexture: () => new THREE.CanvasTexture({} as HTMLCanvasElement),
}));
vi.mock('../../src/render/prop-assets', () => ({ bakedProp: () => new THREE.BufferGeometry() }));

/** 그려지는 모든 점 가운데 가장 낮은 높이(m). */
function lowest(root: THREE.Object3D): number {
  const p = new THREE.Vector3();
  let low = Infinity;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = o.geometry.getAttribute('position'), step = Math.max(1, Math.floor(at.count / 260));
    for (let i = 0; i < at.count; i += step) low = Math.min(low, p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).y);
  });
  return low;
}

describe('합동기는 땅에 묻히지 않는다', () => {
  const ids = GAME_DATA.unions.filter((u) => u.members.length < 4).map((u) => u.id);

  it.each(ids)('%s: 맺히는 동안에도, 커져도, 좌우로 기울어도 맨 아래가 땅 위에 있고 높이는 출렁이지 않는다', (id) => {
    const body = makeUnionBody(id)!, shot = new THREE.Group();
    shot.add(body.group);
    let nearest = Infinity;
    for (const [scale, lean] of [[1, 0], [1.91, 0], [1.91, .65], [1.91, -.4], [4.8, 0]]) {
      const heights = new Set<number>();
      shot.scale.setScalar(scale);
      shot.rotation.z = lean;
      for (const twist of [.3, .8, 1]) for (let t = 0; t < 9; t += twist < 1 ? 1.7 : .57) {
        body.update(t, t * 60, twist);
        shot.position.y = body.minHeight(scale, lean);
        if (twist === 1) heights.add(+shot.position.y.toFixed(6));
        const low = lowest(shot);
        expect(low, `scale ${scale} lean ${lean} twist ${twist} t ${t}`).toBeGreaterThan(.05);
        if (twist === 1 && lean === 0) nearest = Math.min(nearest, low / scale);
      }
      expect(heights.size).toBe(1);
    }
    // 너무 띄워 둥둥 떠 보이지도 않는다
    expect(nearest).toBeLessThan(.45);
  }, 30000);

  it('네 명의 광선: 감아 도는 팔과 송곳 머리의 아래까지 땅 위에 있다', () => {
    const v = MAKERS.union();
    setUnionArms(v, CLASS_ORDER);
    for (const twist of [.2, .5, .8, 1]) for (let t = 0; t < 3; t += .13) {
      const width = THREE.MathUtils.lerp(1, SQUAD_BEAM_WIDTH, twist);
      animateRush(v, t, twist, width, true);
      v.anim[0].rotation.z = t * 6;
      expect(lowest(v.anim[0]), `arms ${twist}`).toBeGreaterThan(-SQUAD_REACH * width);
      expect(lowest(v.anim[2].children[0]), `drill ${twist}`).toBeGreaterThan(-SQUAD_REACH * width);
    }
  });
});
