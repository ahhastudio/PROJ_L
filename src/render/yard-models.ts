import { ILLUSTRATED } from './art-direction';
// 마당 모델: 둥근 울타리와 문, 마당 소품(빨랫줄, 장작더미, 해먹, 우물, 벤치, 통, 우체통), 문까지 오솔길.
// 모두 꼭짓점 색을 합친 메시 하나 + 외곽선. 원점은 바닥 가운데, 앞은 -z.
import * as THREE from 'three';
import { groundDetail } from './ground-detail';
import type { HouseSkin } from '../options';
import { regionalRail } from './fence-style';
import { box, cone, cyl, merge, part, prism, WOOD, WOOD_LIGHT } from './models';
import { bakedProp } from './prop-assets';
import { simToWorld, yawOf } from './scene';
import { addOutline, toonMaterial } from './toon';

function mesh(parts: THREE.BufferGeometry[], outline: number): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  if (outline > 0) addOutline(m, outline);
  return m;
}

const tmp = new THREE.Vector3();

/** sim 좌표 (wx, wy)의 화면 좌표 (x, z). */
function toXZ(wx: number, wy: number): [number, number] {
  simToWorld(wx, wy, tmp);
  return [tmp.x, tmp.z];
}

/** 구운 울타리 한 칸의 길이(m, x 방향) */
const RAIL_LEN = 2.31;
export const GATE_WIDTH = 3.6;
export const LOW_FENCE_SCALE = .4;

/** 울타리 전용 형상과 채색 재질을 놓는다. 외곽선 재질은 다른 모델도 공유한다. */
export function disposeRail(rail: THREE.Mesh): void {
  rail.removeFromParent();
  rail.geometry.dispose();
  (rail.material as THREE.Material).dispose();
  for (const o of rail.children) if (o.name === 'outline' && o instanceof THREE.Mesh) o.geometry.dispose();
}

/** 집 원점 기준 방위 b, 반지름 r 자리의 화면 좌표 (x, z). */
function polar(r: number, b: number): [number, number] {
  return toXZ(r * Math.sin(b), r * Math.cos(b));
}

/**
 * 반지름 radius의 둥근 울타리를 sectors칸으로 나눈 메시들(칸마다 따로 흐리게 할 수 있게). 정북 ±gapHalf(라디안)는 문 자리로 비운다.
 * 원점은 집. 칸 i의 가운데 방위(라디안)도 돌려준다.
 */
export function ringFence(radius: number, gapHalf: number, sectors = 1, skin: HouseSkin = 'original'): { mesh: THREE.Mesh; bearing: number; half: number }[] {
  const span = Math.PI * 2 - gapHalf * 2;
  const n = Math.max(8, Math.round((span * radius) / 2));
  const S = Math.max(1, Math.min(n, sectors));
  const rail = skin === 'original' ? bakedProp('fence') : regionalRail(skin);
  const width = skin === 'original' ? RAIL_LEN : 2;
  const height = skin === 'original' ? .95 : 1;
  const out: { mesh: THREE.Mesh; bearing: number; half: number }[] = [];
  for (let k = 0; k < S; k++) {
    const i0 = Math.round((n * k) / S), i1 = Math.round((n * (k + 1)) / S);
    const parts: THREE.BufferGeometry[] = [];
    let prev: [number, number] | null = null;
    for (let i = i0; i <= i1; i++) {
      const b = gapHalf + (span * i) / n;
      const [x, z] = polar(radius, b);
      // 칸 사이 기둥은 앞 칸에만(겹치지 않게), 마지막 칸은 끝 기둥까지
      if (!rail && (i < i1 || k === S - 1)) {
        parts.push(part(box(0.18, 1.2, 0.18), WOOD_LIGHT, { x, y: 0.6, z, ry: yawOf(b) }));
        parts.push(part(cone(0.14, 0.2, 4), WOOD_LIGHT, { x, y: 1.3, z, ry: Math.PI / 4 + yawOf(b) }));
      }
      if (prev) {
        const dx = x - prev[0], dz = z - prev[1];
        const len = Math.hypot(dx, dz);
        const ry = -Math.atan2(dz, dx);
        const mx = (x + prev[0]) / 2, mz = (z + prev[1]) / 2;
        if (rail) {
          parts.push(rail.clone().scale(len / width, height, 1).rotateY(ry).translate(mx, 0, mz));
          prev = [x, z];
          continue;
        }
        parts.push(part(box(len, 0.12, 0.08), 0xd8bf8e, { x: mx, y: 0.85, z: mz, ry }));
        parts.push(part(box(len, 0.12, 0.08), 0xd8bf8e, { x: mx, y: 0.45, z: mz, ry }));
      }
      prev = [x, z];
    }
    out.push({ mesh: mesh(parts, 0.035), bearing: gapHalf + (span * (i0 + i1)) / (2 * n), half: span * (i1 - i0) / (2 * n) });
  }
  return out;
}

/** 울타리 한 칸(가운데 방위 bearing, 반각 half)의 바깥쪽 가시 말뚝. */
export function fenceSpikes(radius: number, bearing: number, half: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const b = bearing - half + (half * 2 * (i + 0.5)) / n;
    const [x, z] = polar(radius + 0.95, b);
    const g = part(cone(0.16, 1.5, 5), 0xd9c8a0, {});
    // 바깥으로 기울인다: 화면의 북(-z)을 보는 말뚝을 눕혀 방위만큼 돌린다
    g.rotateX(-0.85).rotateY(-b).translate(x, 0.75, z);
    parts.push(g);
  }
  return mesh(parts, 0.03);
}

/** 울타리 문: 두 기둥과 아치, 작은 지붕. 원점은 문 가운데, 폭 width. */
export function yardGate(width: number): THREE.Mesh {
  // 들보는 숄더뷰 눈높이(2.7m)보다 높아, 마당에서 문 너머 지평선(마왕성)이 가리지 않는다
  const arch = bakedProp('arch');
  if (arch) return mesh([arch.clone().scale(width / 3.4, 1, 1)], 0.04);
  const h = width / 2, top = 3.5;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(part(box(0.32, top, 0.32), WOOD, { x: s * h, y: top / 2 }));
    parts.push(part(box(0.42, 0.18, 0.42), 0x6e4630, { x: s * h, y: top + 0.05 }));
  }
  parts.push(part(box(width + 0.9, 0.22, 0.3), WOOD, { y: top - 0.15 }));
  parts.push(part(prism(width + 1.3, 0.55, 0.8), 0xc9523a, { y: top }));
  parts.push(part(box(1.2, 0.4, 0.06), WOOD_LIGHT, { y: top - 0.5, z: -0.17 }));      // 문패
  return mesh(parts, 0.04);
}

/** 빨랫줄: 두 T자 기둥 사이 줄과 빨래. 길이 len, 줄은 x 방향. */
export function clothesline(len: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(part(cyl(0.07, 0.08, 2.1, 5), WOOD, { x: s * len / 2, y: 1.05 }));
    parts.push(part(box(0.08, 0.08, 0.7), WOOD, { x: s * len / 2, y: 2.0 }));
  }
  parts.push(part(box(len, 0.025, 0.025), 0xf2efe6, { y: 1.95 }));
  const clothes: [number, number, number, number][] = [   // x, 폭, 길이, 색
    [-len * 0.32, 0.7, 0.9, 0xff8a8a], [-len * 0.1, 0.55, 0.65, 0x8ac8ff],
    [len * 0.1, 0.8, 0.5, 0xfff1c2], [len * 0.3, 0.6, 1.0, 0x9fdc7a],
  ];
  for (const [x, w, l, c] of clothes) parts.push(part(box(w, l, 0.04), c, { x, y: 1.95 - l / 2, rz: x * 0.02 }));
  return mesh(parts, 0.03);
}

/** 장작더미와 도끼가 꽂힌 그루터기. */
export function woodpile(): THREE.Mesh {
  const geo = bakedProp('woodpile');
  if (geo) return mesh([geo.clone()], 0.03);
  const parts: THREE.BufferGeometry[] = [];
  const rows = [5, 4, 3];
  rows.forEach((n, r) => {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.36;
      parts.push(part(cyl(0.17, 0.17, 1.4, 7), i % 2 ? 0x9a6a44 : 0x8a5a36, { x, y: 0.17 + r * 0.3, rx: Math.PI / 2 }));
      parts.push(part(cyl(0.13, 0.13, 1.42, 7), 0xe2c08a, { x, y: 0.17 + r * 0.3, rx: Math.PI / 2 }));
    }
  });
  parts.push(part(cyl(0.38, 0.42, 0.55, 8), 0x7a5236, { x: 1.6, y: 0.27, z: 0.4 }));
  parts.push(part(cyl(0.34, 0.34, 0.02, 8), 0xe2c08a, { x: 1.6, y: 0.56, z: 0.4 }));
  parts.push(part(cyl(0.035, 0.035, 0.8, 5), 0xa07a4a, { x: 1.75, y: 0.85, z: 0.4, rz: -0.6 }));
  parts.push(part(box(0.06, 0.22, 0.28), 0xc8ccd4, { x: 1.6, y: 0.64, z: 0.4 }));
  return mesh(parts, 0.03);
}

/** 두 기둥 사이에 처진 해먹과 베개(게으른 용사의 자리). */
export function hammock(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const half = 1.7;
  for (const s of [-1, 1]) {
    parts.push(part(cyl(0.1, 0.12, 2.0, 6), WOOD, { x: s * half, y: 1.0 }));
    parts.push(part(box(0.02, 0.02, 0.5), 0xf2efe6, { x: s * (half - 0.25), y: 1.45, rz: s * 0.6 }));
  }
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n * 2 - 1;
    const x = t * (half - 0.45);
    const y = 1.3 - 0.45 * (1 - t * t);
    parts.push(part(box((half - 0.45) * 2 / n + 0.02, 0.05, 0.9), i % 2 ? 0x5fa8d8 : 0xf2efe6, { x, y, rz: -t * 0.5 }));
  }
  parts.push(part(box(0.5, 0.18, 0.6), 0xfff4dc, { x: -0.9, y: 1.02, rz: 0.3 }));
  return mesh(parts, 0.03);
}

/** 돌 우물과 작은 지붕, 두레박. */
export function well(): THREE.Mesh {
  const geo = bakedProp('well');
  if (geo) return mesh([geo.clone()], 0.03);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(part(cyl(0.95, 1.0, 0.9, 10), 0x9a97a0, { y: 0.45 }));
  parts.push(part(cyl(0.75, 0.75, 0.02, 10), 0x2f4a6a, { y: 0.8 }));
  for (const s of [-1, 1]) parts.push(part(box(0.14, 2.0, 0.14), WOOD, { x: s * 0.9, y: 1.4 }));
  parts.push(part(prism(2.3, 0.7, 1.6), 0xc9523a, { y: 2.35, ry: Math.PI / 2 }));
  parts.push(part(cyl(0.05, 0.05, 1.8, 5), WOOD, { y: 1.9, rz: Math.PI / 2 }));
  parts.push(part(cyl(0.18, 0.15, 0.3, 7), 0x8a5a36, { y: 1.35 }));
  return mesh(parts, 0.03);
}

/** 나무 벤치. */
export function bench(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(part(box(1.8, 0.08, 0.5), WOOD_LIGHT, { y: 0.48 }));
  parts.push(part(box(1.8, 0.4, 0.06), WOOD_LIGHT, { y: 0.8, z: 0.24 }));
  for (const s of [-1, 1]) parts.push(part(box(0.1, 0.48, 0.45), WOOD, { x: s * 0.75, y: 0.24 }));
  return mesh(parts, 0.025);
}

/** 통 두 개와 나무 상자. */
export function barrels(): THREE.Mesh {
  const geo = bakedProp('barrels');
  if (geo) return mesh([geo.clone()], 0.03);
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[0, 0], [0.75, 0.25]]) {
    parts.push(part(cyl(0.32, 0.32, 0.9, 9), 0x9a6a44, { x, y: 0.45, z }));
    for (const y of [0.18, 0.72]) parts.push(part(cyl(0.34, 0.34, 0.06, 9), 0x4a4048, { x, y, z }));
  }
  parts.push(part(box(0.7, 0.6, 0.7), 0xc89a62, { x: -0.6, y: 0.3, z: 0.5, ry: 0.4 }));
  return mesh(parts, 0.03);
}

/** 우체통(빨간 깃발). */
export function mailbox(): THREE.Mesh {
  return mesh([
    part(box(0.1, 1.1, 0.1), WOOD, { y: 0.55 }),
    part(box(0.35, 0.3, 0.55), 0x4f8ad8, { y: 1.2 }),
    part(box(0.03, 0.25, 0.12), 0xd8302a, { x: 0.2, y: 1.3, z: 0.1 }),
  ], 0.025);
}

/** 마당 오솔길이 땅보다 떠 있는 높이(m). */
export const PATH_LIFT = 0.03;

/**
 * 문에서 울타리 문까지 흙 오솔길. points는 sim 좌표 (wx, wy) 꺾은선(집 원점), half는 반폭.
 * 땅보다 3cm 위(로그 깊이에서는 polygonOffset 대신 높이로 가른다).
 */
export function path(simPoints: [number, number][], half: number, color: number): THREE.Mesh {
  const points = simPoints.map(([wx, wy]): [number, number] => toXZ(wx, wy));
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color(color);
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const [ax, az] = points[Math.max(0, i - 1)];
    const [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    let dx = bx - ax, dz = bz - az;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    for (const s of [-1, 1]) {
      pos.push(x - dz * half * s, PATH_LIFT, z + dx * half * s);
      const k = 0.92 + ((i * 7 + (s > 0 ? 3 : 0)) % 5) * 0.03;
      col.push(c.r * k, c.g * k, c.b * k);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 2, b = a + 1, e = a + 2, f = a + 3;
    index.push(a, b, e, b, f, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  if (ILLUSTRATED) geo.setAttribute('roadSide', new THREE.BufferAttribute(Float32Array.from({ length: pos.length / 3 }, (_, i) => i % 2 ? 1 : -1), 1));
  const mesh = new THREE.Mesh(geo, groundDetail(toonMaterial(0xffffff, { vertexColors: true }), 'road'));
  mesh.receiveShadow = true;
  return mesh;
}
