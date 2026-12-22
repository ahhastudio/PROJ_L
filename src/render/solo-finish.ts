// 혼자 쏜 공격이 다한 자리의 마무리(1초 안). 직업마다 윤곽만 보아도 갈린다.
// 검사: 엇갈린 큰 참격이 허공을 가르고 얼음 기둥이 땅을 뚫고 솟았다가 깨진다. 궁수: 하늘에서 벼락이 화살 위로 꽂히고 땅으로 번개가 기어간다.
// 마법사: 불꽃의 꽃잎과 둥근 폭발이 부풀었다가 먹구름으로 식는다. 노드로 자란 만큼 크고 촘촘하며, 신수가 깃들었으면 신수가 그 자리에서 마지막으로 뛰쳐나온다.
import * as THREE from 'three';
import { FINISH_SECONDS, clamp01, ease } from '../solo-cinema';
import { SEED, zealOf, type ShotGrowth } from '../shot-growth';
import type { ClassId, SpiritLevels } from '../sim/types';
import { BeastPack } from './beasts';
import { simToWorld, yawOf, type Stage } from './scene';
import { flatMaterial, strips } from './shot-bodies';
import { CLASS_COLORS, fxMesh, paintFx } from './solo-launch';
import { SPIRIT_COLORS } from './spirit-fusion';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, uniforms } from './toon-fx';

type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
type Kind = 'sword' | 'archer' | 'mage';
const KINDS: readonly Kind[] = ['sword', 'archer', 'mage'];

const own = (): Record<string, THREE.IUniform> => ({ uForce: { value: 0 }, uReach: { value: 0 }, uStage: { value: 0 }, uSpirit: { value: 0 }, uT: { value: 0 }, uSeed: { value: 0 }, uVigor: { value: 0 } });
const HEAD = 'uniform float uT, uSeed, uVigor;';
const ZIG = /* glsl */ `
float zig(float t, float n, float seed) { float i = floor(t * n); return mix(h31(vec3(i, seed, 2.7)), h31(vec3(i + 1., seed, 2.7)), fract(t * n)) * 2. - 1.; }
vec3 across(vec3 at, vec3 d) { vec3 eye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - at; return normalize(cross(d, eye) + vec3(1e-5, 0., 0.)); }`;

/** 땅을 훑는 고리와 튀어 오르는 조각: 세 직업이 함께 쓴다. */
const DUST = 22;
const makeWave = (): Mesh => fxMesh(strips(3 + DUST, 56), flatMaterial(CLASS_COLORS.sword, own(), /* glsl */ `
  float t = uv.x, v = uv.y, e = v * 2. - 1.;
  if (id < 2.5) {
    float k = clamp((uT - .03 - id * .07) / .62, 0., 1.), a = t * 6.2832, rough = n3(vec3(cos(a) * 2.6, sin(a) * 2.6, uSeed + id * 5.));
    vOn = id < .5 ? mix(.45, 1., uVigor) : id < 1.5 ? ramp(.25, .6, uVigor) : ramp(.2, .5, max(uReach, uSpirit));
    float rad = .15 + (1.25 + .28 * id) * (1. - pow(1. - k, 3.)), w = (.34 - .06 * id) * pow(1. - k, .8) * (.35 + .9 * rough) * vOn * step(.001, k);
    q = vec3(cos(a) * (rad - v * w), .02 + v * w * .5, sin(a) * (rad - v * w));
  } else {
    float r = h31(vec3(id, uSeed, 3.)), r2 = h31(vec3(id, uSeed, 6.)), k = clamp((uT - .02 - .05 * r) / (.55 + .3 * r2), 0., 1.), a = id * 2.4 + uSeed;
    vOn = step(id, mix(7., 12., uVigor) + 14. * max(uForce, uSpirit));
    float far = (.5 + 1.15 * r) * (1. - pow(1. - k, 2.2)), up = (.55 + 1.1 * r2) * k * (1. - k) * 2.6;
    vec3 c = vec3(cos(a) * far, up, sin(a) * far), d = normalize(vec3(cos(a) * .7, 1.2 - 2.4 * k, sin(a) * .7));
    float size = (.05 + .06 * r2) * (1. - k * k) * vOn * step(.001, k);
    q = c + d * (t - .5) * size * 3.4; q += across(q, d) * e * size * (1. - abs(t * 2. - 1.));
  }`, /* glsl */ `
  float e = vId < 2.5 ? vUv.y : abs(vUv.y * 2. - 1.); vec3 col = mix(uHot, uWarm, soft(.34, e)); col = mix(col, uDeep, soft(.68, e)); col = mix(col, uInk, soft(.9, e));
  gl_FragColor = vec4(col, 1.);`, HEAD, ZIG), 6);

const STROKES: Record<Kind, { count: number; along: number; vertex: string; fragment: string }> = {
  // 허공을 가르는 참격: 처음에는 가는 한 획, 자라면 엇갈린 둘에서 넷, 백호가 깃들면 나란한 발톱 자국
  sword: { count: 5, along: 40, vertex: /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1.; bool claw = uSpirit > .01;
  vOn = claw ? step(id, 2.5 + 2. * step(.7, uSpirit)) : id < .5 ? 1. : id < 1.5 ? ramp(.2, .45, uVigor) : ramp(.3 + .25 * (id - 2.), .45 + .25 * (id - 2.), max(uForce, uReach));
  float late = claw ? id * .018 : id * .055, head = 1. - pow(1. - clamp((uT - late) / .12, 0., 1.), 3.), gone = smoothstep(.2 + late, .52 + late, uT);
  float lean = claw ? .95 : id < .5 ? .5 : id < 1.5 ? -.62 : id < 2.5 ? 1.35 : -.12, u = t * 2. - 1.;
  float len = claw ? 1.55 - .16 * abs(id - 1.) : 1.75 - .16 * id; vec2 d = vec2(cos(lean), sin(lean)), n = vec2(-d.y, d.x);
  float s = (min(t, head) * 2. - 1.), bow = .3 * (1. - s * s) * (claw ? 1. : id < .5 || id > 2.5 ? 1. : -1.);
  float w = (claw ? .15 : (.19 - .02 * id) * mix(.55, 1., uVigor)) * (1. + .5 * uForce) * pow(max(0., 1. - s * s), .55) * (1. - gone) * vOn * step(.001, head);
  vec2 p = d * s * len + n * (bow + (claw ? (id - 1. - step(3.5, id) * 4. + step(2.5, id) * 1.) * .44 : 0.) + e * w);
  q = vec3(p.x, 1.05 + p.y * .9, .1 - .05 * id);`, fragment: /* glsl */ `
  float e = abs(vUv.y * 2. - 1.); vec3 col = mix(uHot, uWarm, soft(.5, e)); col = mix(col, uDeep, soft(.74, e)); col = mix(col, uInk, soft(.9, e)); gl_FragColor = vec4(col, 1.);` },
  // 벼락 기둥 하나와 곁가지, 땅을 기는 번개: 처음에는 가는 한 줄기
  archer: { count: 18, along: 42, vertex: /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1., beat = floor(uT * 22.), live = 1. - smoothstep(.42, .62, uT), strike = clamp(uT / .055, 0., 1.);
  if (id < 5.5) {
    // 하늘에서 내리꽂힌다. 곁가지는 기둥에서 비스듬히 갈라진다
    float tall = mix(3.4, 5.2, uVigor), y = 1. - t * strike;
    float amp = id < .5 ? .3 : .42, seed = uSeed + beat * 1.7;
    vOn = id < .5 ? 1. : ramp(.08 + .15 * (id - 1.), .2 + .15 * (id - 1.), max(uForce, uSpirit));
    vec3 trunk = vec3(.3 * zig(y, 9., seed) * smoothstep(0., .08, y), y * tall, 0.);
    if (id < .5) { q = trunk; float w = (mix(.1, .24, uVigor) + .12 * uForce) * (.75 + .25 * sin(uT * 90.)) * (1. - .45 * y) * live; q += across(q, vec3(0., 1., 0.)) * e * w; }
    else {
      float from = .28 + .14 * id, a = id * 2.4 + seed; vec3 root = vec3(.3 * zig(from, 9., seed), from * tall, 0.), d = normalize(vec3(cos(a), -.75, sin(a) * .5));
      float len = (1.2 + .7 * h31(vec3(id, seed, 1.))) * strike; q = root + d * t * len; q.x += .24 * zig(t, 6., id + seed) * smoothstep(0., .2, t);
      q += across(q, d) * e * .075 * (1. - t) * live * vOn;
    }
  } else {
    float n = id - 6., a = n * .5236 + .2 * zig(.3, 1., n + uSeed), run = 1. - pow(1. - clamp((uT - .04) / .3, 0., 1.), 3.), len = mix(.6, 1., uVigor) * (1. + .9 * h31(vec3(n, uSeed, 4.)) + .5 * uReach) * run;
    vOn = step(n, mix(2.5, 6.5, uVigor) + 5. * max(uForce, uSpirit)); vec3 d = vec3(cos(a), 0., sin(a)), side2 = vec3(-d.z, 0., d.x);
    q = d * t * len + side2 * .2 * zig(t, 7., n * 3. + uSeed + beat) * smoothstep(0., .15, t); q.y = .04;
    q += side2 * e * (.075 + .04 * uForce) * (1. - t) * (1. - smoothstep(.45, .85, uT)) * vOn;
  }`, fragment: /* glsl */ `
  float e = abs(vUv.y * 2. - 1.); vec3 col = mix(vec3(1.), uHot, soft(.3, e)); col = mix(col, uWarm, soft(.46, e)); col = mix(col, uDeep, soft(.74, e)); col = mix(col, uInk, soft(.92, e) * step(5.5, vId)); gl_FragColor = vec4(col, 1.);` },
  // 사방으로 휘어 뻗는 불꽃의 꽃잎
  mage: { count: 20, along: 24, vertex: /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1., r = h31(vec3(id, uSeed, 3.)), r2 = h31(vec3(id, uSeed, 8.));
  vOn = step(id, mix(5., 11., uVigor) + 9. * max(uForce, uSpirit));
  float k = clamp((uT - .05 * r) / .7, 0., 1.), grow = 1. - pow(1. - k, 3.4), a = id * 2.4 + uSeed;
  vec3 d = normalize(vec3(cos(a), .35 + 1.1 * r2, sin(a) * .8)), side2 = normalize(vec3(-sin(a), .3, cos(a)));
  float from = .5 * grow + .8 * k * k, len = (1.25 + .95 * r + .3 * uReach) * grow;
  q = d * (from + len * t) + side2 * .5 * t * t * (r2 - .3) + vec3(0., .25 + .4 * k * t, 0.);
  float w = (.36 + .16 * r) * pow(max(0., 1. - t), .75) * smoothstep(0., .2, t) * (1. - smoothstep(.3, .85, k)) * vOn;
  q += across(q, d) * e * w;`, fragment: /* glsl */ `
  float e = abs(vUv.y * 2. - 1.), n = n3(vec3(vUv.x * 5. - uTime * 6., vUv.y * 3., vId)), k = e * .7 + vUv.x * .55 + (n - .5) * .35 + uT * .3;
  vec3 col = mix(uHot, uWarm, soft(.4, k)); col = mix(col, uDeep, soft(.72, k)); col = mix(col, uInk, soft(1., k)); gl_FragColor = vec4(col, 1.);` },
};

/** 뭉게뭉게 부푸는 불구름: 덩이마다 조금씩 늦게 터져 흰 심에서 주황, 진홍, 먹구름으로 식고 하나씩 오그라들며 걷힌다. 깊이를 남겨 잉크선이 둘린다. */
const PUFFS: readonly (readonly [number, number, number, number])[] = [
  [0, .62, 0, .66],
  ...[0, 1, 2, 3, 4, 5, 6].map((i) => [Math.cos(i * .898 + .3) * .72, .3 + .07 * (i % 3), Math.sin(i * .898 + .3) * .62, .4 + .05 * (i % 2)] as const),
  ...[0, 1, 2, 3, 4].map((i) => [Math.cos(i * 1.257 + .9) * .52, .92 + .08 * (i % 2), Math.sin(i * 1.257 + .9) * .45, .4 - .04 * (i % 2)] as const),
  [.06, 1.32, -.05, .36],
];
function makeCloud(): Mesh {
  const unit = new THREE.IcosahedronGeometry(1, 5).getAttribute('position'), n = unit.count;
  const pos = new Float32Array(PUFFS.length * n * 3), mid = new Float32Array(pos.length), who = new Float32Array(PUFFS.length * n * 2);
  PUFFS.forEach(([x, y, z, r], i) => {
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      pos.set([unit.getX(j), unit.getY(j), unit.getZ(j)], k * 3); mid.set([x, y, z], k * 3); who.set([i, r], k * 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mid, 3));   // 덩이의 가운데
  g.setAttribute('uv', new THREE.BufferAttribute(who, 2));       // 덩이 번호, 반지름
  const m = new THREE.ShaderMaterial({
    uniforms: uniforms(CLASS_COLORS.mage, own()),
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uT, uSeed;
varying float vHeat, vHide;
void main() {
  float id = uv.x, r = h31(vec3(id, uSeed, 4.)), late = id < .5 ? 0. : .02 + .11 * r, k = clamp((uT - late) / .26, 0., 1.);
  float pop = 1. - pow(1. - k, 3.), fade = smoothstep(.5 + .16 * r, .8 + .18 * r, uT);
  vec3 n = normalize(position), c = normal * (.34 + .66 * pop) * (1. + .3 * uT);
  c.y += .5 * uT * uT + .22 * fade;
  // 덩이의 살결: 굵은 뭉치가 겹친 구름의 가장자리
  float lump = .72 + .34 * n3(n * 2.1 + vec3(id * 3.1, uSeed - uT * 1.5, id)) + .17 * n3(n * 5.2 + vec3(uSeed, id * 1.7, uT * 2.));
  vec3 q = c + n * uv.y * lump * pop * (1. + .22 * uT) * (1. - fade);
  vP = n; vUv = uv; vN = normalize(normalMatrix * n);
  // 속은 뜨겁고 바깥을 보는 살은 먼저 식는다
  float outward = dot(n, normalize(normal - vec3(0., .55, 0.) + vec3(0., .001, 0.)));
  vHeat = 1.5 - uT * 2.75 - .34 * outward - .3 * n.y + .22 * (r - .5) + (id < .5 ? .25 : 0.);
  vHide = step(.999, fade);
  vec4 mv = modelViewMatrix * vec4(q, 1.); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uT, uSeed;
varying float vHeat, vHide;
void main() {
  if (vHide > .5) discard;
  float face = dot(normalize(vN), normalize(vV)), heat = vHeat + .2 * (n3(vP * 3.4 + vec3(vUv.x * 5., uSeed - uT * 4., 0.)) - .5), sun = vP.y * .75 + face * .45;
  vec3 smoke = sun > .8 ? vec3(.7, .58, .6) : sun > .34 ? vec3(.44, .33, .41) : vec3(.25, .16, .27);
  vec3 col = heat > 1. ? vec3(1.) : heat > .78 ? uHot : heat > .48 ? uWarm : heat > .2 ? uDeep : heat > .08 ? uInk : smoke;
  // 덩이마다 가장자리에 짙은 선이 둘려 뭉게구름의 겹이 갈린다
  if (face < .3 && heat < 1.) col = heat > .48 ? uDeep : uInk;
  gl_FragColor = vec4(col, 1.);
  ${FRAG_TAIL}`,
  });
  return fxMesh(g, m, 0);
}

/** 땅을 뚫고 솟는 얼음 기둥 묶음. 정점마다 기둥 번호를 달고 한 번에 그린다. 앞쪽(-z)으로 부채처럼 번진다. */
const SPIKES = 26;
function makeSpikes(): Mesh {
  const pos: number[] = [], id: number[] = [], face: number[] = [], sides = 5;
  const put = (x: number, y: number, z: number, i: number, f: number) => { pos.push(x, y, z); id.push(i); face.push(f); };
  for (let i = 0; i < SPIKES; i++) for (let j = 0; j < sides; j++) {
    const a = j / sides * Math.PI * 2, b = (j + 1) / sides * Math.PI * 2, ax = Math.cos(a), az = Math.sin(a), bx = Math.cos(b), bz = Math.sin(b), f = j / (sides - 1), mid = .62;
    // 밑동에서 어깨까지 각진 기둥, 어깨에서 끝까지 뾰족한 촉
    put(ax * .8, 0, az * .8, i, f); put(bx, mid, bz, i, f); put(bx * .8, 0, bz * .8, i, f);
    put(ax * .8, 0, az * .8, i, f); put(ax, mid, az, i, f); put(bx, mid, bz, i, f);
    put(ax, mid, az, i, f); put(0, 1, 0, i, f); put(bx, mid, bz, i, f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(id.flatMap((v, i) => [v, face[i]]), 2));
  const m = new THREE.ShaderMaterial({
    uniforms: uniforms(CLASS_COLORS.sword, own()), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uT, uSeed, uForce, uReach, uSpirit, uVigor;
void main() {
  float id = uv.x, r = h31(vec3(id, uSeed, 1.)), r2 = h31(vec3(id, uSeed, 2.)), k = id / ${SPIKES}.;
  float on = step(id, mix(2.5, 9., uVigor) + 17. * max(uReach, uSpirit)), a = id * 2.39996, far = sqrt(k) * 1.15;
  vec2 at = vec2(cos(a) * far * (1. + .5 * uReach), sin(a) * far * .8 - .25 * far);
  float born = .05 + .16 * far * .8, up = clamp((uT - born) / .09, 0., 1.), rise = 1. - pow(1. - up, 3.); rise *= 1. + .16 * sin(up * 3.14159);
  float sink = smoothstep(.56 + .08 * r, .84 + .08 * r, uT), tall = (.65 + .8 * r) * (1.25 - .55 * far) * (.8 + .5 * uForce) * on, wide = (.11 + .07 * r2) * (1. + .3 * uForce) * on;
  vec3 q = position * vec3(wide, tall * rise * (1. - sink), wide);
  vec2 lean = normalize(at + vec2(1e-4)) * (.25 + .5 * far) * q.y * .75; q.xz += lean + at;
  vP = position; vUv = uv; vN = vec3(0., 1., 0.); vV = vN;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.);
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uT, uSeed;
void main() {
  float f = vUv.y, y = vP.y, break1 = n3(vec3(vP.x * 5., y * 7., vUv.x * 3. + uSeed));
  if (break1 < (uT - .58) * 2.6) discard;
  vec3 col = f < .22 ? uHot : f < .45 ? uWarm : f < .7 ? mix(uWarm, uDeep, .55) : f < .9 ? uDeep : mix(uDeep, uInk, .45);
  if (y > .62) col = mix(col, uHot, .45);
  if (y < .1) col = mix(col, uInk, .5);
  // 솟는 순간에는 속에서 빛난다
  col = mix(col, uHot, .75 * exp(-uT * 7.));
  gl_FragColor = vec4(col, 1.);
  ${FRAG_TAIL}`,
  });
  return fxMesh(g, m, 0);
}

/** 터지는 첫 순간의 섬광: 카메라를 보는 뾰족한 별. */
const makeFlash = (): Mesh => {
  const m = flatMaterial(CLASS_COLORS.sword, own(), 'q = position;', /* glsl */ `
  vec2 p = vUv * 2. - 1.; float r = length(p), a = atan(p.y, p.x), n = 9., l = a / 6.28319 * n + uSeed, spike = pow(abs(fract(l) * 2. - 1.), 2.6) * mix(.45, 1., h31(vec3(floor(l), uSeed, 1.)));
  float k = clamp(uT / .2, 0., 1.), edge = (.26 + .74 * spike) * (1. - k * k); if (r > edge) discard;
  float d = r / max(.001, edge); vec3 col = mix(vec3(1.), uHot, soft(.5, d)); col = mix(col, uWarm, soft(.78, d)); gl_FragColor = vec4(col, 1.);`, HEAD);
  const mesh = fxMesh(new THREE.PlaneGeometry(2, 2), m, 9);
  mesh.onBeforeRender = (_r, _s, camera): void => {
    // 부모는 방위로만 돌아 있다: 그만큼 되돌리고 카메라를 본다
    mesh.quaternion.setFromAxisAngle(UP, -mesh.parent!.rotation.y).multiply(camera.quaternion);
    mesh.updateMatrix(); mesh.matrixWorld.multiplyMatrices(mesh.parent!.matrixWorld, mesh.matrix);
    mesh.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
  };
  return mesh;
};
const UP = new THREE.Vector3(0, 1, 0);

/** 마무리의 반지름(m). k: 카메라가 물러난 배율(추적 거리 / 13). 노드가 없으면 작게 시작한다. */
export const finishSize = (cls: ClassId, g: ShotGrowth, spirit: number, k: number): number =>
  k * (2.7 + .75 * g.reach + .45 * g.force + .25 * spirit - (1 - zealOf(cls, g, spirit)));

export class SoloFinish {
  private readonly group = new THREE.Group();
  private readonly wave = makeWave();
  private readonly flash = makeFlash();
  private readonly strokes = Object.fromEntries(KINDS.map((c) => [c, fxMesh(strips(STROKES[c].count, STROKES[c].along, 2), flatMaterial(CLASS_COLORS[c], own(), STROKES[c].vertex, STROKES[c].fragment, HEAD, ZIG), 7)])) as Record<Kind, Mesh>;
  private readonly spikes = makeSpikes();
  private readonly cloud = makeCloud();
  private readonly pack = new BeastPack();
  private readonly all: Mesh[];
  private kind: Kind | null = null;
  private open = false;
  private t = Infinity;
  private size = 1;
  private lift = 0;
  private level = 1;
  private zeal = 1;
  private wx = 0; private wy = 0;

  constructor(stage: Stage) {
    this.all = [this.wave, this.flash, ...Object.values(this.strokes), this.spikes, this.cloud];
    this.group.add(...this.all, this.pack.group);
    this.group.visible = false;
    stage.origin.add(this.group);
  }

  get active(): boolean { return this.t < FINISH_SECONDS; }
  /** 막 시작한 마무리가 불구름으로 이 자리를 덮는가(마법사만). */
  covers(wx: number, wy: number): boolean { return this.kind === 'mage' && this.t < .3 && Math.hypot(wx - this.wx, wy - this.wy) < this.size * 1.5; }
  get parts(): THREE.Object3D[] { return [this.group, ...this.all]; }

  /** h: 기술이 다한 높이. 땅에서 멀면 땅의 고리와 얼음 기둥은 그리지 않는다. */
  begin(cls: ClassId, wx: number, wy: number, h: number, bearing: number, k: number, growth: ShotGrowth = SEED, levels?: SpiritLevels): void {
    const kind: Kind = cls === 'priest' ? 'mage' : cls;
    this.kind = kind; this.t = 0; this.wx = wx; this.wy = wy;
    this.open = !!levels?.[cls] && this.pack.ready;
    this.level = levels?.[cls] ?? 1;
    if (this.open) this.pack.setMembers([cls], [cls], levels);
    const spirit = this.open ? this.level / 5 : 0, seed = Math.random() * 50;
    // 불구름은 속까지 찬 덩어리라 같은 크기라도 화면을 더 덮는다
    this.size = finishSize(kind, growth, spirit, k) * (kind === 'mage' ? .82 : 1);
    this.zeal = zealOf(kind, growth, spirit);
    this.lift = h > this.size * 1.6 ? h : 0;
    simToWorld(wx, wy, this.group.position, this.lift);
    this.group.rotation.y = yawOf(bearing);
    this.group.scale.setScalar(this.size);
    for (const m of this.all) {
      const u = m.material.uniforms;
      u.uForce.value = growth.force; u.uReach.value = growth.reach; u.uStage.value = growth.stage; u.uSpirit.value = spirit; u.uSeed.value = seed; u.uVigor.value = this.zeal;
      paintFx(m.material, this.open ? SPIRIT_COLORS[cls] : CLASS_COLORS[cls]);
    }
    this.group.visible = true;
    this.draw(0);
  }

  update(dt: number, clock: number): void {
    if (!this.kind) return;
    this.t += dt;
    if (!this.active) { this.reset(); return; }
    this.draw(clock);
  }

  private draw(clock: number): void {
    const u = clamp01(this.t / FINISH_SECONDS), kind = this.kind!, ground = !this.lift;
    for (const m of this.all) m.material.uniforms.uT.value = u;
    this.wave.visible = ground;
    this.flash.visible = u < .2;
    this.flash.position.y = ground ? .55 : 0;
    this.flash.scale.setScalar((kind === 'mage' ? 1.2 : 1) * (1 + .6 * this.zeal));
    for (const c of KINDS) this.strokes[c].visible = c === kind;
    this.spikes.visible = kind === 'sword' && ground;
    this.cloud.visible = kind === 'mage';
    if (kind === 'mage') this.cloud.position.y = ground ? 0 : -.6;
    const pack = this.pack.group;
    pack.visible = this.open && u > .02 && u < .97;
    if (!pack.visible) return;
    // 깃들었던 신수가 폭심에서 마지막으로 뛰쳐나와 커지며 빛으로 흩어진다
    const go = 1 - (1 - ease(0, .62, u)) ** 1.6, s = (.3 + .06 * this.level / 5) / (.39 + .61 * (this.level - 1) / 4) ** .7 * (.7 + .75 * go);
    pack.scale.setScalar(s);
    if (kind === 'archer') { pack.position.set(Math.sin(u * 9) * .16, .35 + 2.2 * go, -.1); pack.rotation.set(1.25, 0, u * 5); }
    else if (kind === 'mage') { pack.scale.multiplyScalar(.66); pack.position.set(0, .55 + 1.15 * go, .25); pack.rotation.set(.95 - .2 * go, 0, 0); }
    else { pack.position.set(0, .1 + .75 * Math.sin(Math.PI * Math.min(1, go * .8)), -1.5 * go); pack.rotation.set(.35 * (1 - go * 1.4), 0, 0); }
    this.pack.flank(clock, 1, u, 1, 1 - u, 1.6, ease(.42, .95, u));
  }

  reset(): void {
    this.kind = null; this.t = Infinity;
    this.group.visible = this.pack.group.visible = false;
    for (const m of this.all) m.visible = false;
  }
}
