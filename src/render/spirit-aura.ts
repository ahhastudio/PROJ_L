// 신수가 합쳐진 공격에 이는 기운. 뒤로 꼬리를 끌지 않고 공격의 둘레에서만 인다:
// 백호는 날을 감아 도는 바람, 청룡은 사방으로 튀는 번개, 주작은 겉에서 솟았다 되말려 드는 불길이다. 자리는 모두 미터이고 앞은 -z다.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import { ZIG, flatMaterial, strips } from './shot-bodies';
import type { FxColors } from './toon-fx';

const GUSTS = 16, WHIRLS = 5, FLECKS = 18;
const ARCS = 11, STRIKES = 4, SNAPS = 14;
const LOOPS = 9, HEATS = 2, PETALS = 22;
export const AURA_COLORS: Record<'wind' | 'volt' | 'fire', FxColors> = {
  wind: { hot: 0xffffff, warm: 0xbdfff0, deep: 0x3fc7c4, ink: 0x12384e },
  volt: { hot: 0xfff8b0, warm: 0xffdc14, deep: 0xff8a00, ink: 0x4a2400 },
  fire: { hot: 0xfffbd0, warm: 0xffc21e, deep: 0xff2a52, ink: 0x4c0630 },
};

const HEADER = 'uniform float uWide, uLead, uGrown, uStrength, uGround, uGlow;';
const ACROSS = /* glsl */ `
vec3 across(vec3 at, vec3 d) { vec3 eye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - at; return normalize(cross(d, eye) + vec3(1e-5, 0., 0.)); }
vec3 ball(float id, float k) { float a = h31(vec3(id, k, 1.)) * 6.2832, y = h31(vec3(id, k, 2.)) * 2. - 1., r = sqrt(1. - y * y); return vec3(cos(a) * r, y, sin(a) * r); }
vec3 fleck(vec3 at, float t, float e, float size) { vec3 eye = normalize((inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - at), right = normalize(cross(vec3(0., 1., 0.), eye)), up = cross(eye, right); return at + right * e * size * .45 * (1. - abs(t * 2. - 1.)) + up * (t - .5) * size * 2.6; }`;

/** 바람: 날의 뼈대(초승달)를 따라 뿔 쪽으로 달려 나가며 날을 감아 도는 획과, 그 위에 이는 작은 회오리. */
const WIND = /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1., big = .9 + .125 * uWide;
  if (id < ${GUSTS}.) {
    float n = floor(id * .5), r = h31(vec3(id, 3., 1.)), life = fract(uTime * (1.5 + .5 * r) + r * 7.);
    vOn = step(n / ${GUSTS / 2}., .4 + .6 * uStrength) * uGrown * sin(life * 3.14159);
    float u = side * clamp(life * 1.05 - .3 * (1. - t) + .06, .0, .98), phase = abs(u) * (9. + 3. * r) + id * 2.1 - uTime * 7.;
    float rad = big * (1. + .8 * r) * (1. - .55 * abs(u));
    vec2 c = vec2(sin(u * 1.36) / sin(1.36), (1. - cos(u * 1.36)) / (1. - cos(1.36)));
    vec3 at = vec3(c.x * uWide, rad * .75 + .25 + sin(phase) * rad * .75, c.y * uLead + .4 + cos(phase) * rad);
    q = at + across(at, normalize(vec3(side, cos(phase) * .8, -sin(phase) * .8))) * e * big * (.15 + .1 * r) * pow(sin(t * 3.14159), .8) * vOn;
  } else if (id < ${GUSTS + WHIRLS}.) {
    // 날 위에 이는 회오리: 위로 갈수록 벌어지는 나선
    float k = id - ${GUSTS}., beat = floor(uTime * 1.7 + k * .37), life = fract(uTime * 1.7 + k * .37), u = h31(vec3(k, beat, 5.)) * 1.7 - .85;
    vOn = step(k / ${WHIRLS}., uStrength) * uGrown * sin(life * 3.14159);
    vec2 c = vec2(sin(u * 1.36) / sin(1.36), (1. - cos(u * 1.36)) / (1. - cos(1.36)));
    float a = t * 17. - uTime * 15., rad = big * (.16 + .95 * t) * (.6 + .4 * life);
    vec3 at = vec3(c.x * uWide * (1. + .12 * life) + cos(a) * rad, .15 + t * big * 2.3, c.y * uLead + .5 + sin(a) * rad);
    q = at + across(at, vec3(-sin(a), .1, cos(a))) * e * big * .13 * sin(min(1., t * 1.1) * 3.14159) * vOn;
  } else {
    // 바람에 쓸려 도는 부스러기
    float k = id - ${GUSTS + WHIRLS}., r = h31(vec3(k, 7., 1.)), life = fract(uTime * (1.2 + r) + r * 9.), u = (h31(vec3(k, 2., 4.)) * 2. - 1.) * (.4 + .6 * life), a = life * 9. + k;
    vOn = step(k / ${FLECKS}., .3 + .7 * uStrength) * uGrown * sin(life * 3.14159);
    vec2 c = vec2(sin(u * 1.36) / sin(1.36), (1. - cos(u * 1.36)) / (1. - cos(1.36)));
    q = fleck(vec3(c.x * uWide + cos(a) * big, .4 + life * big * 2.2, c.y * uLead + sin(a) * big), t, e, big * (.1 + .12 * r) * vOn);
  }`;

/** 번개: 화살에서 사방으로 뻗는 줄기, 땅으로 내리꽂히는 줄기, 짧게 튀는 불꽃. 초당 열여섯 번 새로 튄다. */
const VOLT_ = /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1.;
  if (id < ${ARCS}.) {
    // 화살에서 바깥으로 꺾이며 뻗는 줄기. 끝으로 갈수록 가늘어져 뾰족하게 끝난다
    float beat = floor(uTime * 14. + id * .61), r = h31(vec3(id, beat, 3.)), a = (id + .8 * h31(vec3(id, beat, 5.))) * 6.2832 / ${ARCS}.;
    vOn = step(id / ${ARCS}., .35 + .65 * uStrength) * uGrown * step(.18, r);
    vec3 dir = normalize(vec3(cos(a), sin(a) * .8 + .15, .35 * (r - .5))), turn = vec3(-dir.y, dir.x, 0.);
    float far = 2.8 + 3.2 * h31(vec3(id, beat, 9.)), kink = zig(t, 6., id * 3. + beat) * .7 + zig(t, 13., id * 5. + beat) * .2;
    vec3 at = (vec3(0., 0., -2.4 + 3.4 * h31(vec3(id, beat, 7.))) + dir * (.15 + far * t) + turn * kink * smoothstep(0., .16, t)) * uWide;
    q = at + across(at, dir) * e * uWide * (.24 + .12 * r) * pow(1. - t, .6) * vOn;
  } else if (id < ${ARCS + STRIKES}.) {
    float k = id - ${ARCS}., beat = floor(uTime * 11. + k * .43), r = h31(vec3(k, beat, 3.)), x = (h31(vec3(k, beat, 5.)) * 2. - 1.) * (1.6 + 2.2 * r);
    vOn = step(k / ${STRIKES}., .25 + .75 * uStrength) * uGrown * step(.35, r) * step(-60., uGround);
    vec3 a = vec3(0., 0., (-1.6 + 2. * r) * uWide), b = vec3(x * uWide, uGround + .1, (-2. + 2.6 * h31(vec3(k, beat, 9.))) * uWide), at = mix(a, b, t);
    at += vec3(zig(t, 8., k + beat), .25 * zig(t, 6., k * 2. + beat), zig(t, 7., k * 3. + beat)) * .75 * uWide * sin(t * 3.14159);
    q = at + across(at, normalize(b - a)) * e * uWide * .3 * (1. - .6 * t) * vOn;
  } else {
    float k = id - ${ARCS + STRIKES}., rate = 5. + 3. * h31(vec3(k, 1., 1.)), beat = floor(uTime * rate), life = fract(uTime * rate), r = h31(vec3(k, beat, 3.));
    vOn = step(k / ${SNAPS}., .3 + .7 * uStrength) * uGrown;
    vec3 dir = normalize(ball(k, beat) * vec3(1., 1., .5)), at = (vec3(0., 0., -2.4 + 2.8 * r) + dir * (.6 + 2.2 * life + t * .8)) * uWide;
    q = at + across(at, dir) * e * uWide * .24 * (1. - life) * (1. - t) * vOn;
  }`;

/** 불길: 공 겉에서 솟았다가 되말려 드는 고리(홍염), 달아오른 고리 물결, 위로 날아오르는 금빛 깃. */
const FIRE_ = /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1.;
  if (id < ${LOOPS}.) {
    float rate = 1.7 + .6 * h31(vec3(id, 1., 1.)), beat = floor(uTime * rate + id * .39), life = fract(uTime * rate + id * .39), r = h31(vec3(id, beat, 3.));
    vOn = step(id / ${LOOPS}., .35 + .65 * uStrength) * uGrown;
    float a = (id + r * .7) * 6.2832 / ${LOOPS}. * 2. + uTime * 1.3 + (t - .5) * (.75 + .5 * r), rise = (.5 + .5 * r) * sin(life * 3.14159);
    float rad = uWide * (.97 + rise * pow(sin(t * 3.14159), .7));
    vec3 dir = vec3(cos(a), sin(a), 0.), at = dir * rad + vec3(0., 0., uWide * .25);
    q = at + dir * e * uWide * .15 * sin(t * 3.14159) * (.35 + .65 * sin(life * 3.14159)) * vOn;
  } else if (id < ${LOOPS + HEATS}.) {
    float k = id - ${LOOPS}., life = fract(uTime * 1.5 + k * .5), a = t * 6.2832;
    vOn = uGrown * (1. - life);
    float rad = uWide * (1.15 + 1.1 * life) + sin(a * 9. + uTime * 12.) * uWide * .035;
    vec3 dir = vec3(cos(a), sin(a), 0.);
    q = dir * (rad + e * uWide * .06 * (1. - life) * (.5 + .5 * sin(a * 3. + k * 2. + uTime * 4.))) + vec3(0., 0., uWide * .1);
  } else {
    float k = id - ${LOOPS + HEATS}., r = h31(vec3(k, 7., 1.)), rate = .9 + .7 * r, life = fract(uTime * rate + r * 9.), beat = floor(uTime * rate + r * 9.), a = h31(vec3(k, beat, 4.)) * 6.2832;
    vOn = step(k / ${PETALS}., .3 + .7 * uStrength) * uGrown * sin(life * 3.14159);
    vec3 at = vec3(cos(a) * (1. + .5 * life) + .22 * sin(life * 9. + k), sin(a) * .9 + life * 1.5, sin(a * 3.) * .5) * uWide;
    q = fleck(at, t, e, uWide * (.13 + .12 * r) * vOn);
  }`;

const KIND: Record<ClassId, { count: number; colors: FxColors; vertex: string; along: number }> = {
  sword: { count: GUSTS + WHIRLS + FLECKS, colors: AURA_COLORS.wind, vertex: WIND, along: 40 },
  priest: { count: GUSTS + WHIRLS + FLECKS, colors: AURA_COLORS.wind, vertex: WIND, along: 40 },
  archer: { count: ARCS + STRIKES + SNAPS, colors: AURA_COLORS.volt, vertex: VOLT_, along: 30 },
  mage: { count: LOOPS + HEATS + PETALS, colors: AURA_COLORS.fire, vertex: FIRE_, along: 36 },
};

export interface AuraShape { /** 기술의 반폭(궁수는 화살 길이 단위) */ wide: number; /** 뿔이 처진 길이(검기) */ lead: number; /** 땅의 높이(기술에서 잰 값, 음수) */ ground: number; /** 합쳐진 뒤 인 정도 0..1 */ grown: number; /** 신수의 성장 0..1 */ strength: number; energy: number }

export class SpiritAura {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(cls: ClassId) {
    const own = Object.fromEntries(['uForce', 'uReach', 'uStage', 'uSpirit', 'uWide', 'uLead', 'uGrown', 'uStrength', 'uGround', 'uGlow'].map((k) => [k, { value: 0 }]));
    const kind = KIND[cls];
    this.mesh = new THREE.Mesh(strips(kind.count, kind.along), flatMaterial(kind.colors, own, kind.vertex, /* glsl */ `
  float e = abs(vUv.y * 2. - 1.);
  vec3 col = mix(uHot, uWarm, soft(.26, e)); col = mix(col, uDeep, soft(.7, e));
  gl_FragColor = vec4(col, min(1., vOn * 1.7) * uGlow);`, HEADER, ZIG + ACROSS));
    this.mesh.renderOrder = cls === 'archer' ? 10 : 7;   // 푸른 빛 번짐 위에 그려야 번개의 금빛이 남는다
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(s: AuraShape): void {
    this.mesh.visible = s.grown > .01 && s.energy > .05;
    const u = this.mesh.material.uniforms;
    u.uWide.value = s.wide; u.uLead.value = s.lead; u.uGround.value = s.ground; u.uGrown.value = s.grown; u.uStrength.value = s.strength; u.uGlow.value = .25 + .75 * s.energy;
  }
}
