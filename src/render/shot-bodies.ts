// 혼자 쏘는 공격의 비행 모양: 검사의 초승달 검기, 궁수의 빛 화살, 마법사의 불덩이.
// 처음에는 깨끗한 한 획이고, 노드를 찍은 만큼(shot-growth.ts) 두께·겹·곁가지·꼬리가 이어서 자란다. 앞은 -z, 원점이 기술의 자리다.
// 직업마다 그리기 한두 번: 띠마다 번호(position.z)를 달아 셰이더에서 자리를 정한다.
import * as THREE from 'three';
import type { ShotGrowth } from '../shot-growth';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, uniforms, type FxColors } from './toon-fx';

export const ICE: FxColors = { hot: 0xffffff, warm: 0x5fdcff, deep: 0x1f6cf0, ink: 0x0d1550 };
export const VOLT: FxColors = { hot: 0xffffff, warm: 0x62f0ff, deep: 0x2450ff, ink: 0x120a58 };
export const BLAZE: FxColors = { hot: 0xfff7c4, warm: 0xffb02a, deep: 0xf0431a, ink: 0x5a0d22 };

export interface GrowthUniforms { uForce: THREE.IUniform<number>; uReach: THREE.IUniform<number>; uStage: THREE.IUniform<number>; uSpirit: THREE.IUniform<number>; [key: string]: THREE.IUniform }

export function growthUniforms(): GrowthUniforms {
  return { uForce: { value: 0 }, uReach: { value: 0 }, uStage: { value: 0 }, uSpirit: { value: 0 } };
}

/** 신수가 합류하기 전까지 spirit은 0으로 두고, 합류하면 그 성장만큼 올린다. */
export function applyGrowth(u: GrowthUniforms, g: ShotGrowth, spirit = 0): void {
  u.uForce.value = g.force; u.uReach.value = g.reach; u.uStage.value = g.stage; u.uSpirit.value = spirit;
}

/** 번호를 단 띠: position.z가 번호, uv.x가 길이 방향, uv.y가 폭 방향. */
export function strips(count: number, along: number, across = 1): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], row = across + 1;
  for (let id = 0; id < count; id++) {
    for (let i = 0; i <= along; i++) {
      const at = pos.length / 3;
      for (let j = 0; j <= across; j++) { pos.push(0, 0, id); uv.push(i / along, j / across); }
      if (i) for (let j = 0; j < across; j++) { const a = at - row + j, b = at + j; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const COMMON = /* glsl */ `
uniform float uForce, uReach, uStage, uSpirit;
varying float vId, vOn;
float ramp(float a, float b, float v) { return clamp((v - a) / (b - a), 0., 1.); }
// shot-growth.ts의 vigor와 같은 셈
float vigor() { return clamp(max(.45 * uForce + .55 * uReach + .1 * uStage, step(.001, uSpirit) * (.8 + .2 * uSpirit)), 0., 1.); }`;
/** 번개·금의 꺾인 획: 마디마다 다른 쪽으로 튄다. */
const ZIG = /* glsl */ `
float zig(float t, float n, float seed) { float i = floor(t * n); return mix(h31(vec3(i, seed, 2.7)), h31(vec3(i + 1., seed, 2.7)), fract(t * n)) * 2. - 1.; }`;
/** 번지지 않는 셀 경계 */
const SOFT = /* glsl */ `
float soft(float edge, float v) { float w = fwidth(v) * .75 + 1e-4; return smoothstep(edge - w, edge + w, v); }`;

export function flatMaterial(c: FxColors, u: Record<string, THREE.IUniform>, vertex: string, fragment: string, extra = '', vertexOnly = ''): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: uniforms(c, u), side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uTime, uEnergy;
${COMMON}
${extra}
${vertexOnly}
void main() {
  vId = position.z; vOn = 1.;
  float id = position.z, side = mod(id, 2.) * 2. - 1.;
  vec3 q = vec3(0.);
  ${vertex}
  ${VERT_TAIL.replace('vN = normalize(normalMatrix * normal);', 'vN = vec3(0., 1., 0.);')}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
${COMMON}
${SOFT}
${extra}
void main() {
  if (vOn < .01) discard;
  ${fragment}
  ${FRAG_TAIL}`,
  });
  m.forceSinglePass = true;
  return m;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = order;
  m.frustumCulled = false;
  return m;
}

// ── 검사: 초승달 검기 ─────────────────────────────────────────────

/** 겹치는 초승달의 수: 본체, 엇갈리는 쌍둥이(5레벨), 뒤따르는 잔상 넷, 백호의 발톱 둘, 눕혀 날 때 땅에 지는 그림자. */
const BLADES = 9;
/** 뿔 끝에서 흐르는 자락(양쪽 셋씩)과 날 뒤로 튀는 조각. */
const WISPS = 6, SHARDS = 18, CRACKS = 7;

/**
 * 날의 뼈대. u -1..1: 왼쪽 뿔에서 오른쪽 뿔. arc는 (옆, 뒤로 휜 거리), 너비 1, 깊이 1.
 * spine은 그 활을 세운 자리: 가운데가 솟고 양쪽 뿔이 똑같이 땅으로 내려오며 뒤로 처진다. lean은 한쪽으로 기울이는 정도.
 */
const ARC = /* glsl */ `
uniform vec4 uSlash;
float vClaw(float s) { return clamp(s * 5., 0., 1.); }
vec2 arc(float u) { float a = u * 1.36; return vec2(sin(a) / sin(1.36), (1. - cos(a)) / (1. - cos(1.36))); }
vec3 spine(float u, float lean) { vec2 p = arc(u); return vec3(p.x, .05 + 1. - p.y + lean * u, p.y * .62); }`;
/**
 * 비껴 베기(카메라가 등 뒤에 머무는 마당): 왼쪽 아래에서 오른쪽 위로 기운 초승달이 앞으로 파고든다.
 * 낮은 등 뒤 카메라에서는 바닥에 눕힌 활도 세운 활과 똑같이 ∩로 보인다. 한쪽 뿔을 들어 올려야 문틀로 보이지 않는다.
 * uSlash = 날이 뿔보다 앞서는 거리(m), 오른쪽 뿔이 올라가는 높이(m), 날의 배가 위로 솟는 높이(m), 칼이 지나간 몫 0..1. 첫 값이 0이면 세운 채다.
 */
const SLASH = /* glsl */ `
vec3 slash(vec3 q) {
  if (uSlash.x <= 0.) return q;
  float wide = length(modelMatrix[0].xyz), tall = length(modelMatrix[1].xyz), deep = length(modelMatrix[2].xyz);
  float a = min(1., abs(q.x)), back = 1. - q.y + .6 * a * (1. - a), up = (q.y - .5) * uSlash.z, tilt = uSlash.y / wide, c = inversesqrt(1. + tilt * tilt);
  // 폭은 베는 폭 그대로 두고 높이만 기울인다. 아래쪽 뿔은 땅을 스친다. 늦게 그어진 오른쪽이 조금 뒤에 있다
  float h = .12 + uSlash.y * (1. + q.x) + (up + .5 * uSlash.z) * c;
  return vec3(q.x - up * tilt * c / wide, (max(.05, h) - modelMatrix[3].y) / tall, q.z + (back * uSlash.x + .16 * uSlash.x * q.x) / deep);
}`;

/**
 * 초승달 검기. group의 배율은 (반폭, 높이, 깊이)다: 너비는 판정 폭 그대로, 깊이는 폭을 따라 커져 넓어져도 초승달로 읽힌다.
 * 처음에는 매끈하고 가는 활 하나이고, 공격력이 오를수록 두꺼워지며 안쪽이 불길처럼 찢어진다.
 */
export function makeCrescent(u: GrowthUniforms, slash: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4(0, 0, 0, 1) }): { blades: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; wisps: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> } {
  const own = { ...u, uSlash: slash }, geo = strips(BLADES, 56, 4), order = Array.from(geo.index!.array), one = order.length / BLADES;
  geo.setIndex([...order.slice(-one), ...order.slice(0, -one)]);   // 그림자(마지막 번호)를 먼저 그려 날 위에 덮이지 않게
  const blades = mesh(geo, flatMaterial(ICE, own, /* glsl */ `
  float s = uv.x * 2. - 1., v = uv.y, a = abs(s);
  // 0 본체, 1 쌍둥이, 2~5 잔상(공격력이 오를수록 하나씩 는다)
  float echo = max(0., id - 1.);
  bool claw = id > 5.5 && id < 7.5, shade = id > 7.5;
  vOn = shade ? step(.001, uSlash.x) : claw ? ramp(0., .2, uSpirit) : id < .5 ? 1. : id < 1.5 ? step(.5, uStage) : ramp(.1 + .19 * (echo - 1.), .24 + .19 * (echo - 1.), uForce);
  float shrink = claw ? (id < 6.5 ? .86 : .9) : id < .5 || shade ? 1. : id < 1.5 ? .97 : 1. - .05 * echo;
  // 쌍둥이(5레벨)는 본체와 반대로 기울어 엇갈린다
  bool twin = id > .5 && id < 1.5;
  vec3 p = spine(s * (claw || shade ? 1. : 1. - .012 * echo), twin ? .28 : id < .5 && uStage > .5 ? -.16 : 0.);
  // 가운데가 가장 두껍고 두 뿔은 똑같이 뾰족하게 빠진다
  float body = pow(max(0., 1. - a * a), .7), grow = mix(.4, .86, ramp(0., .8, uForce)) * (1. - .3 * vClaw(uSpirit));
  if (uSlash.x > 0.) grow = min(min(1., grow * 1.3), 4.6 / uSlash.x);   // 비껴 보이므로 날의 폭을 넓혀 몸이 보이게(4.6m까지)
  float thick = (claw ? grow * (.72 + .2 * uSpirit) * vOn : id < 1.5 || shade ? grow : .09 * vOn) * body * (1. + .03 * sin(uTime * 23. + id * 2.1));
  q = vec3(p.x * shrink * (1. - .16 * v * thick), p.y - v * thick, p.z + v * thick * .45);
  if (claw) {
    // 백호의 발톱: 같은 결로 나란히 할퀴는 두 획이 본체의 위와 아래에 선다
    float d = id < 6.5 ? 1. : -1.;
    q.y += d * (.5 + .16 * uSpirit); q.x += d * .07; q.z += d > 0. ? -.34 : .42;
  } else if (twin) { q.y += .12; q.z -= .12; }
  else if (id > 1.5 && !shade) { q.z += .3 + .34 * echo * (1. + uForce); q.y = q.y * (1. - .1 * echo) - .05; }
  q = slash(q);
  q.y = shade ? (.06 - modelMatrix[3].y) / length(modelMatrix[1].xyz) : uSlash.x > 0. ? q.y : max(q.y, .01);`, /* glsl */ `
  float s = vUv.x * 2. - 1., v = vUv.y, a = abs(s), echo = max(0., vId - 1.);
  if (vUv.x > uSlash.w) discard;   // 칼이 지나간 데까지만
  if (vId > 7.5) gl_FragColor = vec4(uInk, .42);
  else if (vId > 1.5 && vId < 5.5) {
    // 잔상: 가는 한 획이 끊기며 뒤처진다
    float dash = n3(vec3(s * 5. + 9., vId * 3.7, floor(uTime * 14.)));
    float rim = abs(v - .5) * 2.;
    float taper = (1. - a * 1.03) * 2.6; taper = min(1., taper) * smoothstep(.8, .55, dash);
    if (rim > taper || a > .97 - .1 * echo) discard;
    vec3 col = mix(uHot, uWarm, soft(.45 * taper, rim)); col = mix(col, uDeep, soft(.75 * taper, rim));
    gl_FragColor = vec4(col, .95 * vOn * (.3 + .7 * uEnergy));
  } else {
    // 안쪽은 바깥으로 흐르며 찢어지는 획: 길이가 제각각이고, 색의 경계도 같은 결로 갈라진다
    float n = mix(4.5, 9., uForce), sd = sign(s) + vId * 7.;
    float l1 = a * n - uTime * 5.5, r1 = h31(vec3(floor(l1), sd, 3.)), lick = pow(1. - fract(l1), 1.35) * mix(.3, 1., r1);
    float l2 = a * n * 2.3 - uTime * 8.2 + 3.7, r2 = h31(vec3(floor(l2), sd, 9.)), fine = pow(1. - fract(l2), 1.6) * mix(.2, 1., r2);
    float torn = ramp(.12, .5, max(uForce, uSpirit));
    lick = mix(.5, lick, torn); fine = mix(.4, fine, torn);
    float edge = mix(1., .46 + .54 * max(lick, fine * .62), smoothstep(0., .12, 1. - a) * torn);
    if (v > edge) discard;
    float core = mix(.34, .36, uForce) * (.72 + .75 * fine), mid = core + (.16 + .2 * lick), low = mid + .12 + .16 * max(lick, fine);
    // 바깥 날의 청록 테, 흰 심, 청록, 파랑, 찢어진 끝의 먹
    vec3 col = mix(uWarm, uHot, soft(.055, v));
    col = mix(col, uWarm, soft(core, v));
    col = mix(col, uDeep, soft(mid, v));
    col = mix(col, uInk, max(soft(low, v), soft(edge - .035, v)));
    // 날을 따라 달리는 빛
    float glint = 1. - smoothstep(0., .13, abs(a - fract(uTime * 2.4 + vId * .5)));
    col = mix(col, vec3(1.), glint * .8 * (1. - soft(mid, v)));
    gl_FragColor = vec4(col, 1.);
  }`, ARC, SLASH), 4);

  const wisps = mesh(strips(WISPS + SHARDS + CRACKS, 18), flatMaterial(ICE, own, /* glsl */ `
  float t = uv.x, edge = uv.y * 2. - 1.;
  if (id < ${WISPS}.) {
    // 뿔 끝에서 뒤로 끌리는 자락. 범위를 넓힐수록 길고 많아진다
    float n = floor(id * .5);
    vOn = n < .5 ? 1. : ramp(.16 + .3 * (n - 1.), .3 + .3 * (n - 1.), max(uReach, uForce * .8));
    float at = .985 - .17 * n, len = (.25 + .6 * uReach + .4 * uForce) * (1. - .22 * n) * vOn;
    vec3 p = spine(side * at, 0.);
    float w = (.035 + .02 * uForce) * (1. - .2 * n) * pow(1. - t, .8) * smoothstep(0., .12, t + .04);
    float sway = sin(t * 5. - uTime * 9. + id) * .035 * t;
    q = vec3(p.x * (1. + .05 * t) + side * (sway + edge * w), p.y + .3 * t * (1. - t) + edge * w * 1.2, p.z + t * (len + .35 * uSlash.x * vOn / length(modelMatrix[2].xyz)));
    q = slash(q); vOn *= step(side * .5 + .5, uSlash.w);
  } else if (id < ${WISPS + SHARDS}.) {
    // 날 뒤로 튀어 흩어지는 얼음 조각
    float k = (id - ${WISPS}.) / ${SHARDS}., r = fract(id * .618 + .17), age = fract(uTime * (1.5 + .7 * r) + r * 7.);
    vOn = ramp(k * .8, k * .8 + .12, max(uForce, uStage * .45));
    vec3 p = slash(spine(side * (.12 + .8 * fract(id * .377)), 0.));
    float size = (.05 + .07 * r + .05 * step(1.5, uStage)) * sin(age * 3.14159) * vOn;
    q = vec3(p.x + side * age * .14 + edge * size * (1. - abs(t * 2. - 1.)) * .3,
      p.y * (uSlash.x > 0. ? 1. : .5) + age * (.5 + 1.1 * r) - age * age * .7 + (t - .5) * size * 3.2, p.z + .5 + age * 1.5 + (t - .5) * size * 1.4);
  } else {
    // 공격력 10레벨: 지나간 땅이 갈라지며 빛이 샌다
    float k = id - ${WISPS + SHARDS}., x = (k - ${(CRACKS - 1) / 2}.) / ${(CRACKS - 1) / 2}., beat = floor(uTime * 9. + k * .37);
    vOn = step(1.5, uStage);
    vec2 p = arc(x * .8);
    float wide = length(modelMatrix[0].xyz), w = (.12 + .012 * wide) / wide * pow(1. - t, .8) * vOn, len = 1.5 + 1. * h31(vec3(k, beat, 1.));
    q = vec3(p.x * (1. + .12 * t) + (.3 + .05 * wide) / wide * zig(t, 6., k + beat * 3.) * smoothstep(0., .15, t) + edge * w, -.03, p.y * .7 + .55 + t * len + p.y * uSlash.x / length(modelMatrix[2].xyz));
  }`, /* glsl */ `
  float t = vUv.x, rim = abs(vUv.y * 2. - 1.);
  if (vId > ${WISPS + SHARDS - .5}) {
    vec3 col = mix(uHot, uWarm, soft(.45, rim)); col = mix(col, uInk, soft(.72, rim));
    gl_FragColor = vec4(col, 1. - smoothstep(.7, 1., t));
  } else if (vId < ${WISPS}.) {
    vec3 col = mix(uHot, uWarm, soft(.42, rim + t * .4)); col = mix(col, uDeep, soft(.78, rim + t * .2));
    gl_FragColor = vec4(col, (1. - smoothstep(.45, 1., t)) * vOn * (.35 + .65 * uEnergy));
  } else {
    vec3 col = mix(uHot, uWarm, soft(.5, vUv.y)); col = mix(col, uDeep, soft(.7, rim));
    gl_FragColor = vec4(col, 1.);
  }`, ARC, ZIG + SLASH), 5);
  return { blades, wisps };
}

// ── 궁수: 빛 화살 ─────────────────────────────────────────────

/** 화살: 살대, 미늘이 뒤로 젖혀진 촉 두 쪽, 깃 두 장, 공격력으로 돋는 빛의 날개 세 쌍. 뒤에서 내려다보므로 카메라를 향해 도는 띠로 그린다. */
const RINGS = 3, SPARKS = 16, HEAD = 2, VANES = 2, WINGS = 6, BOLTS = 5;

/** 카메라 쪽으로 눕힌 띠의 옆 방향(모델 좌표, 축은 -z). */
const FACE = /* glsl */ `
vec3 sideOf(vec3 at) { vec3 eye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - at; vec3 d = cross(vec3(0., 0., 1.), eye); return normalize(d + vec3(1e-5, 0., 0.)); }`;
/** 처음에는 작고 가는 화살이고 노드를 찍는 만큼 커진다. */
const ARROW_SIZE = 'q *= mix(.78, 1.2, vigor());';

/**
 * 빛 화살. 길이 단위는 화살 하나(촉 끝 z=-2.9, 꼬리 z=+1.5)이고 공격력이 오를수록 꼬리가 길어진다.
 * lance: 촉·살대·깃과 돋아나는 빛의 날개, rings: 뚫고 지나간 자리의 바람 고리와 튀는 불티.
 */
export function makeLance(u: GrowthUniforms): { lance: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; rings: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> } {
  const lance = mesh(strips(1 + HEAD + VANES + WINGS, 40, 2), flatMaterial(VOLT, u, /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1.;
  float tail = mix(1.5, 3., uForce) + .7 * uSpirit;
  if (id < .5) {
    // 살대: 처음에는 곧은 막대, 공격력이 오르면 뒤가 빛으로 풀려 길게 흐른다
    float z = -2.2 + t * (2.2 + tail), w = mix(.075, .135, uForce) * (1. - smoothstep(.2, tail, z) * ramp(0., .3, uForce));
    q = vec3(0., 0., z); q += sideOf(q) * e * w;
  } else if (id < ${HEAD + .5}) {
    // 촉: 끝에서 벌어져 내려온 미늘이 살대보다 뒤로 젖혀진다
    vec2 inner = vec2(0., mix(-2.95, -1.95, t)), outer = vec2(mix(0., .5 + .3 * uForce + .12 * uSpirit, pow(t, .9)), mix(-2.95, -1.45 + .2 * uForce, t)), p = mix(inner, outer, uv.y);
    q = vec3(0., 0., p.y); q += sideOf(q) * side * p.x;
  } else if (id < ${HEAD + VANES + .5}) {
    // 깃: 살대 끝에 비스듬히 붙은 두 장
    q = vec3(0., 0., .62 + t * .72 + uv.y * .34); q += sideOf(q) * side * (.05 + uv.y * (.3 + .06 * uForce));
  } else {
    // 빛의 날개: 뒤로 젖혀진 날, 공격력을 따라 한 쌍씩 돋는다
    float n = floor((id - ${1 + HEAD + VANES}.) * .5);
    vOn = ramp(.14 + .24 * n, .34 + .24 * n, uForce);
    float len = (.65 + .32 * n + .6 * uForce) * vOn, flap = .06 * sin(uTime * 26. + n * 1.7 + side);
    float z = -.5 + n * .62 + t * len, x = side * (.07 + (.5 - .13 * n + .25 * uReach + flap) * pow(t, .8));
    float w = (.09 + .08 * uForce) * pow(max(0., 1. - t), .7) * smoothstep(0., .1, t + .03);
    q = vec3(x, .05 * n + (.16 + .1 * n) * t, z);
    q += normalize(vec3(-side * .35, .9, 0.) + vec3(side, 0., 0.)) * e * w;
  }
  ${ARROW_SIZE}`, /* glsl */ `
  float t = vUv.x, e = abs(vUv.y * 2. - 1.);
  if (vId < .5) {
    float tail = mix(1.5, 3., uForce) + .7 * uSpirit, z = -2.2 + t * (2.2 + tail);
    float cut = n3(vec3(z * 2.2 - uTime * 16., vUv.y * 3., 4.));
    // 풀린 꼬리는 결을 따라 끊긴다
    if (z > .7 && cut < smoothstep(.7, tail, z) * .72 * ramp(0., .3, uForce)) discard;
    vec3 col = mix(uHot, uWarm, soft(.5, e)); col = mix(col, uDeep, soft(.8, e));
    gl_FragColor = vec4(col, 1.);
  } else if (vId < ${HEAD + .5}) {
    // 한쪽 면은 밝고 한쪽은 그늘져 날이 서 보인다
    float lit = step(1.5, vId), y = vUv.y;
    vec3 col = mix(mix(uHot, uWarm, .75), uHot, lit); col = mix(col, mix(uDeep, uWarm, lit), soft(.62, y)); col = mix(col, uInk, max(soft(.88, y), soft(.95, t)));
    gl_FragColor = vec4(col, 1.);
  } else if (vId < ${HEAD + VANES + .5}) {
    // 두 군데가 갈라진 깃
    if (vUv.y > .35 && abs(fract(t * 3. + .5) - .5) < .09 && t > .2 && t < .8) discard;
    vec3 col = mix(uWarm, uDeep, soft(.55, vUv.y)); col = mix(col, uInk, max(soft(.86, vUv.y), max(soft(.93, t), soft(.93, 1. - t))));
    gl_FragColor = vec4(col, 1.);
  } else {
    vec3 col = mix(uHot, uWarm, soft(.3 + .3 * (1. - t), e)); col = mix(col, uDeep, soft(.66, e));
    gl_FragColor = vec4(col, vOn);
  }`, '', FACE), 5);

  const rings = mesh(strips(RINGS + SPARKS + BOLTS, 36), flatMaterial(VOLT, u, /* glsl */ `
  float t = uv.x, e = uv.y;
  if (id < ${RINGS}.) {
    // 뚫고 지나간 자리에 남는 바람 고리: 벌어지며 뒤로 처진다. 화살 폭 노드를 찍을수록 크고 많다
    float age = fract(uTime * 3.1 + id / ${RINGS}.), a = t * 6.2832;
    vOn = (1. - age) * ramp(.06 + id * .3, .3 + id * .3, max(uReach, uForce * .6)) * step(.004, age);
    float rad = .28 + (.35 + .4 * uReach) * sqrt(age), w = .08 * (1. - age) * (.35 + .65 * abs(sin(a * 1.5 + id * 2.4)));
    q = vec3(cos(a) * (rad - e * w), sin(a) * (rad - e * w), -.4 + age * (2.6 + 2.2 * uForce));
  } else if (id >= ${RINGS + SPARKS}.) {
    // 공격력 5레벨: 몸을 감는 두 줄기 전류, 10레벨: 밖으로 갈라져 뻗는 번개
    float k = id - ${RINGS + SPARKS}., beat = floor(uTime * 15.), taper = sin(t * 3.14159);
    if (k < 2.) {
      vOn = max(step(.5, uStage), step(.01, uSpirit));
      float a = t * 8. + k * 3.14159 - uTime * 9., rad = (.2 + .06 * uForce + .16 * zig(t, 14., k + beat)) * pow(taper, .5) * vOn;
      q = vec3(cos(a) * rad, sin(a) * rad, -1.1 + t * (3.2 + 2. * uForce));
      q += vec3(cos(a), sin(a), 0.) * (e * 2. - 1.) * .035 * taper;
    } else {
      vOn = max(step(1.5, uStage), step(.5, uSpirit)) * step(.3, h31(vec3(k, floor(uTime * 8. + k * .6), 7.)));
      float a = (k - 2.) * 2.0944 + .5 + .9 * zig(.5, 1., k + floor(uTime * 8.)), rad = .2 + t * (1. + .5 * uReach);
      q = vec3(cos(a) * rad, sin(a) * rad * .8, -.9 + t * 2.6);
      q += vec3(-sin(a), cos(a), 0.) * (.34 * zig(t, 6., k * 3. + beat) * smoothstep(0., .2, t) + (e * 2. - 1.) * .055 * (1. - t) * vOn);
    }
  } else {
    float k = (id - ${RINGS}.) / ${SPARKS}., r = fract(id * .618), age = fract(uTime * (2.2 + r) + r * 9.), a = id * 2.4;
    vOn = ramp(k * .75, k * .75 + .1, max(uForce, uStage * .4));
    float rad = .25 + age * (.5 + .7 * r) * (1. + uReach), size = (1. - age) * (.05 + .05 * r) * vOn;
    q = vec3(cos(a) * rad, sin(a) * rad, -.5 + age * 3.4 + t * (.35 + .5 * r) * vOn);
    q += vec3(-sin(a), cos(a), 0.) * (e - .5) * size * (1. - t);
  }
  ${ARROW_SIZE}`, /* glsl */ `
  float e = abs(vUv.y * 2. - 1.);
  vec3 col = vId < ${RINGS}. ? mix(uHot, uWarm, soft(.35, vUv.y)) : mix(uHot, uWarm, soft(.5, e));
  col = mix(col, uDeep, soft(.8, vUv.y) * step(vId, ${RINGS - .5}));
  if (vId > ${RINGS + SPARKS - .5}) { col = mix(vec3(1.), uWarm, soft(.45, e)); col = mix(col, uDeep, soft(.75, e)); }
  gl_FragColor = vec4(col, min(1., vOn * 1.8) * (.3 + .7 * uEnergy));`, '', ZIG), 6);
  return { lance, rings };
}

/** 지그재그의 자취가 기억하는 꼭짓점 수. */
export const BENDS = 12;
export interface BendUniforms { uPath: THREE.IUniform<THREE.Vector2[]>; uLong: THREE.IUniform<number>; uWide: THREE.IUniform<number>; [key: string]: THREE.IUniform }
/** 화살이 꺾으며 지나온 길에 잠깐 남는 전광. 점은 화살에서 잰 (옆, 뒤) 거리이고 uLong에서 사라진다. */
export function makeBends(u: GrowthUniforms): { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; bends: BendUniforms } {
  const bends: BendUniforms = { uPath: { value: Array.from({ length: BENDS }, () => new THREE.Vector2()) }, uLong: { value: 1 }, uWide: { value: 0 } };
  const trail = mesh(strips(1, (BENDS - 1) * 3, 1), flatMaterial(VOLT, { ...u, ...bends }, /* glsl */ `
  float f = uv.x * ${BENDS - 1}.; int i = int(min(f, ${BENDS - 2}.));
  vec2 p = mix(uPath[i], uPath[i + 1], f - float(i));
  vId = clamp(p.y / uLong, 0., 1.); vOn = step(.001, uWide);
  q = vec3(p.x + (uv.y * 2. - 1.) * uWide * (1. - vId) * smoothstep(0., .08, vId + .02), 0., p.y);`, /* glsl */ `
  float e = abs(vUv.y * 2. - 1.); if (vId > .99) discard;
  vec3 col = mix(uHot, uWarm, soft(.45, e)); col = mix(col, uDeep, soft(.75, e));
  gl_FragColor = vec4(col, (1. - smoothstep(.35, 1., vId)) * (.3 + .7 * uEnergy));`, `uniform vec2 uPath[${BENDS}]; uniform float uLong, uWide;`), 4);
  trail.visible = false;
  return { mesh: trail, bends };
}

// ── 마법사: 불덩이 ─────────────────────────────────────────────

/** 불덩이에서 뒤로 뻗는 불길의 수(많이 자라면 모두 나온다)와 떨어져 나오는 불똥. */
const TONGUES = 11, EMBERS = 18, COMETS = 3;

/**
 * 불덩이. 반지름 1. orb는 카메라를 향한 둥근 그림(심·결·먹선), tongues는 겉에서 떨어져 뒤로 말려 가는 불길.
 */
export function makeFlame(u: GrowthUniforms): { orb: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; tongues: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> } {
  const tongues = mesh(strips(TONGUES + EMBERS + COMETS, 22, 2), flatMaterial(BLAZE, u, /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1.;
  if (id < ${TONGUES}.) {
    float r = fract(id * .618 + .11), n = id / ${TONGUES}.;
    vOn = n < .3 ? 1. : ramp(n - .28, n - .1, uForce);
    // 겉면을 타고 뒤로 넘어가 한 점으로 모이며 일렁인다
    float a = id * 2.39996 + uTime * (.8 + .5 * r), len = (1.2 + .95 * uForce + .35 * uReach + .7 * uSpirit) * (.7 + .6 * r) * vOn;
    float curl = sin(t * 4.2 - uTime * 11. + id * 1.9) * .2 * t, start = -.5 + .5 * r;
    float z = start + t * (len + .9), wrap = sqrt(max(0., 1. - pow(clamp(z, -1., 1.), 2.)));
    float rad = mix(max(.16, wrap), .34 * (1. - t), smoothstep(.0, 1., (z + .1) / 1.1)) + .1 * sin(t * 3.14159) + curl + 1.1 * uSpirit * t * t;
    float w = (.36 + .12 * uForce) * pow(max(0., 1. - t), .75) * smoothstep(-.02, .16, t) * (1. + .15 * sin(uTime * 17. + id));
    vec3 out1 = vec3(cos(a + curl * .6), sin(a + curl * .6), 0.);
    q = out1 * rad * 1.02 + vec3(0., .16 * t * t, z);
    q += sideOf(q) * e * w;
  } else if (id >= ${TONGUES + EMBERS}.) {
    // 공격력 5레벨: 불덩이를 비스듬히 도는 혜성 셋
    vOn = max(step(.5, uStage), step(.01, uSpirit));
    float k = id - ${TONGUES + EMBERS}., a = k * 2.0944 + uTime * 6.5 - t * 1.75, rad = (1.62 + .1 * sin(uTime * 7. + k)) * vOn;
    q = vec3(cos(a) * rad, sin(a) * rad * .52, -sin(a) * rad * .8);
    q.xy = mat2(.92, .39, -.39, .92) * q.xy;
    q += normalize(vec3(cos(a), sin(a) * .9, .3)) * e * (.3 * pow(1. - t, .7) * smoothstep(0., .1, t + .03));
  } else {
    float k = (id - ${TONGUES}.) / ${EMBERS}., r = fract(id * .618), age = fract(uTime * (1.3 + .8 * r) + r * 7.), a = id * 2.4;
    vOn = ramp(k * .85, k * .85 + .12, max(uForce, uStage * .4));
    float size = sin(age * 3.14159) * (.07 + .08 * r) * vOn;
    q = vec3(cos(a) * (.7 + age * .5), sin(a) * (.6 + age * .5) + age * age * .5, .2 + age * (2. + 2.4 * uForce) + (t - .5) * size * 5.);
    q += sideOf(q) * e * size * (1. - abs(t * 2. - 1.));
  }`, /* glsl */ `
  float t = vUv.x, e = abs(vUv.y * 2. - 1.);
  if (vId < ${TONGUES}.) {
    float lick = n3(vec3(t * 5. - uTime * 7., vUv.y * 2.5, vId * 3.1)), k = e * .75 + t * .62 + (lick - .5) * .5;
    if (t > .35 && lick < (t - .35) * .75) discard;
    vec3 col = mix(uHot, uWarm, soft(.28 + .2 * uForce, k)); col = mix(col, uDeep, soft(.62 + .12 * uForce, k)); col = mix(col, uInk, soft(1.02, k));
    gl_FragColor = vec4(col, vOn);
  } else if (vId > ${TONGUES + EMBERS - .5}) {
    float k = e + t * .5; vec3 col = mix(uHot, uWarm, soft(.4, k)); col = mix(col, uDeep, soft(.8, k)); col = mix(col, uInk, soft(.9, e) * (1. - t));
    gl_FragColor = vec4(col, 1. - smoothstep(.75, 1., t));
  } else gl_FragColor = vec4(mix(uHot, uWarm, soft(.4, e)), vOn * (.4 + .6 * uEnergy));`, '', FACE), 5);

  const orb = mesh(new THREE.PlaneGeometry(2.9, 2.9), flatMaterial(BLAZE, u, /* glsl */ `
  vId = 0.; q = position;`, /* glsl */ `
  vec2 p = (vUv - .5) * 2.9; float r = length(p), a = atan(p.y, p.x);
  // 가장자리: 소용돌이치며 뻗는 불꽃 혀
  float n = 7. + 2. * step(.5, uStage), swirl = a + r * 1.1 - uTime * 2.6;
  float l = swirl / 6.28319 * n, c = floor(l), j = h31(vec3(mod(c, n), 2., 5.)), tongue = pow(1. - fract(l), 1.7) * (.5 + .5 * j);
  float beat = n3(vec3(cos(a) * 1.6, sin(a) * 1.6 , uTime * 5.)) - .5;
  float rim = 1. + .02 * sin(uTime * 19.) + tongue * (.2 + .16 * uForce) + beat * .16;
  if (r > rim) discard;
  // 안쪽: 두 겹으로 도는 결
  float w1 = n3(vec3(p * 2.1 + vec2(cos(uTime * 1.7), sin(uTime * 1.7)) * .6, uTime * 2.2)), d = r + (w1 - .5) * .34 - tongue * .1;
  float sun = max(step(1.5, uStage), step(.5, uSpirit)), hot = mix(.4, .62, uForce) + .1 * sun;
  vec3 col = mix(uHot, uWarm, soft(hot, d)); col = mix(col, uDeep, soft(hot + .27, d));
  // 불길의 결: 소용돌이 획
  float vein = abs(fract((a * 1.5 + r * 3.4 - uTime * 3.4) / 6.28319 * 3.) - .5) * 2.;
  col = mix(col, mix(uDeep, uWarm, .35), soft(.8, vein) * step(hot * .9, d) * step(d, hot + .3) * .9);
  col = mix(col, vec3(1.), sun * (1. - soft(hot * .72, d)));
  col = mix(col, uInk, soft(rim - .075, r));
  gl_FragColor = vec4(col, 1.);`), 6);
  orb.onBeforeRender = (_r, _s, camera): void => {
    // 늘 카메라를 본다: 부모의 돌림을 되돌린 뒤 카메라의 돌림을 준다
    orb.parent!.getWorldQuaternion(TURN).invert();
    orb.quaternion.copy(TURN).multiply(camera.getWorldQuaternion(LOOK));
    orb.updateMatrix(); orb.matrixWorld.multiplyMatrices(orb.parent!.matrixWorld, orb.matrix);
    orb.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, orb.matrixWorld);
  };
  return { orb, tongues };
}
const TURN = new THREE.Quaternion(), LOOK = new THREE.Quaternion();
