import { meadow, roadHalfAt } from './meadow';
import { terrainWeights } from './landforms';
import { DETAILED, ILLUSTRATED } from './art-direction';
// 땅과 북쪽 흙길. 땅은 집을 중심으로 한 극좌표 원판(끝은 sea.ts의 모래톱과 바다로 이어진다)이며,
// 꼭짓점마다 그 자리 구간·구역 색을 섞어 굽는다. 마당 울타리 안은 공통 잔디.
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { blendPalette, hash2, LAWN, newPalette, smoothstep, Weights } from './palettes';
import { simToWorld, type Stage } from './scene';
import { groundDetail, soilShare } from './ground-detail';
import { LAND_EDGE } from './sea';
import { toonMaterial } from './toon';

const SEGMENTS = 360;
export const ROAD_LIFT = 0.04;            // 로그 깊이: polygonOffset 대신 높이로 땅과 가른다

/** 고리 반지름 목록: 가까울수록 촘촘하게. */
function ringRadii(): number[] {
  const out: number[] = [0];
  const steps: [number, number][] = [[30, 1.5], [200, 5], [2000, 20], [LAND_EDGE, 50]];
  let r = 0;
  for (const [until, step] of steps) {
    while (r + step <= until + 1e-6) { r += step; out.push(r); }
  }
  return out;
}

// 아래를 볼 때 네 모서리 광선이 땅과 만나는 거리로 그릴 고리 범위를 정한다.
// 수평선이 들어오면 원판 전체를 복원한다. 경계에 한 줄씩 여유를 둔다.
function clipRings(mesh: THREE.Mesh, radii: number[]): void {
  const ray = new THREE.Vector3(), eye = new THREE.Vector3();
  const stride = SEGMENTS * 6, end = radii.length - 1;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld).sub(ray.setFromMatrixPosition(mesh.matrixWorld));
    let reach = 0;
    if (camera instanceof THREE.PerspectiveCamera && eye.y > 0) {
      for (let i = 0; i < 4; i++) {
        ray.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 0)
          .applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
        if (ray.y >= 0) { reach = Infinity; break; }
        reach = Math.max(reach, -eye.y * Math.hypot(ray.x, ray.z) / ray.y);
      }
    } else reach = Infinity;
    let first = 0, last = end;
    if (Number.isFinite(reach)) {
      const center = Math.hypot(eye.x, eye.z);
      while (first + 2 < end && radii[first + 2] < center - reach) first++;
      while (last > first + 2 && radii[last - 2] > center + reach) last--;
    }
    mesh.geometry.setDrawRange(first * stride, (last - first) * stride);
  };
}

export function buildGround(stage: Stage, data: GameData): void {
  const radii = ringRadii();
  const soil = new Float32Array(radii.length * (SEGMENTS + 1));
  const land = DETAILED ? new Float32Array(soil.length * 4) : null;
  const w = new Weights(data);
  const pal = newPalette();
  const lawn = new THREE.Color(LAWN);
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const yardEdge = data.balance.yardRadius;
  const cols = SEGMENTS + 1;
  const positions = new Float32Array(radii.length * cols * 3);
  const colors = new Float32Array(radii.length * cols * 3);
  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    for (let si = 0; si < cols; si++) {
      const b = ((si % SEGMENTS) / SEGMENTS) * Math.PI * 2;
      const i = (ri * cols + si) * 3;
      simToWorld(r * Math.sin(b), r * Math.cos(b), v);
      positions[i] = v.x; positions[i + 1] = v.y; positions[i + 2] = v.z;
      blendPalette(w.atPolar(r, b), pal);
      soil[ri * cols + si] = soilShare(w);
      if (land) terrainWeights(land, (ri * cols + si) * 4, w, r, yardEdge);
      c.setHex(pal.ground);
      // 울타리 안은 잔디, 바깥 몇 m에 걸쳐 들판 색으로 녹아든다
      c.lerp(lawn, 1 - smoothstep(yardEdge + 1, yardEdge + 18, r));
      const n = 0.9 + hash2(ri, si % SEGMENTS, 7, 0) * 0.15;
      colors[i] = c.r * n; colors[i + 1] = c.g * n; colors[i + 2] = c.b * n;
    }
  }
  const index: number[] = [];
  for (let ri = 0; ri < radii.length - 1; ri++) {
    for (let si = 0; si < SEGMENTS; si++) {
      const a = ri * cols + si, b2 = a + 1, e = a + cols, f = e + 1;
      index.push(a, b2, e, b2, f, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.setAttribute('soil', new THREE.BufferAttribute(soil, 1));
  if (land) geo.setAttribute('terrain', new THREE.BufferAttribute(land, 4));
  const mesh = new THREE.Mesh(geo, groundDetail(toonMaterial(0xffffff, { vertexColors: true }), land ? 'land' : 'field', stage.breeze));
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  stage.origin.add(mesh);
  clipRings(mesh, radii);
  if (ILLUSTRATED) stage.origin.add(meadow(yardEdge, stage.breeze, data.balance.roadHalf));
}

/** 울타리 문에서 마왕성까지 북쪽 흙길(문 앞은 좁고 곧 roadHalf로 넓어진다). 가장자리는 진한 흙, 가운데 바퀴 자국. */
export function buildRoad(stage: Stage, data: GameData, bare = { value: 0 }): THREE.Mesh {
  const half = data.balance.roadHalf;
  const start = data.balance.yardRadius;
  const end = data.zones.demonLordAt - 20;
  const u = [-1.1, -1, -0.87, -0.53, -0.43, -0.33, 0.33, 0.43, 0.53, 0.87, 1, 1.1];   // 반폭 비율
  const shade = [0.72, 0.8, 1.0, 1.0, 0.86, 1.0, 1.0, 0.86, 1.0, 1.0, 0.8, 0.72];
  const ys: number[] = [];
  for (let y = start; y < 60; y += 2) ys.push(y);
  for (let y = 60; y < end; y += 10) ys.push(y);
  ys.push(end);
  const w = new Weights(data);
  const pal = newPalette();
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const cols = u.length;
  const positions = new Float32Array(ys.length * cols * 3);
  const colors = new Float32Array(ys.length * cols * 3);
  ys.forEach((wy, r) => {
    const hw = roadHalfAt(wy, start, half);
    blendPalette(w.at(0, wy), pal);
    for (let k = 0; k < cols; k++) {
      const i = (r * cols + k) * 3;
      const wobble = (k === 0 || k === cols - 1) ? (hash2(r, k, 3, 0) - 0.5) * 0.8 * (hw / half) : 0;
      simToWorld(u[k] * hw + wobble, wy, v, ROAD_LIFT);
      positions[i] = v.x; positions[i + 1] = v.y; positions[i + 2] = v.z;
      const n = shade[k] * (0.94 + hash2(r, k, 3, 1) * 0.1);
      c.setHex(pal.road).multiplyScalar(n);
      colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b;
    }
  });
  const index: number[] = [];
  for (let r = 0; r < ys.length - 1; r++) {
    for (let k = 0; k < cols - 1; k++) {
      const a = r * cols + k, b = a + 1, e = a + cols, f = e + 1;
      index.push(a, b, e, b, f, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  if (ILLUSTRATED) geo.setAttribute('roadSide', new THREE.BufferAttribute(Float32Array.from({ length: positions.length / 3 }, (_, i) => u[i % cols]), 1));
  const mesh = new THREE.Mesh(geo, groundDetail(toonMaterial(0xffffff, { vertexColors: true }), 'road', stage.breeze, bare));
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  stage.origin.add(mesh);
  return mesh;
}
