// 습격 화면의 세 공격: 땅과 나란한 초승달 검기, 양옆으로 튕기며 흐르는 번개 화살, 꼬리를 끄는 불덩이.
// 마당에서 쏘는 공격(shot-bodies.ts)과 같은 색과 칠이다. 멀리서 내려다보는 화면이라 잔가지와 파편은 빼고 굵은 윤곽만 그린다.
// 직업마다 그리기 한 번: 한 발이 인스턴스 하나다. 앞은 from에서 to로 가는 쪽, 원점이 지금 자리(to)다.
import * as THREE from 'three';
import { SEED, type ShotGrowth } from '../shot-growth';
import { BLADE_FILL, BLAZE, BOW, ICE, ORB_FILL, VOLT, ZIG, applyGrowth, flatMaterial, growthUniforms, strips, type GrowthUniforms } from './shot-bodies';

export type RaidShotClass = 'sword' | 'archer' | 'mage';
/** 한꺼번에 그리는 발의 수 */
const LIMIT = 72;

/** aLine = 온 자리, 지금 자리(필드 좌표) / aLook = 크기(m), 남은 몫 1..0, 난수, 길이(m) */
const FRAME = /* glsl */ `
attribute vec4 aLine, aLook;
vec3 lay(float s, float h, float b) {
  vec2 d = aLine.zw - aLine.xy; float l = length(d); d = l > .001 ? d / l : vec2(0., 1.);
  return vec3(aLine.z + d.y * s - d.x * b, h, -aLine.w + d.x * s + d.y * b);
}`;
const LOOK = 'varying float vFade, vSeed;';
const TAKE = 'vFade = aLook.y; vSeed = aLook.z; float gone = length(aLine.zw - aLine.xy);';

const ECHOES = 3;
/** 검기: 0 그림자, 1~3 뒤처지는 잔상, 4 본체. aLook.x는 반폭이다. */
const makeSword = (u: GrowthUniforms) => flatMaterial(ICE, u, /* glsl */ `
  ${TAKE}
  float s = uv.x * 2. - 1., v = uv.y, a = abs(s);
  float wide = aLook.x * mix(.55, 1., smoothstep(0., 7., gone)), lead = .5 + .62 * wide;
  float echo = id > .5 && id < ${ECHOES + .5} ? ${ECHOES + 1}. - id : 0.;
  vOn = echo > 0. ? ramp(.08 + .2 * echo, .22 + .2 * echo, uForce + .3) : 1.;
  vec2 p = arc(s * (1. - .012 * echo));
  float body = pow(max(0., 1. - a * a), .7), thick = (echo > 0. ? .13 * vOn : mix(.62, .95, ramp(0., .8, uForce))) * body;
  q = lay(p.x * wide * (1. - .05 * echo) * (1. - .16 * v * thick), id < .5 ? .14 : 1.6 + (.5 - v) * body, (p.y + v * thick + echo * (.16 + .1 * uForce)) * lead);
  if (id < .5) q += vec3(.5, 0., .9);`, /* glsl */ `
  float s = vUv.x * 2. - 1., v = vUv.y, a = abs(s), rim = abs(v * 2. - 1.);
  if (vId < .5) gl_FragColor = vec4(uInk, .34 * vFade);
  else if (vId < ${ECHOES + .5}) gl_FragColor = vec4(mix(uHot, uWarm, soft(.4, rim)), .8 * vOn * vFade);
  else {
    ${BLADE_FILL}
    gl_FragColor = vec4(col, vFade);
  }`, LOOK + BOW, FRAME);

/** 번개가 꺾이는 간격(m)과 화면에 보이는 꼭짓점 수. 꼭짓점은 땅에 박혀 있고 화살이 그 사이를 튕겨 나간다. */
const BEND = 3.1, NODES = 12;
/** 그늘과 본줄기, 꼭짓점에서 튀는 가지, 부딪힌 자리의 불꽃 */
const CURRENTS = 2, FORKS = 4, RAYS = 9;
/**
 * 화살: 0 풀밭에서도 줄기가 떠 보이게 받치는 짙은 그늘, 1 본줄기, 꼭짓점에서 갈라지는 가지, 촉 두 쪽, 부딪힌 자리의 불꽃.
 * aLook.w가 음수면 화살 대신 to 자리의 불꽃 한 송이다(-1..-2: 막 터짐..사라짐).
 */
const makeArcher = (u: GrowthUniforms) => flatMaterial(VOLT, u, /* glsl */ `
  ${TAKE}
  float t = uv.x, e = uv.y * 2. - 1., beat = floor(uTime * 20.);
  bool burst = aLook.w < 0.;
  if (id < ${CURRENTS}.) {
    vOn = burst ? 0. : 1.;
    float k = floor(t * ${NODES}. + .5);
    vec2 p = bend(k, beat, gone), d = bend(k + 1., beat, gone) - bend(max(0., k - 1.), beat, gone);
    d = length(d) > 1e-3 ? normalize(d) : vec2(0., 1.);
    float w = id < .5 ? 1.9 + .5 * uReach + .6 * uForce : mix(.8, 1.45, .6 * uForce + .4 * uReach);
    w *= (1. - .7 * smoothstep(.35, 1., p.y / aLook.w)) * step(p.y, aLook.w - .01) * mix(.45, 1., aLook.y);
    p += vec2(d.y, -d.x) * e * w;
    q = lay(p.x, id < .5 ? .3 : 2. + .1 * id, p.y);
  } else if (id < ${CURRENTS + FORKS}.) {
    // 꺾이는 자리에서 바깥으로 튀는 가지
    float n = id - ${CURRENTS}., r = h31(vec3(id, beat, aLook.z));
    vOn = burst ? 0. : step(.3, r) * step((n + .5) / ${FORKS}., .2 + max(uReach, uForce));
    vec2 p = bend(n + 1., beat, gone), dir = normalize(vec2(sign(p.x + 1e-4), .55 + .5 * r));
    float len = (.9 + 1.6 * uForce + 2.2 * uReach) * (.6 + .7 * r) * step(p.y, aLook.w - 1.) * aLook.y;
    p += dir * t * len + vec2(dir.y, -dir.x) * (zig(t, 4., id + beat) * .3 * len * t + e * (.3 + .2 * uForce) * (1. - t));
    q = lay(p.x, 2.3, p.y);
  } else if (id < ${CURRENTS + FORKS + 2}.) {
    // 촉
    vOn = burst ? 0. : step(.5, aLook.y);
    vec2 inner = vec2(0., mix(-1.6, .5, t)), outer = vec2(mix(0., 1.05, pow(t, .9)), mix(-1.6, 1.2, t)), p = mix(inner, outer, uv.y) * mix(1.15, 1.8, vigor());
    q = lay(side * p.x, 2.5, p.y);
  } else {
    float n = id - ${CURRENTS + FORKS + 2}., life = clamp(-aLook.w - 1., 0., 1.), r = h31(vec3(n, aLook.z, 4.));
    vOn = burst ? 1. - life : 0.;
    if (n < ${RAYS}.) {
      float ang = (n + r * .7) / ${RAYS}. * 6.28319, far = aLook.x * (.65 + .8 * r) * (1. - pow(1. - life, 3.) * .7);
      vec2 dir = vec2(sin(ang), cos(ang)), p = dir * mix(far * life * .75, far, t);
      p += vec2(dir.y, -dir.x) * (zig(t, 4., n + aLook.z * 9. + floor(life * 4.)) * .2 * far * sin(t * 3.14159) + e * aLook.x * .16 * (1. - t) * (1. - life * .6));
      q = lay(p.x, 2.6, p.y);
    } else {
      // 십자 섬광
      float s = t * 2. - 1., size = aLook.x * 1.15 * pow(1. - life, 1.5), w = e * aLook.x * .24 * pow(1. - abs(s), 1.7) * (1. - life);
      vec2 p = n < ${RAYS + .5} ? vec2(s * size, w) : vec2(w, s * size * .8);
      q = lay(p.x, 2.8, p.y);
    }
  }`, /* glsl */ `
  float t = vUv.x, e = abs(vUv.y * 2. - 1.);
  if (vId < .5) gl_FragColor = vec4(mix(uInk, uDeep, .55), .6 * pow(1. - e, 1.3) * vFade);
  else {
    vec3 col = mix(uHot, uWarm, soft(.42, e)); col = mix(col, uDeep, soft(.66, e)); col = mix(col, uInk, soft(.84, e));
    if (vId > ${CURRENTS + FORKS - .5} && vId < ${CURRENTS + FORKS + 1.5}) {
      float lit = step(${CURRENTS + FORKS + .5}, vId), y = vUv.y;
      col = mix(mix(uWarm, uHot, lit), mix(uDeep, uWarm, lit), soft(.6, y)); col = mix(col, uInk, max(soft(.84, y), soft(.93, t)));
    }
    if (vId < 1.5) col = mix(col, uHot, smoothstep(.5, .95, fract(t * 5. + uTime * 8.)) * (1. - soft(.7, e)));
    gl_FragColor = vec4(col, min(1., vOn * 1.8) * vFade);
  }`, LOOK, `${FRAME}${ZIG}
// k번째 꼭짓점: (옆, 뒤로 떨어진 거리). 0번은 화살이다
vec2 bend(float k, float beat, float gone) {
  if (k < .5) return vec2(0.);
  float i = floor(gone / ${BEND}) - k + 1., back = max(0., gone - i * ${BEND}), amp = aLook.x;
  float s = (mod(i, 2.) * 2. - 1.) * (.6 + .4 * h31(vec3(i + 40., aLook.z, 3.))) * amp;
  s += (h31(vec3(i + 40., beat, 1.)) - .5) * .2 * (amp + .5);
  return vec2(s * smoothstep(0., ${BEND}, back), min(back, aLook.w));
}`);

const TONGUES = 7;
/** 불덩이: 0 땅에 비친 빛, 뒤로 휘날리는 불길, 둥근 몸. aLook.x는 반지름, aLook.w는 꼬리 길이다. */
const makeMage = (u: GrowthUniforms) => flatMaterial(BLAZE, u, /* glsl */ `
  ${TAKE}
  float t = uv.x, e = uv.y * 2. - 1., big = aLook.x * mix(.6, 1., smoothstep(0., 6., gone));
  if (id < .5) q = lay((uv.x - .5) * big * 6., .3, (uv.y - .3) * (big * 5. + aLook.w * .8));
  else if (id < ${TONGUES + .5}) {
    float n = id - 1., r = fract(n * .618 + .11 + aLook.z), mid = step(n, 2.5);
    float len = aLook.w * mix(.35 + .4 * r, .75 + .25 * r, mid) * mix(.6, 1., aLook.y);
    float off = (mid > .5 ? (n - 1.) * .3 : (r * 2. - 1.) * .95) * big;
    float s = off * pow(1. - t, .8) + sin(t * 7. - uTime * 15. + n * 1.9 + aLook.z * 6.) * .3 * big * t;
    float w = big * (.62 + .18 * uForce) * pow(1. - t, .8) * smoothstep(-.03, .14, t) * (1. + .16 * sin(uTime * 19. + n * 2.));
    q = lay(s + e * w, 1.6 + .12 * n, -.45 * big + t * (len + big));
  } else {
    // 늘 카메라를 보는 둥근 몸
    mat4 eye = inverse(modelViewMatrix);
    q = lay(0., 2.6, 0.) + (normalize(eye[0].xyz) * (uv.x - .5) + normalize(eye[1].xyz) * (uv.y - .5)) * 2.9 * big;
  }`, /* glsl */ `
  float t = vUv.x, e = abs(vUv.y * 2. - 1.);
  if (vId < .5) {
    float d = length((vUv - vec2(.5, .3)) * vec2(2., vUv.y > .3 ? 1.43 : 3.33));
    gl_FragColor = vec4(uWarm, .42 * pow(max(0., 1. - d), 1.5) * vFade);
  } else if (vId < ${TONGUES + .5}) {
    float lick = n3(vec3(t * 5. - uTime * 8., vUv.y * 2.5, vId * 3.1 + vSeed * 9.)), k = e * .72 + t * .62 + (lick - .5) * .5;
    if (t > .35 && lick < (t - .35) * .8) discard;
    vec3 col = mix(uHot, uWarm, soft(.3 + .16 * uForce, k)); col = mix(col, uDeep, soft(.62 + .1 * uForce, k)); col = mix(col, uInk, soft(1., k));
    gl_FragColor = vec4(col, vFade);
  } else {
    vec2 p = (vUv - .5) * 2.9; ${ORB_FILL}
    gl_FragColor = vec4(col, vFade);
  }`, LOOK, FRAME);

const MAKE = {
  sword: { count: ECHOES + 2, along: 28, make: makeSword },
  archer: { count: CURRENTS + FORKS + 2 + RAYS + 2, along: NODES, make: makeArcher },
  mage: { count: TONGUES + 2, along: 14, make: makeMage },
} satisfies Record<RaidShotClass, { count: number; along: number; make: (u: GrowthUniforms) => THREE.ShaderMaterial }>;
const CLASSES = ['sword', 'archer', 'mage'] as const;

interface Layer { mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; line: THREE.InstancedBufferAttribute; look: THREE.InstancedBufferAttribute; growth: GrowthUniforms; n: number }

export class RaidShots {
  private readonly layers: Record<RaidShotClass, Layer>;

  constructor(root: THREE.Object3D) {
    const layer = (cls: RaidShotClass): Layer => {
      const { count, along, make } = MAKE[cls], growth = growthUniforms();
      const geo = new THREE.InstancedBufferGeometry(), one = strips(count, along, 2);
      geo.setIndex(one.index);
      for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, one.getAttribute(k));
      const row = () => new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const line = row(), look = row();
      geo.setAttribute('aLine', line); geo.setAttribute('aLook', look);
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, make(growth));
      mesh.renderOrder = 7; mesh.frustumCulled = false; mesh.visible = false;
      root.add(mesh);
      return { mesh, line, look, growth, n: 0 };
    };
    this.layers = { sword: layer('sword'), archer: layer('archer'), mage: layer('mage') };
  }

  /** 노드로 자란 만큼 굵고 화려해진다(마당의 공격과 같은 성장). */
  grow(growth: Partial<Record<RaidShotClass, ShotGrowth>>): void {
    for (const c of CLASSES) applyGrowth(this.layers[c].growth, growth[c] ?? SEED);
  }

  /** 한 발. (x, y)에서 나와 (tx, ty)에 있다. size: 검 반폭·번개의 흔들림·불덩이 반지름(m), length: 번개·불길의 길이(m) */
  put(cls: RaidShotClass, x: number, y: number, tx: number, ty: number, size: number, fade: number, length: number, seed: number): void {
    const l = this.layers[cls];
    if (l.n >= LIMIT || fade <= .01) return;
    l.line.setXYZW(l.n, x, y, tx, ty);
    l.look.setXYZW(l.n++, size, fade, (seed * .618034) % 1, length);
  }

  /** 번개가 부딪힌 자리에서 터지는 불꽃. life 0..1 */
  snap(x: number, y: number, size: number, life: number, seed: number): void {
    this.put('archer', x, y, x, y, size, 1, -1 - Math.min(1, life), seed);
  }

  flush(): void {
    for (const c of CLASSES) {
      const l = this.layers[c];
      l.mesh.visible = l.n > 0;
      l.mesh.geometry.instanceCount = l.n;
      if (l.n) l.line.needsUpdate = l.look.needsUpdate = true;
      l.n = 0;
    }
  }
}
