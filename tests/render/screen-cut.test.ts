import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shatter } from '../../src/render/screen-cut';

const four = () => Array.from({ length: 39 }, () => new THREE.Vector4());
const broken = (open: number, seed = 7) => { const s = { pos: four(), inv: four(), wedge: four(), rim: four() }; shatter(s, seed, open); return s; };
/** 화면의 점 p를 조각 i가 깨지기 전 자리로 되돌려, 그 조각 안쪽으로 얼마나 들어와 있는지(음수면 밖). 셰이더와 같은 식 */
function inside(s: ReturnType<typeof broken>, i: number, x: number, y: number): number {
  const p = s.pos[i], m = s.inv[i], w = s.wedge[i], r = s.rim[i], vx = x - p.x, vy = y - p.y, qx = m.x * vx + m.y * vy + p.z, qy = m.z * vx + m.w * vy + p.w;
  const al = qx * w.x + qy * w.y, ac = Math.abs(qy * w.x - qx * w.y);
  return Math.min(al * w.z - ac * w.w, al - r.x, r.y - al);
}
const covering = (s: ReturnType<typeof broken>, x: number, y: number) => s.pos.filter((_, i) => inside(s, i, x, y) > 0).length;

describe('화면 깨기', () => {
  it.each([1, 7, 23.4])('금만 갔을 때는 조각이 빈틈없이 맞물려 화면을 한 겹으로 덮는다 (씨앗 %f)', (seed) => {
    const s = broken(0, seed);
    let once = 0, all = 0;
    for (let x = -.88; x <= .88; x += .037) for (let y = -.49; y <= .49; y += .031) { all++; if (covering(s, x, y) === 1) once++; }
    expect(once / all).toBeGreaterThan(.93);   // 안쪽 이음매는 부채꼴마다 어긋나 조금 겹친다
  });

  it('깨지면 가운데부터 뚫리고, 끝에는 화면을 거의 비운다', () => {
    const open = (k: number) => { const s = broken(k); let free = 0, all = 0; for (let x = -.88; x <= .88; x += .05) for (let y = -.49; y <= .49; y += .05) { all++; if (!covering(s, x, y)) free++; } return free / all; };
    expect(covering(broken(.3), 0, 0)).toBe(0);
    expect(open(.3)).toBeGreaterThan(.15);
    expect(open(.7)).toBeGreaterThan(open(.3));
    expect(open(1.5)).toBeGreaterThan(.9);
  });
});
