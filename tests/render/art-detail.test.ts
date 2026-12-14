import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { windBent } from '../../src/render/grove';
import { pennant } from '../../src/render/heraldry';

describe('모델 디테일', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('나무와 돌의 표시 형상은 판정용 형상을 바꾸지 않고 꼭짓점과 면의 수를 유지한다', () => {
    const src = new THREE.IcosahedronGeometry(1, 1).translate(0, 1, 0);
    src.computeBoundingBox();
    const pos = src.getAttribute('position').array.slice();
    const bounds = src.boundingBox!.clone();
    for (const kind of ['roundTree', 'roundTree2', 'pine', 'snowPine', 'autumnTree', 'bush', 'grass', 'rock', 'rock2'] as const) {
      const geo = windBent(kind, src)!;
      expect(geo.getAttribute('position').count).toBe(src.getAttribute('position').count);
      expect(geo.getAttribute('position').array).not.toEqual(pos);
      expect(geo.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      expect(geo.boundingSphere!.radius).toBeGreaterThan(0);
    }
    expect(src.getAttribute('position').array).toEqual(pos);
    expect(src.boundingBox).toEqual(bounds);
    expect(windBent('pool', src)).toBeUndefined();
  });

  it('깃발은 깃대에 붙고 양 끝이 갈라진다', () => {
    const p = pennant(10, 6).getAttribute('position');
    const xs = (y: number) => Array.from({length:p.count},(_,i)=>i)
      .filter(i=>Math.abs(p.getY(i)-y)<.001).map(i=>p.getX(i));
    expect(Math.min(...xs(0))).toBe(-5);
    expect(Math.min(...xs(3))).toBe(-5);
    expect(Math.max(...p.array.filter((_,i)=>i%3===0))).toBe(5);
  });

  it.each([['', true, true], ['?look=illustrated',true,false], ['?look=classic',false,false], ['?ink=0',false,false]])(
    '주소 %s의 렌더링 선택', async (search, ink, detail) => {
      vi.stubGlobal('location', {search});
      const art = await import('../../src/render/art-direction');
      expect(art.ILLUSTRATED).toBe(ink);
      expect(art.DETAILED).toBe(detail);
    },
  );
});
