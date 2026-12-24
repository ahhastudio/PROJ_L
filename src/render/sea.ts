// 세상의 끝을 두른 바다: 땅 원판에 이어지는 모래톱, 물결치는 바다, 물가의 갯바위와 먼 섬.
// 모래톱과 바다는 같은 물가(sim/coast.ts)를 같은 방위에서 재므로 물가 선이 어긋나지 않는다.
import * as THREE from 'three';
import { BEACH, coastRadius } from '../sim/coast';
import type { GameData } from '../sim/types';
import { groundDetail, soilShare } from './ground-detail';
import { cone, cyl, merge, part } from './models';
import { blendPalette, hash2, newPalette, smoothstep, THEMES, Weights, type ThemeId } from './palettes';
import { simToWorld, type Stage } from './scene';
import { NOISE } from './toon-fx';
import { toonMaterial } from './toon';

/** 땅 원판이 끝나고 모래톱이 이어지는 거리(m) */
export const LAND_EDGE = 10000;
const SEA_LEVEL = -1.2, SEA_EDGE = 36000, COLUMNS = 1440;
/** 모래톱의 높이: [물가에서 바다 쪽으로(m), 높이(m)] */
const SLOPE: readonly (readonly [number, number])[] = [[-BEACH, 0], [-30, -.12], [-14, -.55], [0, SEA_LEVEL], [14, -2.4], [48, -6]];
/** 바다의 고리: 물가에서 이만큼 나간 곳까지, 그 밖은 집에서 잰 거리 */
const OFF = [-10, 0, 10, 24, 48, 90, 180, 340], FAR = [11200, 12600, 15000, 19000, 26000, SEA_EDGE];

interface Look { sand: number; deep: number; shallow: number; }
const LOOK: Record<ThemeId, Look> = {
  default: { sand: 0xa98068, deep: 0x2c3672, shallow: 0x4b8fae },
  autumn: { sand: 0xc08a5c, deep: 0x2f3f78, shallow: 0x58a0a8 },
  kingdom: { sand: 0xf3dfa6, deep: 0x1c7fc8, shallow: 0x62e2da },
  snow: { sand: 0xd9e2ec, deep: 0x2f568e, shallow: 0x9ed6ec },
};
const ROCK: Record<ThemeId, number> = { default: 0x4c4152, autumn: 0x6e4c42, kingdom: 0x8d9088, snow: 0xc3d0e0 };
const ISLE: Record<ThemeId, number> = { default: 0x5b4c6b, autumn: 0x7a4c3e, kingdom: 0x7ba36c, snow: 0xdfe9f6 };

const tone = new THREE.Color();
/** 방위의 구역 비율대로 섞은 색 */
function blend(w: Weights, pick: (t: ThemeId) => number, out: THREE.Color): THREE.Color {
  out.setRGB(0, 0, 0);
  THEMES.forEach((t, i) => { if (w.theme[i] > 0) out.add(tone.setHex(pick(t)).multiplyScalar(w.theme[i])); });
  return out;
}

/** 방위마다 rows개의 점을 둔 띠. */
function strip(rows: number, at: (row: number, col: number, bearing: number) => void): number[] {
  const index: number[] = [], cols = COLUMNS + 1;
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) at(i, i * cols + k, ((k % COLUMNS) / COLUMNS) * Math.PI * 2);
  for (let i = 0; i < rows - 1; i++) for (let k = 0; k < COLUMNS; k++) {
    const a = i * cols + k, e = a + cols;
    index.push(a, a + 1, e, a + 1, e + 1, e);
  }
  return index;
}

function beach(data: GameData): THREE.Mesh {
  const rows = SLOPE.length + 2, n = rows * (COLUMNS + 1), w = new Weights(data), pal = newPalette();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), soil = new Float32Array(n), v = new THREE.Vector3(), c = new THREE.Color(), sand = new THREE.Color();
  const index = strip(rows, (row, i, b) => {
    const coast = coastRadius(b), inner = LAND_EDGE - 10;
    // 앞의 두 줄은 땅 원판 밑에서 시작해 모래톱까지 들판 그대로 잇는다
    const [off, y] = row < 2 ? [inner + (coast - BEACH - inner) * row / 2 - coast, -.05 * (1 - row / 2)] : SLOPE[row - 2], r = coast + off;
    simToWorld(r * Math.sin(b), r * Math.cos(b), v, y);
    pos.set([v.x, v.y, v.z], i * 3);
    blendPalette(w.atPolar(r, b), pal);
    const k = smoothstep(-BEACH - 1, -28, off), wet = smoothstep(-12, 0, off);
    c.setHex(pal.ground).lerp(blend(w, t => LOOK[t].sand, sand), k).multiplyScalar((.9 + hash2(row, i % (COLUMNS + 1) % COLUMNS, 7, 1) * .15) * (1 - .34 * wet));
    col.set([c.r, c.g, c.b], i * 3);
    soil[i] = Math.max(k, soilShare(w));
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('soil', new THREE.BufferAttribute(soil, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, groundDetail(toonMaterial(0xffffff, { vertexColors: true }), 'field'));
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

const WATER = /* glsl */ `{
  float t = seaTime, d = vShore;
  float near = 1. - smoothstep(180.,720.,vSeaFar), mid = smoothstep(120.,700.,vSeaFar) * (1. - smoothstep(3000.,9000.,vSeaFar));
  vec3 pale = mix(vec3(1.),fogColor,.22);
  vec3 col = mix(diffuseColor.rgb,vShallow,exp(-max(d,0.)/42.));
  // 너울: 큰 얼룩으로 밝고 어두운 물을 가른다
  float swell = n3(vec3(vSea/310.,t*.05))*.6 + n3(vec3(vSea/95.+7.,t*.09))*.4;
  col *= mix(1.,swell > .56 ? 1.16 : swell > .44 ? 1. : .86,.35+.65*max(near,mid));
  // 가까운 물결: 그물처럼 이어지는 밝은 선
  vec2 q = vSea/15. + .55*vec2(sin(vSea.y/21.+t*.6),sin(vSea.x/17.-t*.5));
  float net = abs(n3(vec3(q,t*.32))*.54+n3(vec3(q*2.1+3.,t*.4))*.46-.5);
  col = mix(col,mix(col,pale,.5),(1.-smoothstep(.012,.034,net))*near);
  // 먼 물결: 지평선까지 이어지는 짧은 반짝임
  float glint = n3(vec3(vSea/62.,t*.45))*.55+n3(vec3(vSea/27.+11.,t*.7))*.45;
  col = mix(col,mix(col,pale,.42),smoothstep(.68,.7,glint)*mid);
  // 물가: 밀려왔다 물러나는 거품과, 뒤따라 드는 물마루
  float curl = n3(vec3(vSea/11.,t*.25)), reach = 3.+3.5*sin(t*.7+6.*n3(vec3(vSea/90.,2.)));
  float edge = d + 7.*(curl-.5);
  float line = abs(fract((edge+t*2.6)/17.)-.5)*17., keep = 1.-smoothstep(16.,62.,d);
  float full = smoothstep(.3,.52,n3(vec3(vSea/23.,t*.12)));
  float roll = (1.-smoothstep(0.,.7,line-(.4+.9*keep)*full))*step(.02,full)*keep*(1.-smoothstep(900.,2600.,vSeaFar));
  col = mix(col,pale,max(roll*.85,1.-smoothstep(reach,reach+1.2,edge)));
  diffuseColor.rgb = col;
}`;

function water(data: GameData, time: { value: number }): THREE.Mesh {
  const rows = OFF.length + FAR.length, n = rows * (COLUMNS + 1), w = new Weights(data);
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), pale = new Float32Array(n * 3), shore = new Float32Array(n), v = new THREE.Vector3(), c = new THREE.Color();
  const index = strip(rows, (row, i, b) => {
    const coast = coastRadius(b), r = row < OFF.length ? coast + OFF[row] : FAR[row - OFF.length];
    simToWorld(r * Math.sin(b), r * Math.cos(b), v, SEA_LEVEL);
    pos.set([v.x, v.y, v.z], i * 3);
    shore[i] = r - coast;
    w.atPolar(r, b);
    blend(w, t => LOOK[t].deep, c); col.set([c.r, c.g, c.b], i * 3);
    blend(w, t => LOOK[t].shallow, c); pale.set([c.r, c.g, c.b], i * 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('shallow', new THREE.BufferAttribute(pale, 3));
  geo.setAttribute('shore', new THREE.BufferAttribute(shore, 1));
  geo.setIndex(index);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  mat.onBeforeCompile = shader => {
    shader.uniforms.seaTime = time;
    const vary = 'varying highp vec2 vSea; varying vec3 vShallow; varying float vShore, vSeaFar;\n';
    shader.vertexShader = `attribute vec3 shallow; attribute float shore;\n${vary}${shader.vertexShader}`
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSea = position.xz; vShallow = shallow; vShore = shore; vSeaFar = length(mvPosition.xyz);');
    shader.fragmentShader = `uniform float seaTime;\n${vary}${NOISE}${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${WATER}`);
  };
  mat.customProgramCacheKey = () => 'sea';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** 물 위에 선 것들을 한 번에 그린다. seat: i번째의 자리(거리·방위)와 크기. 건너뛰려면 null */
function scatter(data: GameData, geo: THREE.BufferGeometry, count: number, tint: Record<ThemeId, number>, seat: (i: number) => { r: number; b: number; wide: number; tall: number } | null): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, toonMaterial(0xffffff, { vertexColors: true }), count), w = new Weights(data);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  let used = 0;
  for (let i = 0; i < count; i++) {
    const at = seat(i);
    if (!at) continue;
    simToWorld(at.r * Math.sin(at.b), at.r * Math.cos(at.b), p, SEA_LEVEL);
    mesh.setMatrixAt(used, m.compose(p, q.setFromAxisAngle(up, hash2(i, 0, 47, 9) * Math.PI * 2), s.set(at.wide, at.tall, at.wide)));
    mesh.setColorAt(used++, blend(w.atPolar(at.r, at.b), t => tint[t], c).multiplyScalar(.85 + hash2(i, 0, 47, 8) * .3));
  }
  mesh.count = used;
  mesh.frustumCulled = false;
  return mesh;
}

/** 물가에 박힌 뾰족한 갯바위 */
function stacks(data: GameData): THREE.InstancedMesh {
  const geo = merge([
    part(new THREE.DodecahedronGeometry(1, 0), 0xffffff, { y: .5, sy: 1.5, sx: .8 }),
    part(new THREE.DodecahedronGeometry(.62, 0), 0xdcd6e4, { x: .95, y: .2, z: .3, sy: 1.1 }),
    part(new THREE.DodecahedronGeometry(.48, 0), 0xc9c2d4, { x: -.8, y: .1, z: .6 }),
  ]);
  return scatter(data, geo, 420, ROCK, i => {
    const b = hash2(i, 0, 47, 0) * Math.PI * 2, far = hash2(i, 0, 47, 1), size = 3 + 11 * hash2(i, 0, 47, 2) ** 2;
    return { r: coastRadius(b) + 6 + size + 230 * far * far, b, wide: size, tall: size * (.8 + .9 * hash2(i, 0, 47, 3)) };
  });
}

/** 수평선에 걸린 섬. 마왕성 뒤(정북)는 비워 성의 실루엣이 하늘에 걸리게 한다. */
function isles(data: GameData): THREE.InstancedMesh {
  const geo = merge([
    part(cyl(1.25, 1.5, .1, 9), 0xe9dcc8, { y: .03 }),
    part(cone(1, 1, 7), 0xffffff, { y: .5 }),
    part(cone(.6, .62, 6), 0xe2dcea, { x: .62, y: .31, z: .2, ry: .5 }),
    part(cone(.5, .42, 6), 0xd4cddf, { x: -.72, y: .21, z: -.1, ry: .9 }),
  ]);
  const N = 34;
  return scatter(data, geo, N, ISLE, i => {
    const b = ((i + hash2(i, 0, 41, 0) * .8) / N) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(b), Math.cos(b))) < .16) return null;
    const wide = 260 + hash2(i, 0, 41, 3) * 620;
    return { r: 12800 + hash2(i, 0, 41, 1) * 6500, b, wide, tall: wide * (.3 + .42 * hash2(i, 0, 41, 2)) };
  });
}

export class Sea {
  private readonly time = { value: 0 };

  constructor(stage: Stage, data: GameData) {
    stage.origin.add(beach(data), water(data, this.time), stacks(data), isles(data));
  }

  update(t: number): void { this.time.value = t; }
}
