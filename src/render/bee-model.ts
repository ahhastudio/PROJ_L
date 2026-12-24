// 세계수를 괴롭히는 왕벌과 여왕벌. 마당에서 50화소 남짓으로 보이므로 큰 머리, 굵은 줄무늬, 커다란 흰 눈만으로 벌이 읽히게 한다.
// 앞은 +z, 뻗은 몸길이가 LENGTH인 모형 단위다. 크기와 자리는 부르는 쪽이 정한다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlineGeometry, toonMaterial } from './toon';

/** 이마에서 침 끝까지 */
export const LENGTH = 2.3;

const YELLOW = 0xffc414, BROWN = 0x54290f, INK = 0x20120f, WHITE = 0xffffff, LID = 0xffa80f, PINK = 0xff7f6e, GOLD = 0xffd84a, CREAM = 0xfff1cc;
const HALF = Math.PI / 2;

export interface BeePose {
  /** 0 배를 늘어뜨리고 떠 있다 … 1 몸을 눕혀 난다 */
  fly: number;
  /** 엉덩이를 내밀고 어깨 너머로 돌아본다 0..1 */
  moon: number;
  /** 엉덩이를 흔드는 각(라디안) */
  wag: number;
  /** 부르르 떠는 정도 0..1 */
  brace: number;
  dazed: boolean;
  t: number;
}

// ── 형상 ──────────────────────────────────────────────

type P3 = readonly [number, number, number];

/** 둥근 법선을 살린 채 자리를 옮기고 색을 입힌다(models.ts의 part는 면마다 각이 진다). */
function soft(geo: THREE.BufferGeometry, color: number, at: P3 = [0, 0, 0], size: P3 | number = 1, turn: P3 = [0, 0, 0]): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  const s = typeof size === 'number' ? new THREE.Vector3().setScalar(size) : new THREE.Vector3(...size);
  geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), s));
  const c = new THREE.Color(color), n = geo.getAttribute('position').count, cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}
const join = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
};
const ball = (n = 16) => new THREE.SphereGeometry(1, n, Math.ceil(n * .7));
const tube = (points: readonly P3[], r: number, seg = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), seg, r, 7);

/** 뒤(-z)로 뻗은 통통한 몸. 띠가 바뀌는 자리마다 꼭짓점을 따로 두어 색이 번지지 않는다. */
function barrel(bands: readonly (readonly [number, number])[], fat: number, long: number, round = 34): THREE.BufferGeometry[] {
  // 엉덩이 쪽이 더 불룩하다
  const point = (u: number) => { const a = Math.PI * u; return [fat * Math.sin(a) ** .8 * (1 - .13 * Math.cos(a)), .06 - long * (1 - Math.cos(a)) / 2] as const; };
  let from = 0;
  return bands.map(([to, color]) => {
    const rows = Math.max(3, Math.ceil((to - from) * 26)), pos: number[] = [], nor: number[] = [], index: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const u = from + (to - from) * i / rows, [r, z] = point(u), [r1, z1] = point(Math.max(0, u - .004)), [r2, z2] = point(Math.min(1, u + .004));
      const nr = z1 - z2, nz = r2 - r1, l = Math.hypot(nr, nz) || 1;
      for (let j = 0; j <= round; j++) {
        const a = j / round * Math.PI * 2, x = Math.sin(a), y = Math.cos(a);
        pos.push(x * r, y * r, z); nor.push(x * nr / l, y * nr / l, nz / l);
        if (i && j) { const q = i * (round + 1) + j, p = q - round - 1; index.push(p - 1, p, q - 1, p, q, q - 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    g.setIndex(index);
    from = to;
    return soft(g, color);
  });
}

function bodyGeometry(queen: boolean): THREE.BufferGeometry {
  const fat = queen ? .97 : .87, parts = barrel([[.37, YELLOW], [.5, BROWN], [.63, YELLOW], [.76, BROWN], [.89, YELLOW], [1, BROWN]], fat, 1.34);
  // 뭉툭한 침
  parts.push(soft(new THREE.ConeGeometry(.13, .34, 14), INK, [0, 0, -1.38], 1, [-HALF, 0, 0]));
  for (const s of [-1, 1]) {
    // 허리에 얹은 짧은 팔과 대롱거리는 발. 배(-y)가 집을 본다
    parts.push(soft(tube([[s * .64, -.26, -.3], [s * 1.02, -.44, -.42], [s * .82, -.62, -.62]], .055), INK), soft(ball(9), INK, [s * .8, -.62, -.64], .1));
    parts.push(soft(tube([[s * .28, -.72, -.92], [s * .32, -.98, -1.0]], .055, 4), INK), soft(ball(9), INK, [s * .33, -1.04, -.98], [.11, .13, .09]));
  }
  // 여왕벌의 복슬복슬한 목도리
  if (queen) for (let i = 0; i < 13; i++) { const a = i / 13 * Math.PI * 2; parts.push(soft(ball(9), CREAM, [Math.sin(a) * .56, Math.cos(a) * .56, -.1 - .05 * (i % 2)], .2 + .035 * (i % 2))); }
  return join(parts);
}

/** 머리 한가운데가 원점이다. */
function headGeometry(queen: boolean): THREE.BufferGeometry {
  const parts = [soft(ball(28), YELLOW, [0, 0, 0], [.62, .56, .54])];
  for (const s of [-1, 1]) parts.push(soft(tube([[s * .2, .46, .05], [s * (queen ? .4 : .28), .76, .08], [s * (queen ? .64 : .46), queen ? .8 : .9, .24]], .042), INK), soft(ball(12), INK, [s * (queen ? .66 : .48), queen ? .81 : .91, .26], .105));
  if (queen) {
    const crown = new THREE.CylinderGeometry(.3, .24, .2, 24, 1, true);
    parts.push(soft(crown, GOLD, [0, .62, .02]), soft(new THREE.CylinderGeometry(.25, .25, .04, 20), 0xe0902a, [0, .64, .02]));
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, x = Math.sin(a) * .28, z = .02 + Math.cos(a) * .28;
      parts.push(soft(new THREE.ConeGeometry(.115, .28, 8), GOLD, [x, .82, z], [1, 1, .6], [0, a, 0]), soft(ball(8), i % 2 ? 0xff4f7b : 0x3fd0ff, [x * 1.06, .97, .02 + (z - .02) * 1.06], .058));
    }
  }
  return join(parts);
}

/** 눈 하나를 제자리에 놓는 틀: 흰자와 굵은 테두리. 눈은 앞을 보며 살짝 바깥으로 벌어진다. */
function eye(s: number, w: number, h: number): THREE.BufferGeometry[] {
  return [soft(ball(16), INK, [s * .262, .07, .4], [w + .062, h + .062, .15], [0, s * .2, 0]), soft(ball(18), WHITE, [s * .265, .07, .435], [w, h, .155], [0, s * .2, 0])];
}

/** 눈꺼풀을 반쯤 내리고 한쪽 입꼬리를 올린 얄미운 얼굴 */
function smugFace(queen: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(...eye(s, .25, .3));
    // 눈동자는 가운데로 살짝 몰려 집을 본다
    parts.push(soft(ball(12), INK, [s * .225, .015, .555], [.112, .145, .055], [0, s * .1, 0]), soft(ball(8), WHITE, [s * .225 - .035, .075, .6], [.036, .044, .02]));
    const lid = s < 0 ? 1.28 : .98, tilt = -s * .1;
    parts.push(soft(new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, 0, lid + .13), INK, [s * .265, .07, .437], [.262, .316, .185], [.12, s * .2, tilt]),
      soft(new THREE.SphereGeometry(1, 18, 7, 0, Math.PI * 2, 0, lid), queen ? 0xc77bd8 : LID, [s * .265, .07, .44], [.272, .326, .195], [.12, s * .2, tilt]));
    parts.push(soft(ball(12), PINK, [s * .46, -.2, .31], [.115, .075, .05], [0, s * .85, 0]));
    if (queen) for (let i = 0; i < 3; i++) {
      const a = .55 + i * .42;
      parts.push(soft(new THREE.ConeGeometry(.05, .27, 6), INK, [s * (.265 + Math.sin(a) * .34), .07 + Math.cos(a) * .4, .42], 1, [0, 0, -s * a]));
    }
  }
  parts.push(soft(tube([[-.19, -.27, .475], [-.02, -.325, .49], [.14, -.275, .485], [.25, -.17, .455]], .03, 14), INK));
  parts.push(soft(new THREE.BoxGeometry(.085, .085, .03), WHITE, [.05, -.345, .49], 1, [.3, 0, .1]));
  return join(parts);
}

/** 맞은 얼굴: X가 된 눈, 바람이 새는 입, 이마에 솟은 혹 */
function dazedFace(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(...eye(s, s < 0 ? .27 : .235, s < 0 ? .3 : .26));
    for (const r of [-1, 1]) parts.push(soft(new THREE.CapsuleGeometry(.042, .27, 4, 8), INK, [s * .275, .07, .6], 1, [0, s * .2, r * .76]));
    parts.push(soft(ball(12), PINK, [s * .46, -.2, .31], [.12, .08, .05], [0, s * .85, 0]));
  }
  parts.push(soft(new THREE.TorusGeometry(.125, .055, 10, 20), 0xe8584a, [0, -.3, .5], [1.1, 1, 1], [.25, 0, 0]), soft(ball(14), 0x5a1420, [0, -.3, .47], [.13, .12, .06]));
  parts.push(soft(ball(12), 0xff7d8c, [.05, -.41, .56], [.075, .13, .035], [-.4, 0, .25]));
  parts.push(soft(ball(16), 0xff5a4a, [-.24, .5, .2], [.17, .22, .17], [.3, 0, .35]), soft(ball(8), CREAM, [-.27, .64, .33], [.05, .045, .03]));
  return join(parts);
}

/** 한쪽 날개 한 벌(+x로 뻗는다): 먹선 테두리와 뽀얀 속. */
function wingGeometry(): THREE.BufferGeometry {
  const petal = (long: number, wide: number, turn: number, inset: number) => {
    const p: THREE.Vector2[] = [];
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2, x = long * (.5 - .5 * Math.cos(a)), y = Math.sin(a) * wide * (.42 + .58 * x / long);
      const cx = long * .56, k = 1 - inset, u = cx + (x - cx) * (1 - inset * .55), v = y * k;
      p.push(new THREE.Vector2(u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn)));
    }
    return p;
  };
  const parts: THREE.BufferGeometry[] = [];
  for (const [long, wide, turn] of [[1.02, .34, .34], [.72, .24, -.42]] as const) {
    const rim = new THREE.Shape(petal(long, wide, turn, 0));
    rim.holes.push(new THREE.Path(petal(long, wide, turn, .2)));
    for (const [shape, color, alpha] of [[new THREE.Shape(petal(long, wide, turn, .2)), 0xf2fbff, .62], [rim, 0x2c2440, .8]] as const) {
      const g = new THREE.ShapeGeometry(shape, 1), c = new THREE.Color(color), n = g.getAttribute('position').count, cols = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b, alpha], i * 4);
      g.deleteAttribute('uv');
      g.setAttribute('color', new THREE.BufferAttribute(cols, 4));
      parts.push(g);
    }
  }
  return join(parts);
}

// ── 재질 ──────────────────────────────────────────────

/** 멀리 있는 만큼 하늘빛에 잠긴다. 같은 자리의 세계수보다는 옅게 잠겨 표정이 읽힌다. */
const HAZE = `#include <fog_vertex>
      #ifdef USE_FOG
        vFogDepth *= mix(.12, .5, smoothstep(700., 2900., vFogDepth));
      #endif`;
export function hazed<T extends THREE.Material>(mat: T): T {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, gl) => { before.call(mat, shader, gl); shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', HAZE); };
  mat.customProgramCacheKey = () => 'hazed' + key;
  return mat;
}

/** 멀수록 굵어지는 외곽선: 3km 밖에서도 두 화소쯤 되고, 곁에서는 몸을 덮지 않는다. */
export function hullMaterial(thin: number, thick: number): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  const uHull = { value: new THREE.Vector2(thin, thick) };
  mat.onBeforeCompile = shader => {
    shader.uniforms.uHull = uHull;
    shader.vertexShader = 'uniform vec2 uHull;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    mat4 hullM = modelViewMatrix;
    #ifdef USE_INSTANCING
      hullM = modelViewMatrix * instanceMatrix;
    #endif
    float hullS = max(1e-6, length(hullM[0].xyz)), hullW = clamp(length(hullM[3].xyz) * .0023 / hullS, uHull.x, uHull.y);
    transformed += normalize(normal) * hullW;`).replace('#include <project_vertex>', `#include <project_vertex>
    // 눈길 방향으로 물려, 겹친 부품의 껍데기가 얼굴 위로 나오지 않게 한다(toon.ts와 같다)
    mvPosition.xyz += normalize(mvPosition.xyz) * hullW * 3. * hullS;
    gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => 'bee-hull';
  return hazed(mat);
}

interface Kit { body: THREE.BufferGeometry; head: THREE.BufferGeometry; smug: THREE.BufferGeometry; dazed: THREE.BufferGeometry }
let shared: { skin: THREE.MeshToonMaterial; hull: THREE.MeshBasicMaterial; film: THREE.MeshBasicMaterial; wing: THREE.BufferGeometry; dazed: THREE.BufferGeometry } | null = null;
const kits = new Map<boolean, Kit>();
function common() {
  if (shared) return shared;
  const skin = hazed(toonMaterial(0xffffff, { vertexColors: true }));
  // 마당에서는 해가 벌 뒤에 있어 늘 그늘진 쪽이 보인다. 그 그늘에서도 노랗고 흰 색이 또렷하게 밝힌다
  skin.color.setRGB(1.75, 1.62, 1.5);
  return shared = {
    skin, hull: hullMaterial(.03, .085), wing: wingGeometry(), dazed: dazedFace(),
    film: hazed(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })),
  };
}
function kit(queen: boolean): Kit {
  let k = kits.get(queen);
  if (!k) kits.set(queen, k = { body: bodyGeometry(queen), head: headGeometry(queen), smug: smugFace(queen), dazed: common().dazed });
  return k;
}

const GHOSTS = 3;
const NECK = new THREE.Vector3(0, .1, .24);

export class BeeModel {
  readonly group = new THREE.Group();
  private readonly rig = new THREE.Group();
  private readonly body: THREE.Group;
  private readonly head: THREE.Group;
  private readonly smug: THREE.Mesh;
  private readonly dazed: THREE.Mesh;
  private readonly wings: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(readonly queen: boolean) {
    const { skin, hull, film, wing } = common(), k = kit(queen);
    const solid = (geo: THREE.BufferGeometry) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo, skin), new THREE.Mesh(outlineGeometry(geo), hull));
      this.rig.add(g);
      return g;
    };
    this.body = solid(k.body);
    this.head = solid(k.head);
    this.smug = new THREE.Mesh(k.smug, skin);
    this.dazed = new THREE.Mesh(k.dazed, skin);
    this.head.add(this.smug, this.dazed);
    this.wings = new THREE.InstancedMesh(wing, film, GHOSTS * 2);
    this.wings.frustumCulled = false;
    this.rig.add(this.wings);
    this.group.add(this.rig);
    this.pose({ fly: 0, moon: 0, wag: 0, brace: 0, dazed: false, t: 0 });
  }

  pose(p: BeePose): void {
    const { lerp } = THREE.MathUtils, { body, head, wings, rig } = this;
    // 떠 있을 때는 배를 늘어뜨려 앞에서도 줄무늬가 보이고, 놀릴 때는 엉덩이를 들이민다
    const hang = lerp(lerp(-1.02, -.2, p.fly), .3, p.moon), shiver = p.brace * Math.sin(p.t * 88);
    body.rotation.set(hang, p.wag, .13 * shiver);
    head.position.set(NECK.x, NECK.y + .4 * p.moon, NECK.z);
    // 얼굴은 늘 집을 내려다본다. 놀릴 때는 어깨 너머로 돌아본다
    head.rotation.set(lerp(lerp(.24, .05, p.fly), .2, p.moon), -1.95 * p.moon - p.wag * .3, -.1 * shiver);
    const puff = 1 + .05 * p.brace * Math.cos(p.t * 88);
    body.scale.set(puff, puff, 2 - puff);
    // 십자선이 닿는 한가운데가 몸 전체의 한가운데가 되게 물린다
    rig.position.set(0, -.42 * Math.sin(hang) - .06, .42 * Math.cos(hang) - .1);
    this.smug.visible = !p.dazed;
    this.dazed.visible = p.dazed;

    const phase = p.t * Math.PI * 2 * (p.dazed ? 5 : 12.7), sweep = p.dazed ? .8 : .5;
    for (let i = 0; i < GHOSTS * 2; i++) {
      const s = i % 2 ? 1 : -1, beat = .3 + sweep * Math.sin(phase - (i >> 1) * .85);
      // 앞에서도 옆에서도 넓은 면이 보이게 뒤로 비스듬히 젖힌다
      this.e.set(-.35, s * (.62 + .1 * p.fly), s * beat, 'YXZ');
      this.v.set(s * .3, .32 + .5 * p.moon, -.18 - .2 * p.moon);      // 들어 올린 엉덩이에 박히지 않게 비켜 선다
      wings.setMatrixAt(i, this.m.compose(this.v, this.q.setFromEuler(this.e), this.s.set(s, 1, 1)));
    }
    wings.instanceMatrix.needsUpdate = true;
  }
}
