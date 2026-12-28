// 처치된 몬스터의 몸을 그린다. 움직임은 fling.ts가 정하고, 여기서는 종류마다 인스턴스 한 장에 모아 그린다.
// 맞는 순간 하얗게 번쩍이고, 팔다리를 허우적거리며 날아가고, 직업마다 다르게 변한다:
// 검은 몸이 얼어 자른 면에서 빛이 새고, 화살은 몸이 흑백으로 깜빡이며 감전되고, 불은 까맣게 그을려 재로 흩어진다.
import * as THREE from 'three';
import { FLING_KINDS, flingSize, passShare, passTurn, stepFling, type Fling, type FlingKind } from '../fling';
import { flungModel } from './flung-pose';
import { STANDARD_BUILD, type MonsterBuild } from './monster-build';
import { simToWorld, type Stage } from './scene';
import { BLAZE, ICE, VOLT, flatMaterial, strips } from './shot-bodies';
import type { FxColors } from './toon-fx';

/** 한꺼번에 날아가는 몸의 상한, 한꺼번에 몰릴 때 받는 수와 1초마다 다시 차는 수. */
const MAX_BODIES = 140, BURST = 16, REFILL = 80;
/** 빠르게 쫓을 때 몸을 날리는 가장 먼 거리(m)와, 이 안쪽은 늘 먼저 받는 거리 */
const FAR_AHEAD = 240, NEAR_AHEAD = 85;
/** 꼬리에 남기는 지난 자리의 수와 간격(초) */
const MARKS = 6, MARK_GAP = .035;
/** 카메라에 이보다 가까이 온 몸은 줄어든다(m): 렌즈를 덮지 않게 */
const LENS_NEAR = 3, LENS_FAR = 8;

export const FLING_COLORS: Record<FlingKind, FxColors> = {
  slice: ICE, shock: VOLT, char: BLAZE,
  swept: { hot: 0xffffff, warm: 0xffe07a, deep: 0xff7a3a, ink: 0x3a1450 },
  paw: { hot: 0xffffff, warm: 0xfff0c4, deep: 0xf0b56a, ink: 0x4a2a30 },
};

const VERT_PARS = /* glsl */ `
attribute vec3 aPose, aPoseN;
attribute vec4 aLook, aMove;
varying vec4 vLook, vCut;
varying vec3 vBody;
float flingHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
`;
// aLook = 종류, 나이(초), 남은 몫 1..0, 세기 / aMove = 자세 섞기 0..1, 자른 각, 조각(0, ±1), 난수
const POSED = /* glsl */ `
  float tall = max(uTall, .01);
  transformed = mix(position, aPose, aMove.x);
  vBody = transformed / tall;
  vLook = aLook;
  vCut = vec4((vBody.y - .5) * cos(aMove.y) + vBody.x * sin(aMove.y) + .05 * sin(vBody.x * 9. + vBody.z * 7.), aMove.z, aMove.w, 0.);
  if (aLook.x > .5 && aLook.x < 1.5 && aLook.y < .42) {
    // 감전: 몸이 마디마디 어긋나며 떤다
    float beat = floor(aLook.y * 34.), band = floor(vBody.y * 9.);
    transformed.xz += (vec2(flingHash(vec3(beat, band, aMove.w * 91.)), flingHash(vec3(band, beat, aMove.w * 57.))) - .5) * tall * .17 * (.5 + .5 * aLook.w);
  }
`;
const FRAG_PARS = /* glsl */ `
uniform vec3 uFlingC[20];
varying vec4 vLook, vCut;
varying vec3 vBody;
float flingHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float flingNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(flingHash(i), flingHash(i + vec3(1,0,0)), f.x), mix(flingHash(i + vec3(0,1,0)), flingHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(flingHash(i + vec3(0,0,1)), flingHash(i + vec3(1,0,1)), f.x), mix(flingHash(i + vec3(0,1,1)), flingHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
/** 잘린 면 밖은 빛을 계산하기 전에 버린다. */
const FRAG_CUT = /* glsl */ `
  if (vCut.y * vCut.x < 0.) discard;
`;
const FRAG_LOOK = /* glsl */ `
{
  int kind = int(vLook.x + .5);
  vec3 hot = uFlingC[kind * 4], warm = uFlingC[kind * 4 + 1], deep = uFlingC[kind * 4 + 2], ink = uFlingC[kind * 4 + 3];
  float t = vLook.y, left = vLook.z, zeal = vLook.w, seed = vCut.z * 40.;
  vec3 col = gl_FragColor.rgb;
  float lum = dot(col, vec3(.3, .55, .15)), line = 0.;
  #ifdef FLING_FACE
    line = 1. - smoothstep(.16, .3, lum);   // 얼굴 위 검은 선(눈·입): 몸이 어두워지면 밝게 뒤집어 표정을 남긴다
  #endif
  float n = flingNoise(vBody * 6. + seed), fine = flingNoise(vBody * 17. + seed);
  #ifdef FLING_FLAT
    float rim = 0.;   // 빛을 받지 않는 재질에는 시선 방향이 없다
  #else
    float rim = 1. - smoothstep(.18, .42, abs(dot(normalize(vNormal), normalize(vViewPosition))));
  #endif
  if (kind == 0) {
    // 얼음: 자란 만큼 온몸이 푸르게 언다. 눈밭에서도 읽히게 짙은 파랑으로 얼고 테두리는 먹빛이다
    float ice = smoothstep(.02, .16, t + n * .05) * mix(.3, 1., zeal);
    vec3 frozen = mix(mix(ink, deep, .75), warm, smoothstep(.1, .6, lum)); frozen = mix(frozen, hot, smoothstep(.75, 1., lum + .25 * step(.72, fine)));
    col = mix(col, frozen, ice * (1. - line) * mix(.35, .6, smoothstep(.45, .6, n + .2 * rim))); col = mix(col, ink, rim * ice * .8);
    if (abs(vCut.y) > .5) {
      if (!gl_FrontFacing) col = mix(hot, warm, smoothstep(.0, .5, abs(vCut.x)));
      col = mix(hot * 1.4, col, smoothstep(.0, .055, abs(vCut.x)));
    } else col = mix(hot * 1.4, col, smoothstep(.0, .05 * (1. - smoothstep(.1, .35, t)) + .001, abs(vCut.x)));
  } else if (kind == 1) {
    // 감전: 먹빛 몸에 흰 뼈대가 비쳤다가 뒤집힌다
    float live = 1. - smoothstep(.34, .46, t), beat = step(.5, fract(t * 13.));
    float bone = step(.62, flingNoise(vec3(vBody.x * 3., vBody.y * 13., vBody.z * 3.) + seed)) * step(abs(vBody.x), .5);
    vec3 dark = mix(ink * .5, warm, max(max(rim, bone), line)), flash = mix(hot, warm, step(.45, 1. - lum) * .5);
    col = mix(mix(col * vec3(.42, .42, .5), warm, rim * .5 * step(.7, fract(t * 9. + seed))), mix(dark, flash, beat), live);
  } else if (kind == 2) {
    // 그을음: 까맣게 타고 갈라진 틈에 불씨가 남는다
    float burnt = smoothstep(.02, .2, t + n * .06);
    float crack = (1. - smoothstep(.0, .06, abs(n - .5))) * (1. - line), glow = crack * (.55 + .45 * sin(t * 30. + seed + fine * 6.)) * smoothstep(.0, .4, left);
    vec3 coal = mix(vec3(.05, .035, .045), vec3(.36, .27, .27), smoothstep(.05, .75, lum)); coal = mix(coal, deep, rim * .6 * left); coal = mix(coal, vec3(1., .95, .85), line);
    col = mix(col, mix(coal, mix(deep, hot, crack * .7), glow), burnt);
  } else if (kind == 3) {
    // 휩쓸림: 기술의 빛을 등진 그림자
    float shade = smoothstep(.0, .1, t);
    col = mix(col, mix(ink * (.4 + lum), warm, max(rim, step(.42, lum) * .55)), shade * .9);
  }
  // 끝: 종류마다 다른 결로 흩어진다
  float gone = 1. - left, veil = kind == 0 ? floor(n * 7.) / 7. * .9 + .1 * fine : kind == 3 ? .6 * n + .4 * fract(vBody.y * 5. + n) : n * .8 + fine * .2;
  float edge = veil - gone * 1.12 + .06;
  if (edge < 0.) discard;
  col = mix(kind == 2 ? mix(deep, hot, .4) : kind == 0 ? mix(deep, warm, .4) : hot, col, mix(1., smoothstep(.0, .09, edge), step(.001, gone)));
  // 맞는 순간의 번쩍임: 흰색에서 기술의 색으로
  col = mix(col, hot * 1.25, 1. - smoothstep(.045, .075, t)); col = mix(col, warm, (1. - smoothstep(.075, .13, t)) * step(.06, t) * .7);
  gl_FragColor.rgb = col;
}
`;

const palette = (() => {
  const out: THREE.Color[] = [];
  for (const k of FLING_KINDS) { const c = FLING_COLORS[k]; for (const hex of [c.hot, c.warm, c.deep, c.ink]) out.push(new THREE.Color(hex)); }
  return { value: out };
})();
/** 감전된 몸의 색을 바꾼다(청룡이 깃든 화살에 맞은 몸). */
export function dyeShock(c: FxColors): void {
  FLING_COLORS.shock = c;
  const at = FLING_KINDS.indexOf('shock') * 4;
  [c.hot, c.warm, c.deep, c.ink].forEach((hex, i) => palette.value[at + i].setHex(hex));
}

function dress(mat: THREE.MeshToonMaterial, tall: number): THREE.MeshToonMaterial {
  mat.side = THREE.DoubleSide;
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, gl) => {
    before.call(mat, s, gl);
    s.uniforms.uFlingC = palette;
    s.uniforms.uTall = { value: tall };
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform float uTall;\n${VERT_PARS}void main() {`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, aPoseN, aMove.x) + 1e-5);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${POSED}`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${FRAG_PARS}void main() {\n${FRAG_CUT}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FRAG_LOOK}`);
  };
  if (mat.name === 'Face') mat.defines = { ...mat.defines, FLING_FACE: '' };
  if (!mat.isMeshToonMaterial) mat.defines = { ...mat.defines, FLING_FLAT: '' };
  mat.customProgramCacheKey = () => 'fling';
  return mat;
}

/** raw: 아직 한 번도 그리지 않았다(셰이더를 미리 만들게 점 하나로 그린다) */
interface Layer { raw: boolean; mesh: THREE.InstancedMesh; look: THREE.InstancedBufferAttribute; move: THREE.InstancedBufferAttribute }
/** from: 카메라로 날아오는 몸이 맞은 자리(카메라에서 본 세계 방향 거리) */
interface Body { f: Fling; build: MonsterBuild; marks: number[]; markT: number; from?: THREE.Vector3 }

/** 날아가는 몸이 남기는 짧은 획: 얼음은 가는 흰 선, 감전은 꺾인 번개, 그을음은 연기와 불씨. */
function makeStreaks(): { mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; marks: THREE.InstancedInterleavedBuffer; style: THREE.InstancedBufferAttribute } {
  const strip = strips(1, 22), geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(strip.index);
  for (const name of ['position', 'normal', 'uv']) geo.setAttribute(name, strip.attributes[name]);
  const marks = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX_BODIES * MARKS * 3), MARKS * 3);
  marks.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MARKS; i++) geo.setAttribute('aM' + i, new THREE.InterleavedBufferAttribute(marks, 3, i * 3));
  const style = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aStyle', style);
  geo.instanceCount = 0;
  const mat = flatMaterial(ICE, { uForce: { value: 0 }, uReach: { value: 0 }, uStage: { value: 0 }, uSpirit: { value: 0 }, uFlingC: palette }, /* glsl */ `
  // aStyle = 종류, 굵기(m), 남은 몫, 난수
  float t = uv.x, e = uv.y * 2. - 1., x = t * ${MARKS - 1}., i = min(floor(x), ${MARKS - 2}.), k = x - i;
  vec3 m[${MARKS}]; ${Array.from({ length: MARKS }, (_, i) => `m[${i}] = aM${i};`).join(' ')}
  int a = int(i); vec3 p0 = m[max(a - 1, 0)], p1 = m[a], p2 = m[a + 1], p3 = m[min(a + 2, ${MARKS - 1})];
  vec3 p = .5 * (2. * p1 + (p2 - p0) * k + (2. * p0 - 5. * p1 + 4. * p2 - p3) * k * k + (3. * p1 - p0 - 3. * p2 + p3) * k * k * k), d = normalize(p2 - p1 + vec3(1e-4));
  vec3 eye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - p, side3 = normalize(cross(d, eye) + vec3(1e-5));
  vKind = aStyle.x; vSeed = aStyle.w; vOn = aStyle.z;
  // 몸에 박힌 가시로 보이지 않게 몸 뒤에서부터 굵어진다
  float w = aStyle.y * pow(1. - t, vKind > 1.5 && vKind < 2.5 ? .45 : .9) * smoothstep(.08, .42, t);
  if (vKind > .5 && vKind < 1.5) { float n = t * 13. + vSeed * 9.; p += side3 * (mix(h31(vec3(floor(n), floor(uTime * 24.), 1.)), h31(vec3(floor(n) + 1., floor(uTime * 24.), 1.)), fract(n)) - .5) * aStyle.y * 7. * smoothstep(0., .15, t); w *= .7; }
  if (vKind > 1.5 && vKind < 2.5) w *= .75 + .5 * n3(vec3(t * 6. - uTime * 3., vSeed * 30., 1.));
  q = p + side3 * e * w * vOn;`, /* glsl */ `
  int kind = int(vKind + .5); float e = abs(vUv.y * 2. - 1.), t = vUv.x;
  vec3 hot = uFlingC[kind * 4], warm = uFlingC[kind * 4 + 1], deep = uFlingC[kind * 4 + 2], ink = uFlingC[kind * 4 + 3];
  vec3 col = mix(hot, warm, soft(.42, e + t * .4)); col = mix(col, deep, soft(.76, e + t * .3)); float a = 1. - smoothstep(.55, 1., t);
  if (kind == 2) {
    float n = n3(vec3(t * 9. - uTime * 4., vUv.y * 3., vSeed * 50.)), cool = t * 1.5 + n * .5;
    if (n < t * 1.05 - .25) discard;
    col = cool < .34 ? hot : cool < .52 ? warm : cool < .7 ? deep : mix(vec3(.13, .1, .12), vec3(.42, .37, .41), step(.45, n + .25 * (1. - e)));
    a = 1.;
  }
  gl_FragColor = vec4(col, a * min(1., vOn * 1.6));`, 'varying float vKind, vSeed;\nuniform vec3 uFlingC[20];', `attribute vec4 aStyle; ${Array.from({ length: MARKS }, (_, i) => `attribute vec3 aM${i};`).join(' ')}`);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'fling-streaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, marks, style };
}

export class FlingBodies {
  /** 몸이 땅에 부딪힌 자리와 세기(m/s), 사라지는 자리. */
  onThud?: (f: Fling, hit: number) => void;
  onGone?: (f: Fling) => void;
  private readonly layers = new Map<string, Layer>();
  private readonly bodies: Body[] = [];
  private streaks?: ReturnType<typeof makeStreaks>;
  private shadows?: THREE.InstancedMesh;
  private room = BURST;
  private eyeKnown = false;
  private eyeHeight = 0;
  private readonly lastEye = new THREE.Vector3();
  private readonly m4 = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly face = new THREE.Quaternion();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  constructor(private readonly stage: Stage) {}

  /** 먼 몸일수록 높이 크게 날린다. 기술을 쫓을 때는 카메라가 높은 만큼이다. */
  lift(x: number, y: number, riding: boolean): number {
    return riding ? THREE.MathUtils.clamp(.55 + this.eye.y * .1, 1, 2.4)
      : THREE.MathUtils.clamp(Math.hypot(x - this.eye.x, -y - this.eye.z) / 16, 1.8, 4);
  }

  /** 카메라에서 적당히 떨어진 자리인가: 너무 가까우면 날아올 틈이 없고, 너무 멀면 보이지 않는다. */
  ahead(x: number, y: number, fast = false): boolean {
    const gone = Math.hypot(x - this.eye.x, -y - this.eye.z);
    // 멀리서 쓰러지는 무리가 많아도 가까운 몸이 날아갈 자리는 남겨 둔다
    return gone > 5 && (gone < NEAR_AHEAD || fast && gone < FAR_AHEAD && this.room > BURST * .4);
  }

  /** 먼 몸이 기술 앞까지 끌려올 거리(m). 한 줄로 쌓이지 않게 seed(0..1)마다 앞뒤로 흩어진다. */
  reach(x: number, y: number, seed: number): number {
    return Math.max(0, Math.hypot(x - this.eye.x, -y - this.eye.z) - 36 - 40 * seed);
  }

  /** 화면 안에서 카메라로 날아올 만한 몸이면 지나갈 쪽(-1 왼쪽, 1 오른쪽, 한가운데면 0), 아니면 null. */
  passSide(x: number, y: number): -1 | 0 | 1 | null {
    const e = this.stage.camera?.matrixWorld.elements;
    if (!e) return null;
    const dx = x - this.eye.x, dy = 1 - this.eye.y, dz = -y - this.eye.z;
    const depth = -(dx * e[8] + dy * e[9] + dz * e[10]), across = (dx * e[0] + dy * e[1] + dz * e[2]) / Math.max(.1, depth);
    return depth < 9 || Math.abs(across) > .62 ? null : Math.abs(across) < .06 ? 0 : across < 0 ? -1 : 1;
  }

  get count(): number { return this.bodies.length; }
  get flying(): readonly Fling[] { return this.bodies.map(b => b.f); }

  /** 몸을 날린다. 짧은 사이 너무 많이 몰리면 받지 않는다(false): 큰 몸은 언제나 받는다. */
  add(flings: readonly Fling[], build = STANDARD_BUILD): boolean {
    const heavy = flings[0].heavy;
    if (!heavy && this.room < 1) return false;
    // 큰 몸은 자리를 더 차지한다: 큰 몬스터만 사는 구역에서도 기술이 몸에 묻히지 않는다
    this.room -= Math.min(2.4, Math.max(1, flings[0].height * flings[0].big / 2.6));
    for (const f of flings) {
      if (this.bodies.length >= MAX_BODIES) {
        // 가장 오래된 보통 몸을 거둔다
        const i = this.bodies.findIndex(b => !b.f.heavy);
        this.bodies.splice(Math.max(0, i), 1);
      }
      this.bodies.push({ f, build, marks: [], markT: 0 });
    }
    return true;
  }

  clear(): void { this.bodies.length = 0; this.draw(); }

  /** 로딩하는 동안 그림자와 꼬리를 만들어 둔다. */
  prepare(): void { this.streaks ??= this.addStreaks(); this.shadows ??= this.addShadows(); }

  /** 처음 쓰러지는 순간에 버벅이지 않게 그 종류의 몸을 미리 굽는다. 이미 있으면 false. */
  warm(type: string): boolean {
    if (this.layers.has(type)) return false;
    this.layer(type);
    return true;
  }

  /** riding: 카메라가 기술을 쫓고 있다. chasing: 그것이 확실하다(느린 컴퓨터에서는 한 프레임에 200m도 간다). dx, dy: 이번 프레임에 초점이 간 거리(카메라가 없을 때만 쓴다) */
  update(dt: number, riding: boolean, dx = 0, dy = 0, chasing = false): void {
    this.room = Math.min(BURST, this.room + REFILL * dt);
    this.lookFrom();
    if (this.stage.camera) {
      // 초점이 아니라 카메라가 간 만큼 실려 간다: 카메라가 당겨지거나 물러나도 화면 속 자리가 튀지 않는다
      dx = this.eye.x - this.lastEye.x; dy = this.lastEye.z - this.eye.z;
      if (!this.eyeKnown || Math.hypot(dx, dy) > (chasing ? 900 : 120)) dx = dy = 0;
      this.lastEye.copy(this.eye);
      this.eyeKnown = true;
    }
    if (!riding) dx = dy = 0;
    const rise = riding && this.stage.camera ? this.eye.y - this.eyeHeight : 0;
    this.eyeHeight = this.eye.y;
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i], hit = stepFling(b.f, dt, dx, dy);
      if (hit > 2.5) this.onThud?.(b.f, hit);
      // 카메라 뒤로 넘어간 몸은 자리만 차지한다
      const past = riding && this.behind(b.f);
      if (b.f.t >= b.f.life || past) { if (!b.f.pass && !past) this.onGone?.(b.f); this.bodies.splice(i, 1); continue; }
      b.markT += dt;
      // 카메라로 날아오는 몸의 꼬리도 함께 실려 간다(안 그러면 땅에 길게 그은 줄이 된다)
      if (b.f.pass) for (let k = 0; k < b.marks.length; k += 3) { b.marks[k] += dx; b.marks[k + 1] += rise; b.marks[k + 2] -= dy; }
      const p = this.place(b), gap = MARK_GAP;
      if (!b.marks.length) for (let k = 0; k < MARKS; k++) b.marks.push(p.x, p.y, p.z);
      if (b.markT >= gap) { b.markT %= gap; b.marks.copyWithin(3, 0, (MARKS - 1) * 3); }
      b.marks[0] = p.x; b.marks[1] = p.y; b.marks[2] = p.z;
    }
    this.draw();
  }

  /** 화면 원점(초점)에 놓인 카메라의 자리와 오른쪽·위쪽을 몸의 좌표로 옮긴다. */
  private lookFrom(): void {
    const camera = this.stage.camera;
    if (!camera) return;
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.eye.x += this.stage.focusX ?? 0; this.eye.z -= this.stage.focusY ?? 0;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
  }

  /** 카메라로 날아오는 몸은 맞은 자리에서 렌즈 곁으로 이어지는 길 위에 있다. */
  private place(b: Body): THREE.Vector3 {
    const f = b.f;
    const p = simToWorld(f.x, f.y, this.pos, f.h);
    if (!f.pass || !this.stage.camera) return p;
    const k = passShare(f), { side, rise } = f.pass, { eye, right, up } = this, from = b.from ??= p.clone().sub(eye);
    // 기술의 빛에 묻히지 않게 먼저 옆으로 활처럼 벌어졌다가 렌즈 곁으로 파고든다
    const bow = Math.sin(Math.PI * k) * from.length(), a = side * k + Math.sign(side) * bow * .2, low = Math.max(0, -from.dot(up) / Math.max(1, from.length()) - .1), b2 = rise * k + bow * (.05 + .07 * f.seed + .75 * low);
    p.copy(from).multiplyScalar(1 - k).addScaledVector(right, a).addScaledVector(up, b2).add(eye);
    p.y = Math.max(f.height * f.big * .3, p.y);
    return p;
  }

  private behind(f: Fling): boolean {
    const look = this.stage.camera?.matrixWorld.elements;
    return !!look && !f.pass && (f.x - this.eye.x) * look[8] + (f.h - this.eye.y) * look[9] + (-f.y - this.eye.z) * look[10] > f.height;
  }

  private draw(): void {
    for (const l of this.layers.values()) l.mesh.count = 0;
    if (!this.bodies.length) {
      for (const l of this.layers.values()) {
        l.mesh.visible = l.raw;
        if (!l.raw) continue;
        l.raw = false;
        l.mesh.count = 1;
        l.mesh.setMatrixAt(0, this.m4.makeScale(0, 0, 0));
        l.mesh.instanceMatrix.needsUpdate = true;
      }
      if (this.streaks) this.streaks.mesh.visible = false;
      if (this.shadows) this.shadows.visible = false;
      return;
    }
    const st = this.streaks ??= this.addStreaks(), sh = this.shadows ??= this.addShadows();
    let n = 0;
    sh.count = 0;
    const camera = this.stage.camera;
    for (const b of this.bodies) {
      const { f, marks } = b;
      const l = this.layer(f.type), i = l.mesh.count;
      this.place(b);
      const near = camera && f.riding && !f.pass ? THREE.MathUtils.smoothstep(this.pos.distanceTo(this.eye) / Math.max(1, f.height * f.big / 2), LENS_NEAR, LENS_FAR) : 1;
      const size = Math.max(.001, flingSize(f) * near), frozen = f.t < f.freeze;
      // 맞는 순간: 때린 쪽으로 납작하게 눌린 채 떤다
      const press = frozen ? .34 : .34 * Math.max(0, 1 - (f.t - f.freeze) / .07) - .2 * Math.exp(-(f.t - f.freeze) * 7);
      this.turn.setFromAxisAngle(this.axis.set(f.ax, f.ay, f.az), f.pass ? passTurn(f) : f.angle).multiply(this.face.setFromAxisAngle(FlingBodies.UP, -f.yaw));
      const y = 1 - press - .42 * f.squash, w = 1 / Math.sqrt(Math.max(.3, y));
      this.scl.set(size * w, size * y, size * w).multiply(b.build);
      // 발밑에서 출발하는 높이는 그대로 두고 개체마다 다른 무게중심만 보정한다.
      this.pos.y += (b.build.y - 1) * f.height * size * .5;
      if (frozen) { const a = f.seed * 60 + f.t * 190, r = .07 * f.height * f.big; this.pos.x += Math.sin(a) * r; this.pos.y += Math.sin(a * 1.7) * r * .6; this.pos.z += Math.cos(a) * r; }
      // 몸 가운데를 축으로 돈다(모델의 원점은 발밑)
      const mid = this.axis.set(0, -f.height * .5 * this.scl.y, 0).applyQuaternion(this.turn);
      l.mesh.setMatrixAt(i, this.m4.compose(mid.add(this.pos), this.turn, this.scl));
      // 고양이에게 차인 몸은 부서져 흩어지지 않고 작아지며 사라진다
      const left = f.kind === 'paw' ? 1 : Math.min(1, (f.life - f.t) / (f.life * .36));
      l.look.setXYZW(i, FLING_KINDS.indexOf(f.kind), f.t, left, f.zeal);
      // 얼어붙은 몸은 굳은 채 돌고, 나머지는 팔다리를 허우적거린다
      const stiff = f.kind === 'slice' ? .75 * f.zeal : 0, flail = .5 - .5 * Math.cos((f.t + f.seed) * (f.heavy ? 9 : 17));
      const pose = f.kind === 'shock' && f.t < .4 ? 1 : flail;
      l.move.setXYZW(i, frozen && f.kind !== 'shock' ? 0 : THREE.MathUtils.lerp(pose, .35, stiff), f.cut, f.half, f.seed);
      l.mesh.count = i + 1;
      if (f.half <= 0 && f.h < 14 && !f.pass) {
        const r = f.height * .42 * size * (1 - Math.min(.7, f.h / 16));
        sh.setMatrixAt(sh.count++, this.m4.makeScale(r * b.build.x, 1, r * b.build.z).setPosition(f.x, .06, -f.y));
      }
      // 노드가 없을 때는 가는 속도선 한 가닥뿐이다
      const trails = f.pass || (!f.riding && (f.kind === 'char' || f.kind === 'shock'));
      const wide = f.half < 0 || !trails ? 0 : Math.sqrt(f.height) * (f.kind === 'char' ? .07 + .15 * f.zeal : f.kind === 'shock' ? .025 + .03 * f.zeal : .015 + .025 * f.zeal) * size;
      if (wide > 0 && n < MAX_BODIES) {
        st.marks.array.set(marks, n * MARKS * 3);
        st.style.setXYZW(n++, FLING_KINDS.indexOf(f.kind), wide, Math.min(1, left * 1.4) * THREE.MathUtils.smoothstep(f.t, f.freeze, f.freeze + .08), f.seed);
      }
    }
    for (const l of this.layers.values()) {
      l.mesh.visible = l.mesh.count > 0;
      if (l.mesh.visible) l.mesh.instanceMatrix.needsUpdate = l.look.needsUpdate = l.move.needsUpdate = true;
    }
    st.mesh.visible = n > 0;
    st.mesh.geometry.instanceCount = n;
    st.marks.needsUpdate = st.style.needsUpdate = true;
    sh.visible = sh.count > 0;
    sh.instanceMatrix.needsUpdate = true;
  }

  private layer(type: string): Layer {
    const old = this.layers.get(type);
    if (old) return old;
    const model = flungModel(type), geo = model.geometry.clone();
    geo.computeBoundingBox();
    const tall = Math.max(.1, geo.boundingBox!.max.y);
    const look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const move = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLook', look);
    geo.setAttribute('aMove', move);
    const mesh = new THREE.InstancedMesh(geo, model.materials.map(m => dress(m.clone(), tall)), MAX_BODIES);
    mesh.name = 'flung-' + type;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.stage.origin.add(mesh);
    const l: Layer = { raw: true, mesh, look, move };
    this.layers.set(type, l);
    return l;
  }

  private addStreaks(): ReturnType<typeof makeStreaks> {
    const s = makeStreaks();
    this.stage.origin.add(s.mesh);
    return s;
  }

  private addShadows(): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1c1430, transparent: true, opacity: .36, depthWrite: false, fog: false }), MAX_BODIES);
    m.name = 'fling-shadows';
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    this.stage.origin.add(m);
    return m;
  }
}
