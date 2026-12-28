import { demonFacade, demonTrim } from './demon-castle';
import { kitchenGarden, wildPlant } from './canopy';
import { windBent } from './grove';
import { DETAILED, ILLUSTRATED } from './art-direction';
// 배경 모델을 한곳에 모은다. 구운 공개 에셋(prop-assets.ts)이 있는 종류는 그것을, 나머지는 코드로 만든 저폴리 형상을 쓴다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bakedProp } from './prop-assets';
import { addOutline, toonMaterial } from './toon';

// ── 형상 조립 도우미 ──────────────────────────────────────────────

export interface Place { x?: number; y?: number; z?: number; sx?: number; sy?: number; sz?: number; rx?: number; ry?: number; rz?: number; }

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

/** 형상 하나를 옮기고 꼭짓점 색을 입혀 합치기 좋은 형태(비색인, uv 없음)로 만든다. */
export function part(geo: THREE.BufferGeometry, color: number, p: Place = {}): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  tmpEuler.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  tmpQuat.setFromEuler(tmpEuler);
  tmpMatrix.compose(
    new THREE.Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    tmpQuat,
    new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1),
  );
  g.applyMatrix4(tmpMatrix);
  g.computeVertexNormals();     // 비색인이라 면마다 평평한 법선(저폴리 느낌)
  tmpColor.setHex(color);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    colors[i * 3] = tmpColor.r; colors[i * 3 + 1] = tmpColor.g; colors[i * 3 + 2] = tmpColor.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (g !== geo) geo.dispose();
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('형상 합치기 실패');
  g.computeBoundingSphere();
  return g;
}

/** 점들을 잇는 굵기가 변하는 관. r(0..1) = 그 자리 반지름. */
export function limb(points: readonly (readonly [number, number, number])[], r: (t: number) => number, color: number, seg = 24, round = 10): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, round, false);
  const pos = g.getAttribute('position');
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    for (let j = 0; j <= round; j++) {
      const n = i * (round + 1) + j;
      v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(Math.max(0.01, r(i / seg))).add(c);
      pos.setXYZ(n, v.x, v.y, v.z);
    }
  }
  return part(g, color);
}

/** 밑변 width, 높이 height인 삼각 단면을 z로 depth만큼 민 지붕 형상(가운데 정렬, 바닥 y=0). */
export function prism(width: number, height: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0);
  s.lineTo(width / 2, 0);
  s.lineTo(0, height);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt: number, rb: number, h: number, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg);
export const ico = (r: number) => new THREE.IcosahedronGeometry(r, 0);

/** 둥글게 부푼 베개와 등받이. */
export function pillow(color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, rz = 0) {
  const g = new THREE.SphereGeometry(1, 24, 16), p = g.getAttribute('position');
  const soft = (v: number) => Math.sign(v) * Math.abs(v) ** .69;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, soft(p.getX(i)), soft(p.getY(i)), soft(p.getZ(i)));
  return part(g, color, { x, y, z, sx, sy, sz, rx, rz });
}

// ── 공통 색 ───────────────────────────────────────────────────────

export const WOOD = 0x8a5a36;
export const WOOD_LIGHT = 0xe9d3a6;
export const LEAF = 0x5fb84a;
const STONE = 0x8d8a93;

// ── 반복 소품(InstancedMesh 용, 꼭짓점 색) ─────────────────────────

export type PropKind =
  | 'grass' | 'flowers' | 'bush' | 'roundTree' | 'pine' | 'cottage'
  | 'rock' | 'tomb' | 'deadTree' | 'spire' | 'lava' | 'pebble'
  | 'autumnTree' | 'snowPine' | 'reeds' | 'mushroom' | 'pool' | 'iceShard' | 'snowdrift'
  | 'roundTree2' | 'pine2' | 'rock2' | 'cottage2';

export interface PropModel {
  display?: THREE.BufferGeometry;
  geometry: THREE.BufferGeometry;
  outline: number;          // 0이면 외곽선 없음
  glow: boolean;            // 빛을 받지 않고 스스로 빛남(용암)
}

/** 들판과 습격의 소품이 같은 잎·나무껍질·바위 표현을 쓴다. */
export function propMaterial(kind: PropKind, model: PropModel) {
  if (model.glow) return new THREE.MeshBasicMaterial({ vertexColors: true });
  const mat = toonMaterial(0xffffff, { vertexColors: true });
  if (ILLUSTRATED && /Tree|pine|bush|Pine/.test(kind)) mat.defines = { ...mat.defines, INK_FOLIAGE: 1 };
  if (DETAILED && model.display?.userData.silhouetteCount) mat.defines!.INK_CANOPY = 1;
  if (DETAILED && (kind === 'rock' || kind === 'rock2')) mat.defines = { ...mat.defines, INK_STONE: 1 };
  return mat;
}

function grass(): THREE.BufferGeometry {
  const c = 0x6cc24a;
  return merge([
    part(cone(0.12, 0.7, 4), c, { y: 0.35 }),
    part(cone(0.1, 0.55, 4), c, { x: 0.18, y: 0.27, z: 0.05, rz: -0.3 }),
    part(cone(0.1, 0.5, 4), c, { x: -0.15, y: 0.25, z: -0.06, rz: 0.35 }),
  ]);
}

function flowers(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const heads = [0xff6f91, 0xffd84a, 0xffffff, 0xb07cff, 0xff8a3d];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, r = 0.25 + (i % 2) * 0.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.35 + (i % 3) * 0.12;
    parts.push(part(cyl(0.025, 0.025, h, 4), 0x4f9a3a, { x, y: h / 2, z }));
    parts.push(part(ico(0.11), heads[i], { x, y: h + 0.05, z }));
  }
  return merge(parts).scale(1.5, 1.5, 1.5);
}

function bush(): THREE.BufferGeometry {
  return merge([
    part(ico(0.8), 0x4fa443, { y: 0.55, sy: 0.75 }),
    part(ico(0.55), 0x5fb84a, { x: 0.6, y: 0.4, z: 0.2, sy: 0.8 }),
    part(ico(0.5), 0x47983d, { x: -0.55, y: 0.35, z: -0.1, sy: 0.8 }),
  ]);
}

function roundTree(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.22, 0.32, 2.2), WOOD, { y: 1.1 }),
    part(ico(1.6), LEAF, { y: 3.0, sy: 0.9 }),
    part(ico(1.0), 0x6fcb55, { x: 0.8, y: 3.5, z: 0.5 }),
  ]);
}

function pine(): THREE.BufferGeometry {
  const dark = 0x2f7a4f;
  return merge([
    part(cyl(0.22, 0.3, 1.6), 0x6b4a34, { y: 0.8 }),
    part(cone(2.0, 3.0, 7), dark, { y: 2.6 }),
    part(cone(1.6, 2.6, 7), 0x378a58, { y: 3.9 }),
    part(cone(1.1, 2.2, 7), 0x3f9a62, { y: 5.1 }),
  ]);
}

function cottage(): THREE.BufferGeometry {
  return merge([
    part(box(4, 2.6, 3.4), 0xf1dfb8, { y: 1.3 }),
    part(prism(4.8, 2.0, 4.0), 0xd2603f, { y: 2.6, ry: Math.PI / 2 }),
    part(box(0.9, 1.6, 0.1), WOOD, { y: 0.8, z: 1.72 }),
    part(box(0.7, 0.7, 0.1), 0x9fd8ff, { x: 1.2, y: 1.5, z: 1.72 }),
    part(box(0.5, 1.2, 0.5), 0xa8574a, { x: 1.1, y: 3.6, z: -0.6 }),
  ]);
}

function rock(): THREE.BufferGeometry {
  return merge([
    part(new THREE.DodecahedronGeometry(1.0, 0), STONE, { y: 0.45, sy: 0.6, ry: 0.4 }),
    part(new THREE.DodecahedronGeometry(0.55, 0), 0x9a97a0, { x: 0.9, y: 0.25, z: 0.3, sy: 0.7 }),
  ]);
}

function tomb(): THREE.BufferGeometry {
  const c = 0xa7a3b4;
  return merge([
    part(box(0.9, 1.1, 0.25), c, { y: 0.55 }),
    part(cyl(0.45, 0.45, 0.25, 8), c, { y: 1.1, rx: Math.PI / 2 }),
    part(box(1.1, 0.12, 1.6), 0x6f6258, { y: 0.06, z: 0.75 }),
    part(box(0.12, 0.5, 0.05), 0x7a7686, { y: 0.75, z: 0.14 }),
    part(box(0.36, 0.12, 0.05), 0x7a7686, { y: 0.85, z: 0.14 }),
  ]);
}

function deadTree(): THREE.BufferGeometry {
  const c = 0x6e5d55;
  return merge([
    part(cyl(0.12, 0.3, 3.6, 5), c, { y: 1.8, rz: 0.08 }),
    part(cyl(0.05, 0.12, 1.6, 5), c, { x: 0.55, y: 2.6, rz: -0.9 }),
    part(cyl(0.05, 0.1, 1.3, 5), c, { x: -0.45, y: 2.2, rz: 0.8 }),
    part(cyl(0.03, 0.07, 1.0, 5), c, { x: 0.2, y: 3.6, rz: -0.4 }),
  ]);
}

function spire(): THREE.BufferGeometry {
  return merge([
    part(cyl(1.4, 1.8, 1.0, 5), 0x2a2228, { y: 0.5 }),
    part(cone(1.2, 9, 4), 0x1c171c, { y: 5.5, ry: 0.4 }),
    part(cone(0.35, 1.4, 4), 0xc0392b, { y: 10.5, ry: 0.4 }),
  ]);
}

function lava(): THREE.BufferGeometry {
  return merge([
    part(cyl(2.2, 2.2, 0.08, 7), 0xff6a1a, { y: 0.04 }),
    part(cyl(1.3, 1.3, 0.1, 7), 0xffc23d, { y: 0.06, x: 0.3 }),
  ]);
}

function pebble(): THREE.BufferGeometry {
  return merge([
    part(new THREE.DodecahedronGeometry(0.16, 0), 0xb8a898, { y: 0.03, sy: 0.4 }),
    part(new THREE.DodecahedronGeometry(0.1, 0), 0x9a8a7c, { x: 0.3, y: 0.02, z: 0.15, sy: 0.4 }),
    part(new THREE.DodecahedronGeometry(0.08, 0), 0xc8baa8, { x: -0.25, y: 0.02, z: -0.2, sy: 0.4 }),
  ]);
}

function autumnTree(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.2, 0.3, 2.3), 0x6e4630, { y: 1.15 }),
    part(ico(1.55), 0xe8742a, { y: 3.0, sy: 0.9 }),
    part(ico(1.05), 0xf2b23a, { x: 0.8, y: 3.5, z: 0.5 }),
    part(ico(0.9), 0xc8422a, { x: -0.7, y: 3.3, z: -0.4 }),
  ]);
}

function snowPine(): THREE.BufferGeometry {
  const dark = 0x2d5e4c, snow = 0xf4f8ff;
  return merge([
    part(cyl(0.22, 0.3, 1.6), 0x5e4434, { y: 0.8 }),
    part(cone(2.0, 3.0, 7), dark, { y: 2.6 }),
    part(cone(1.75, 1.0, 7), snow, { y: 3.65 }),
    part(cone(1.6, 2.6, 7), 0x336b56, { y: 3.9 }),
    part(cone(1.35, 0.9, 7), snow, { y: 4.85 }),
    part(cone(1.1, 2.2, 7), dark, { y: 5.1 }),
    part(cone(0.75, 1.0, 7), snow, { y: 5.85 }),
  ]);
}

function reeds(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.1, r = 0.15 + (i % 3) * 0.12, h = 1.0 + (i % 2) * 0.5;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    parts.push(part(cyl(0.025, 0.035, h, 4), 0x7a8a3a, { x, y: h / 2, z, rz: (i - 2.5) * 0.06 }));
    if (i % 2 === 0) parts.push(part(cyl(0.06, 0.06, 0.28, 5), 0x6a4426, { x, y: h + 0.05, z }));
  }
  return merge(parts);
}

function mushroom(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.09, 0.12, 0.4, 6), 0xf1e4cc, { y: 0.2 }),
    part(new THREE.SphereGeometry(0.32, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xc23b3b, { y: 0.36, sy: 0.7 }),
    part(cyl(0.06, 0.08, 0.25, 6), 0xf1e4cc, { x: 0.35, y: 0.12, z: 0.1 }),
    part(new THREE.SphereGeometry(0.18, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xd9a24a, { x: 0.35, y: 0.23, z: 0.1, sy: 0.7 }),
  ]);
}

function pool(): THREE.BufferGeometry {
  return merge([
    part(cyl(2.4, 2.4, 0.04, 9), 0x3f5a4a, { y: 0.03 }),
    part(cyl(1.7, 1.7, 0.05, 9), 0x2f4a48, { x: 0.3, y: 0.045, z: -0.2 }),
    part(cyl(0.35, 0.35, 0.06, 6), 0x6f9a4a, { x: -1.2, y: 0.06, z: 0.6 }),
  ]);
}

function iceShard(): THREE.BufferGeometry {
  const c = 0xbfe6ff;
  return merge([
    part(cone(0.45, 2.2, 4), c, { y: 1.1, rz: 0.12 }),
    part(cone(0.3, 1.4, 4), 0xdff4ff, { x: 0.5, y: 0.7, z: 0.2, rz: -0.35 }),
    part(cone(0.25, 1.0, 4), 0xa6d8f5, { x: -0.4, y: 0.5, z: -0.2, rz: 0.4 }),
  ]);
}

function snowdrift(): THREE.BufferGeometry {
  return merge([
    part(new THREE.IcosahedronGeometry(1, 1), 0xf4f8ff, { y: -0.15, sy: 0.4, sx: 1.4 }),
    part(new THREE.IcosahedronGeometry(0.6, 1), 0xe6eef8, { x: 0.9, y: -0.05, z: 0.3, sy: 0.4 }),
  ]);
}

export function propModels(): Record<PropKind, PropModel> {
  const out = codeModels();
  for (const [kind, m] of Object.entries(out)) {
    const g = bakedProp(kind);
    if (g) m.geometry = g;
    if (DETAILED) {
      m.display = wildPlant(kind as PropKind) ?? windBent(kind as PropKind, m.geometry);
      if (m.display?.userData.silhouetteCount) m.outline = kind === 'bush' ? .023 : .04;
    }
  }
  return out;
}

function codeModels(): Record<PropKind, PropModel> {
  return {
    grass: { geometry: grass(), outline: 0, glow: false },
    flowers: { geometry: flowers(), outline: 0, glow: false },
    bush: { geometry: bush(), outline: 0.05, glow: false },
    roundTree: { geometry: roundTree(), outline: 0.07, glow: false },
    pine: { geometry: pine(), outline: 0.07, glow: false },
    cottage: { geometry: cottage(), outline: 0.07, glow: false },
    rock: { geometry: rock(), outline: 0.06, glow: false },
    tomb: { geometry: tomb(), outline: 0.04, glow: false },
    deadTree: { geometry: deadTree(), outline: 0.05, glow: false },
    spire: { geometry: spire(), outline: 0.08, glow: false },
    lava: { geometry: lava(), outline: 0, glow: true },
    pebble: { geometry: pebble(), outline: 0, glow: false },
    autumnTree: { geometry: autumnTree(), outline: 0.07, glow: false },
    snowPine: { geometry: snowPine(), outline: 0.07, glow: false },
    reeds: { geometry: reeds(), outline: 0, glow: false },
    mushroom: { geometry: mushroom(), outline: 0.03, glow: false },
    pool: { geometry: pool(), outline: 0, glow: false },
    iceShard: { geometry: iceShard(), outline: 0.04, glow: false },
    snowdrift: { geometry: snowdrift(), outline: 0, glow: false },
    // 같은 종류의 다른 모양(구운 에셋이 없으면 같은 모양)
    roundTree2: { geometry: roundTree(), outline: 0.07, glow: false },
    pine2: { geometry: pine(), outline: 0.07, glow: false },
    rock2: { geometry: rock(), outline: 0.06, glow: false },
    cottage2: { geometry: cottage(), outline: 0.07, glow: false },
  };
}

// ── 한 번만 놓이는 모델(그룹, 재질별 메시) ─────────────────────────

/** 색 하나짜리 툰 메시 + 외곽선. */
export function solid(geo: THREE.BufferGeometry, color: number, p: Place = {}, outline = 0.06, emissive?: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, toonMaterial(color, emissive === undefined ? {} : { emissive }));
  mesh.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
  mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  mesh.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
  if (outline > 0) addOutline(mesh, outline);
  return mesh;
}

/** 빛과 상관없이 밝은 메시(창문 불빛, 용암). */
export function glowing(geo: THREE.BufferGeometry, color: number, p: Place = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
  mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  return mesh;
}

/** 용사의 집. 문이 +x(마당) 쪽을 본다. 원점은 바닥 가운데. */
export function house(): THREE.Group {
  const g = new THREE.Group();
  const geo = bakedProp('house');
  if (geo) {
    const m = new THREE.Mesh(geo, toonMaterial(0xffffff, { vertexColors: true }));
    if (DETAILED) m.material.defines!.INK_COTTAGE = 1;
    addOutline(m, 0.05, 'house');
    return g.add(m);
  }
  const W = 7, D = 9, H = 4.2;      // x폭, z깊이, 벽 높이
  g.add(solid(box(W, H, D), 0xf6e6c4, { y: H / 2 }));
  g.add(solid(box(W + 0.3, 0.5, D + 0.3), 0x9a8a7a, { y: 0.25 }, 0.05));
  g.add(solid(prism(W + 1.6, 3.2, D + 1.2), 0xc9523a, { y: H }, 0.08));
  g.add(solid(box(1.0, 2.6, 1.0), 0xa0564a, { x: -1.6, y: H + 2.6, z: -2.2 }));
  // 문과 계단
  g.add(solid(box(0.15, 2.3, 1.3), 0x8a4f2e, { x: W / 2 + 0.05, y: 1.65, z: -2.4 }, 0.03));
  g.add(solid(box(0.9, 0.25, 2.0), 0xb3a596, { x: W / 2 + 0.45, y: 0.12, z: -2.4 }, 0.03));
  g.add(solid(new THREE.SphereGeometry(0.08, 6, 4), 0xf2c94c, { x: W / 2 + 0.15, y: 1.6, z: -2.9 }, 0));
  // 창문(액자 + 유리)
  const windows: Place[] = [
    { x: W / 2 + 0.05, y: 2.3, z: 0.6 }, { x: W / 2 + 0.05, y: 2.3, z: 3.2 },
  ];
  for (const w of windows) {
    g.add(solid(box(0.12, 1.3, 1.3), 0xffffff, w, 0.03));
    g.add(solid(box(0.14, 1.0, 1.0), 0x8fd3ff, w, 0));
  }
  g.add(solid(box(1.4, 1.3, 0.12), 0xffffff, { x: 1.2, y: 2.3, z: -D / 2 - 0.05 }, 0.03));
  g.add(solid(box(1.1, 1.0, 0.14), 0x8fd3ff, { x: 1.2, y: 2.3, z: -D / 2 - 0.05 }, 0));
  g.add(solid(box(1.4, 1.3, 0.12), 0xffffff, { x: -1.6, y: 2.3, z: -D / 2 - 0.05 }, 0.03));
  g.add(solid(box(1.1, 1.0, 0.14), 0x8fd3ff, { x: -1.6, y: 2.3, z: -D / 2 - 0.05 }, 0));
  // 문 위 차양
  g.add(solid(prism(1.9, 0.6, 1.2), 0xc9523a, { x: W / 2 + 0.6, y: 3.0, z: -2.4 }, 0.04));
  return g;
}

/** 텃밭: 흙두둑 세 줄과 새싹, 호박, 양배추. 원점은 가운데. */
export function garden(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(part(box(6.4, 0.12, 7.4), 0x7a5236, { y: 0.06 }));
  for (let r = 0; r < 3; r++) {
    const x = -2 + r * 2;
    parts.push(part(box(1.2, 0.35, 6.4), 0x8f6140, { x, y: 0.2 }));
    if (DETAILED) {
      for (const side of [-1,1]) parts.push(part(box(.099,.24,6.54), 0xb67139, {x:x+side*.628,y:.21}));
      for (const side of [-1,1]) parts.push(part(box(1.31,.24,.12), 0xd28f50, {x,y:.21,z:side*3.22}));
      continue;
    }
    for (let i = 0; i < 6; i++) {
      const z = -2.7 + i * 1.08;
      if (r === 1 && i % 2 === 0) {
        parts.push(part(new THREE.SphereGeometry(0.42, 7, 5), 0xf08a24, { x, y: 0.62, z, sy: 0.75 }));
        parts.push(part(cyl(0.05, 0.06, 0.25, 4), 0x5a7a2a, { x, y: 1.0, z }));
      } else if (r === 2) {
        parts.push(part(ico(0.38), 0x8fd16a, { x, y: 0.6, z, sy: 0.8 }));
      } else {
        parts.push(part(cone(0.18, 0.5, 4), 0x5fc04a, { x: x - 0.2, y: 0.6, z }));
        parts.push(part(cone(0.18, 0.45, 4), 0x6fd05a, { x: x + 0.2, y: 0.58, z: z + 0.15 }));
      }
    }
  }
  const mesh = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(mesh, 0.03);
  if (DETAILED) {
    mesh.receiveShadow = true;
    const vegetables = new THREE.Mesh(kitchenGarden(),toonMaterial(0xffffff,{vertexColors:true}));
    vegetables.receiveShadow = vegetables.castShadow = true;
    mesh.add(vegetables);
  }
  return mesh;
}

/** 마왕성. 원점은 성벽 앞면 가운데 바닥. 성은 -z(먼 쪽)로 뻗는다. */
export function castle(): THREE.Group {
  const g = new THREE.Group();
  const keep = bakedProp('castleKeep'), tower = bakedProp('castleTower'), wall = bakedProp('castleWall'), gate = bakedProp('castleGate');
  if (keep && tower && wall && gate) {
    const add = (geo: THREE.BufferGeometry, x: number, z: number, s: number): void => {
      const m = new THREE.Mesh(geo, toonMaterial(0xffffff, { vertexColors: true }));
      m.position.set(x, 0, z);
      m.scale.setScalar(s);
      m.material.emissive.setHex(0x1f1428);
      if (DETAILED) Object.assign(m.material.defines!,{ INK_KEEP: 1, INK_INFERNAL: 1 });
      addOutline(m, 0.3 / s);
      if (geo === gate) demonFacade(m);
      else demonTrim(m, geo === keep, geo === wall);
      g.add(m);
    };
    add(gate, 0, -5, 1);
    for (const x of [-72.5, -36.3, 36.3, 72.5]) add(wall, x, -6, 1);
    for (const x of [-92, -54, 54, 92]) add(tower, x, -8, Math.abs(x) > 60 ? 1 : 0.85);
    for (const x of [-19, 19]) add(tower, x, -10, 0.75);
    add(keep, 0, -62, 1);
    return g;
  }
  const wallC = 0x3b2f3a, darkC = 0x241c24, roofC = 0x7a1424;
  const WALL_W = 150, WALL_H = 26, WALL_D = 10;
  g.add(solid(box(WALL_W, WALL_H, WALL_D), wallC, { y: WALL_H / 2, z: -WALL_D / 2 }, 0.35));
  // 성가퀴
  const merlons: THREE.BufferGeometry[] = [];
  for (let x = -WALL_W / 2 + 2; x <= WALL_W / 2 - 2; x += 5) {
    merlons.push(part(box(2.6, 2.6, WALL_D), wallC, { x, y: WALL_H + 1.3, z: -WALL_D / 2 }));
  }
  const merlonMesh = new THREE.Mesh(merge(merlons), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(merlonMesh, 0.25);
  g.add(merlonMesh);
  // 성문: 어두운 아치와 붉은 빛
  g.add(solid(box(20, 22, 4), darkC, { y: 11, z: 1.5 }, 0.3));
  g.add(glowing(box(12, 14, 0.5), 0xff3b1f, { y: 7, z: 3.6 }));
  g.add(solid(prism(22, 8, 4.2), darkC, { y: 22, z: 1.5 }, 0.3));
  // 탑
  const towers = [-75, -38, 38, 75];
  for (const x of towers) {
    const h = Math.abs(x) > 50 ? 44 : 38;
    g.add(solid(cyl(8, 9, h, 8), wallC, { x, y: h / 2, z: -4 }, 0.35));
    g.add(solid(cone(10, 18, 8), roofC, { x, y: h + 9, z: -4 }, 0.35));
    for (const y of [h * 0.45, h * 0.75]) g.add(glowing(box(1.6, 3, 0.4), 0xffa23a, { x, y, z: 5 }));
  }
  // 본성과 첨탑
  g.add(solid(box(50, 64, 34), darkC, { y: 32, z: -38 }, 0.35));
  g.add(solid(cone(30, 22, 4), roofC, { y: 75, z: -38, ry: Math.PI / 4 }, 0.35));
  g.add(solid(cyl(5, 6, 34, 6), darkC, { y: 96, z: -38 }, 0.3));
  g.add(solid(cone(7, 30, 6), roofC, { y: 128, z: -38 }, 0.3));
  for (const x of [-15, 0, 15]) {
    for (const y of [24, 40, 54]) g.add(glowing(box(3, 4.5, 0.5), 0xffa23a, { x, y, z: -20.8 }));
  }
  for (const x of [-22, 22]) {
    g.add(solid(cyl(4, 5, 70, 6), darkC, { x, y: 35, z: -24 }, 0.3));
    g.add(solid(cone(6, 22, 6), roofC, { x, y: 81, z: -24 }, 0.3));
  }
  return g;
}
