import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PropBreaks } from '../../src/render/prop-breaks';
import { BREAKABLE, PropField, segmentDistance, type BrokenProp } from '../../src/render/props';
import type { Stage } from '../../src/render/scene';
import { GAME_DATA } from '../../src/sim/data';

function field() {
  const origin = new THREE.Group();
  const stage = { origin } as unknown as Stage;
  return { origin, props: new PropField(stage, GAME_DATA) };
}

/** origin 아래 소품 InstancedMesh 중 크기가 0이 아닌 인스턴스 수(외곽선 자식은 빼고). */
function visibleInstances(origin: THREE.Group): number {
  const m = new THREE.Matrix4();
  let n = 0;
  for (const o of origin.children) {
    if (!(o instanceof THREE.InstancedMesh)) continue;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      if (Math.abs(m.determinant()) > 1e-9) n++;
    }
  }
  return n;
}

const key = (p: BrokenProp) => `${p.wx.toFixed(3)},${p.wy.toFixed(3)}`;

function collect(props: PropField, ax: number, ay: number, bx: number, by: number, hw: number): BrokenProp[] {
  const out: BrokenProp[] = [];
  props.breakAlong(ax, ay, bx, by, hw, (p) => out.push({ ...p }));
  return out;
}

// 동쪽 숲(1,500~4,000m 구간): 큰 소품이 빽빽하다
const A: [number, number] = [2300, 40];
const B: [number, number] = [2700, 10];

describe('segmentDistance', () => {
  it('점에서 선분까지 거리(끝점 바깥은 끝점까지)', () => {
    expect(segmentDistance(5, 3, 0, 0, 10, 0)).toBeCloseTo(3);
    expect(segmentDistance(-4, 3, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(segmentDistance(13, 4, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(segmentDistance(2, 2, 1, 1, 1, 1)).toBeCloseTo(Math.SQRT2);
  });
});

describe('PropField: 기술이 지나간 소품 부수기', () => {
  it('지나간 폭 안의 부서지는 소품만 부수고, 이미 부순 것은 다시 부수지 않는다', () => {
    const { props } = field();
    const hit = collect(props, ...A, ...B, 3);
    expect(hit.length).toBeGreaterThan(3);
    for (const p of hit) {
      expect(BREAKABLE.has(p.kind)).toBe(true);
      expect(segmentDistance(p.wx, p.wy, ...A, ...B)).toBeLessThanOrEqual(3 + p.reach + 1e-9);
    }
    expect(props.brokenCount).toBe(hit.length);
    expect(collect(props, ...A, ...B, 3)).toHaveLength(0);
  });

  it('넓은 폭으로 훑어도 이미 부순 것 밖의 소품은 모두 폭 밖에 있었다(빠뜨림 없음)', () => {
    const { props } = field();
    const hit = new Set(collect(props, ...A, ...B, 3).map(key));
    for (const p of collect(props, ...A, ...B, 25)) {
      expect(hit.has(key(p))).toBe(false);
      expect(segmentDistance(p.wx, p.wy, ...A, ...B)).toBeGreaterThan(3 + p.reach - 1e-9);
    }
  });

  it('조각조각 지나가도(프레임마다) 한 번에 지나간 것과 같은 소품이 부서진다', () => {
    const whole = new Set(collect(field().props, ...A, ...B, 3).map(key));
    const { props } = field();
    const parts = new Set<string>();
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      for (const p of collect(props, A[0] + (B[0] - A[0]) * t0, A[1] + (B[1] - A[1]) * t0, A[0] + (B[0] - A[0]) * t1, A[1] + (B[1] - A[1]) * t1, 3)) {
        parts.add(key(p));
      }
    }
    expect(parts).toEqual(whole);
  });

  it('마당·길 둘레에는 부술 소품이 없다(집·울타리는 PropField 밖)', () => {
    const { props } = field();
    expect(collect(props, 0, 0, 0, 200, 4)).toHaveLength(0);
  });

  it('부순 소품은 화면에서 사라지고(놓인 인스턴스는 크기 0), 다시 채워도 돌아오지 않으며, restore 뒤에는 돌아온다', () => {
    const a = field();
    a.props.update(2500, 25);
    const before = visibleInstances(a.origin);
    const hit = collect(a.props, ...A, ...B, 3);
    expect(visibleInstances(a.origin)).toBe(before - hit.length);

    const b = field();
    expect(collect(b.props, ...A, ...B, 3)).toHaveLength(hit.length);
    b.props.update(2500, 25);      // 부순 뒤 처음 채워도 부순 칸은 비운다
    expect(visibleInstances(b.origin)).toBe(before - hit.length);
    b.props.restore();
    b.props.update(2500, 25);
    expect(b.props.brokenCount).toBe(0);
    expect(visibleInstances(b.origin)).toBe(before);
    expect(collect(b.props, ...A, ...B, 3)).toHaveLength(hit.length);
  });
});

describe('PropField: 높이를 지나가는 기술', () => {
  it('기술이 소품 꼭대기보다 높이 지나가면 부서지지 않는다(덤불 위로 지나간 기술), 큰 나무·집은 부서진다', () => {
    const low = collect(field().props, ...A, ...B, 3);
    const { props } = field();
    const H = 4;
    const high: BrokenProp[] = [];
    props.breakAlong(...A, ...B, 3, (p) => high.push({ ...p }), H, H);
    expect(high.length).toBeGreaterThan(0);
    expect(high.length).toBeLessThan(low.length);
    for (const p of high) expect(p.height).toBeGreaterThanOrEqual(H - 0.5 - 1e-9);
    for (const p of low.filter((q) => q.height >= H)) expect(high.some((q) => key(q) === key(p))).toBe(true);
    expect(field().props.breakAlong(...A, ...B, 3, undefined, 200, 200)).toBe(0);
  });
});

describe('들판의 나무와 집', () => {
  function fieldProp(house = false) {
    const origin = new THREE.Group(), camera = new THREE.PerspectiveCamera(55);
    const props = new PropField({ origin, camera } as Stage, GAME_DATA);
    const focus: [number, number] = house ? [-469, 668] : A;
    props.update(...focus);
    const matrix = new THREE.Matrix4();
    for (const far of origin.children) {
      if (!(far instanceof THREE.InstancedMesh) || !far.name.endsWith('-far')) continue;
      if (far.name.includes('cottage') !== house) continue;
      for (let i = 0; i < far.count; i++) {
        far.getMatrixAt(i, matrix);
        const x = matrix.elements[12], y = -matrix.elements[14], distance = Math.hypot(x - focus[0], y - focus[1]);
        if (distance < 160 || distance > 210) continue;
        const near = origin.getObjectByName(far.name.slice(0, -4)) as THREE.InstancedMesh;
        const at = (mesh: THREE.InstancedMesh) => {
          const found: number[] = [], m = new THREE.Matrix4();
          for (let j = 0; j < mesh.count; j++) {
            mesh.getMatrixAt(j, m);
            if (m.elements[12] === x && m.elements[14] === -y) found.push(j);
          }
          return found;
        };
        const tint = new THREE.Color();
        far.getColorAt(i, tint);
        return { props, camera, x, y, far, near, at, tint, matrix, focus };
      }
    }
    throw Error('해당 원거리 소품이 없음');
  }

  it.each([false, true])('고속 추적 중에는 가까이서도 평면이 사라지고 파괴가 한 번만 일어난다 (집 %s)', house => {
    const { props, camera, x, y, far, near, at, matrix, tint, focus } = fieldProp(house);
    expect(far.geometry.index!.count).toBe(6);
    expect(far.castShadow).toBe(false);
    expect(near.castShadow).toBe(true);
    expect(at(near)).toHaveLength(0);
    camera.position.set(x - focus[0], 3, focus[1] - y + 15);
    props.update(...focus);
    expect(at(far)).toHaveLength(0);
    const indices = at(near);
    expect(indices).toHaveLength(1);
    const pos = new THREE.Matrix4(), color = new THREE.Color();
    near.getMatrixAt(indices[0], pos);
    near.getColorAt(indices[0], color);
    expect(pos.equals(matrix)).toBe(true);
    expect(color.equals(tint)).toBe(true);
    props.update(...focus, true);
    expect([at(near).length, at(far).length]).toEqual([0, 1]);
    props.update(...focus);
    expect([at(near).length, at(far).length]).toEqual([1, 0]);
    props.update(...focus, true);
    expect(collect(props, x, y, x, y, 0).map(p => p.kind)).toContain(near.name.slice(5));
    expect(at(far)).toHaveLength(0);
    expect(collect(props, x, y, x, y, 0)).toHaveLength(0);
    props.update(...focus);
    expect(at(near)).toHaveLength(0);
    expect(at(far)).toHaveLength(0);
    props.restore();
    props.update(...focus, true);
    expect([at(near).length, at(far).length]).toEqual([0, 1]);
  });

  it('줌만 바꿔도 나무가 전환되고 멀리서 부순 평면도 즉시 사라진다', () => {
    const { props, camera, x, y, far, near, at } = fieldProp();
    camera.fov = 24;
    props.update(...A);
    expect([at(near).length, at(far).length]).toEqual([1, 0]);
    camera.fov = 55;
    props.update(...A);
    expect([at(near).length, at(far).length]).toEqual([0, 1]);
    collect(props, x, y, x, y, 0);
    expect(at(far)).toHaveLength(0);
    props.update(x, y);
    expect(at(near)).toHaveLength(0);
  });
});

it('한 프레임에 나무와 집이 몰려도 파편을 나누고 원래 위치와 방향을 유지한다', () => {
  const breaks = new PropBreaks(90);
  const p: BrokenProp = { kind: 'pine', wx: 0, wy: 0, height: 5, reach: 2, scale: 1, r: 1, g: 1, b: 1 };
  for (let i = 0; i < 32; i++) { p.wx = i; breaks.add(p, i / 10); }
  p.kind = 'cottage2';
  breaks.add(p, 0);
  let house = 0, total = 0;
  const xs = new Set<number>();
  breaks.flush((hit, bearing, limit) => {
    total += limit;
    if (hit.kind === 'cottage2') house = limit;
    else {
      expect(bearing).toBe(hit.wx / 10);
      expect(limit).toBeGreaterThanOrEqual(2);
      xs.add(hit.wx);
    }
    return limit;
  });
  expect([total, house, xs.size]).toEqual([90, 8, 32]);
  breaks.flush(() => { throw Error('이전 프레임의 파편이 남음'); });
  breaks.add(p, 1);
  breaks.flush((_, bearing, limit) => {
    expect([bearing, limit]).toEqual([1, 90]);
    return 12;
  });
});

it('시야 밖 나무도 회전하면 같은 색으로 돌아오고, 화면 밖에서 부순 나무는 돌아오지 않는다', () => {
  const camera = new THREE.PerspectiveCamera(53, 1, .1, 1000), origin = new THREE.Group();
  const stage = { origin, camera, focusX: A[0], focusY: A[1] } as Stage;
  const props = new PropField(stage, GAME_DATA);
  props.update(...A);
  const count = visibleInstances(origin);
  const tree = origin.children.find(o => o instanceof THREE.InstancedMesh && o.count &&
    o.name.startsWith('prop-') && !o.name.endsWith('-far')) as THREE.InstancedMesh;
  const pos = new THREE.Matrix4(), color = new THREE.Color();
  tree.getMatrixAt(0, pos);
  tree.getColorAt(0, color);
  const x = pos.elements[12], y = -pos.elements[14];
  camera.position.set(x - A[0], 3, A[1] - y + 40);
  const face = (north: boolean, beastShot = false) => {
    camera.rotation.y = north ? 0 : Math.PI;
    props.cull(stage, beastShot);
    expect(visibleInstances(origin)).toBeLessThan(count);
    expect((tree.children[0] as THREE.InstancedMesh).count).toBe(tree.count);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < tree.count; i++) {
      tree.getMatrixAt(i, matrix);
      if (matrix.equals(pos)) {
        const c = new THREE.Color();
        tree.getColorAt(i, c);
        expect(c).toEqual(color);
        return true;
      }
    }
    return false;
  };
  expect(face(true)).toBe(true);
  expect(face(false)).toBe(false);
  expect(face(true)).toBe(true);
  // 신수와 카메라 사이에 같은 나무를 놓는다. 카메라가 멈춘 채로 스킵해도 즉시 복구한다.
  stage.focusX = x;
  stage.focusY = y + 4;
  camera.position.set(0, 3, 44);
  expect(face(true, true)).toBe(false);
  expect(face(true)).toBe(true);
  expect(face(false)).toBe(false);
  expect(props.breakAlong(x, y, x, y, .01)).toBeGreaterThan(0);
  expect(face(true)).toBe(false);
  props.restore();
  props.update(...A);
  expect(face(true)).toBe(true);
});
