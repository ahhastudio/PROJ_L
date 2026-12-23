// 혼자 가득 모아 쏘는 순간(1초 안): 무기 끝으로 기운이 빨려 들고, 신수가 등 뒤에서 일어서고, 직업마다 다른 모양으로 터져 나간다.
// 시간은 src/solo-cinema.ts가 정하고, 여기는 그 시각의 그림만 그린다. 모양은 처음에 한 벌만 만들어 다시 쓴다.
import * as THREE from 'three';
import { SOLO_SECONDS, SOLO_STRIKE, clamp01, ease, loomAt } from '../solo-cinema';
import { SEED, zealOf, type ShotGrowth } from '../shot-growth';
import type { ClassId, SpiritLevels } from '../sim/types';
import { BeastPack } from './beasts';
import { simToWorld, yawOf, type Stage } from './scene';
import { BLAZE, ICE, VOLT, flatMaterial, strips } from './shot-bodies';
import { SPIRIT_COLORS } from './spirit-fusion';
import { HOLY, type FxColors } from './toon-fx';

export const CLASS_COLORS: Record<ClassId, FxColors> = { sword: ICE, archer: VOLT, mage: BLAZE, priest: HOLY };
type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

export function paintFx(m: THREE.ShaderMaterial, c: FxColors): void {
  m.uniforms.uHot.value.setHex(c.hot); m.uniforms.uWarm.value.setHex(c.warm); m.uniforms.uDeep.value.setHex(c.deep); m.uniforms.uInk.value.setHex(c.ink);
}

export function fxMesh(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order = 7): Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = order;
  m.frustumCulled = false;
  m.visible = false;
  return m;
}

const own = (): Record<string, THREE.IUniform> => Object.fromEntries(['uForce', 'uReach', 'uStage', 'uSpirit', 'uT', 'uVigor'].map((k) => [k, { value: 0 }]));
const HEADER = 'uniform float uT, uVigor;';
/** 카메라를 보는 띠의 옆 방향: 길이 방향 d에 수직 */
const ACROSS = /* glsl */ `
vec3 across(vec3 at, vec3 d) { vec3 eye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - at; return normalize(cross(d, eye) + vec3(1e-5, 0., 0.)); }
vec3 ball(float id, float k) { float a = h31(vec3(id, k, 1.)) * 6.2832, y = h31(vec3(id, k, 2.)) * 2. - 1., r = sqrt(1. - y * y); return vec3(cos(a) * r, y, sin(a) * r); }`;

const MOTES = 30;
/** 무기 끝으로 빨려 드는 기운의 획. 원점이 무기 끝이다. */
const makeGather = (): Mesh => fxMesh(strips(MOTES, 8), flatMaterial(ICE, own(), /* glsl */ `
  float t = uv.x, e = uv.y * 2. - 1., r = h31(vec3(id, 5., 3.));
  vOn = step(id, mix(5., 13., uVigor) + 17. * max(uForce, uSpirit));
  float p = clamp((uT - .34 * r) / .5, 0., 1.), far = 1. - p * p, len = .5 * p * (1. - p) * 4.;
  vec3 dir = ball(id, 7.); dir.y = abs(dir.y) * .9 - .15;
  float s = 2.2 * p; dir.xz = mat2(cos(s), sin(s), -sin(s), cos(s)) * dir.xz;
  float reach = (1.1 + .9 * r) * far;
  q = dir * (reach + t * len * .8);
  q += across(q, dir) * e * (.02 + .028 * r) * sin(t * 3.14159) * step(.001, p) * step(p, .999);`, /* glsl */ `
  float e = abs(vUv.y * 2. - 1.); vec3 col = mix(uHot, uWarm, soft(.5, e)); gl_FragColor = vec4(col, 1.);`, HEADER, ACROSS), 8);

/** 직업마다의 터짐. 원점은 용사의 발밑(검사) 또는 무기 끝(궁수·마법사), 앞은 -z. uT: 내지른 뒤 0..1 */
const BURST: Record<'sword' | 'archer' | 'mage', { count: number; vertex: string; fragment: string }> = {
  // 몸을 감아 도는 참격의 고리: 오른쪽 뒤에서 앞을 지나 왼쪽으로 후려친다. 처음에는 가는 한 줄, 노드를 찍을수록 두꺼워지며 네 겹까지 는다
  sword: { count: 4, vertex: /* glsl */ `
  float t = uv.x, v = uv.y, late = id * .045, k = clamp((uT - late) / .3, 0., 1.), head = 1. - pow(1. - k, 3.);
  vOn = id < .5 ? 1. : id < 1.5 ? ramp(.2, .5, uVigor) : ramp(.12 + .3 * (id - 2.), .3 + .3 * (id - 2.), max(uForce, uSpirit));
  float span = 3.9, back = mix(1.5, 2.5, uVigor) * (1. - .75 * smoothstep(.25, 1., uT)), a = -2.6 + (span + 1.1) * head - t * back;
  float rad = 1.12 + .2 * id + .5 * uForce + .34 * uT, thick = (mix(.13, .36, uVigor) + .16 * uForce) * (1. - .16 * id) * pow(max(0., sin(min(1., t * 1.12 + .02) * 3.14159)), .6) * (1. - smoothstep(.35, .95, uT)) * vOn;
  rad += (v - .5) * thick * 1.5;
  // 앞쪽은 허리 아래로 지나 얼굴을 비우고 뒤쪽은 어깨 위로 치켜든다
  float front = sin(a); q = vec3(-cos(a) * rad, .98 + .09 * id - front * (.62 + .1 * id) + (v - .5) * thick * .5, -front * rad);`, fragment: /* glsl */ `
  float v = vUv.y, l = vUv.x * 9. + uTime * 9., lick = pow(1. - fract(l), 1.4) * h31(vec3(floor(l), vId, 3.));
  lick *= mix(.3, 1., uVigor);
  if (v < .42 * lick * smoothstep(.1, .5, vUv.x)) discard;
  float k = 1. - v; vec3 col = mix(uWarm, uHot, soft(.08, k)); col = mix(col, uWarm, soft(.42 + .2 * lick, k)); col = mix(col, uDeep, soft(.66, k)); col = mix(col, uInk, soft(.93, k));
  gl_FragColor = vec4(col, 1.);` },
  // 활시위가 튕긴 자리의 고리와 앞으로 뻗는 바늘: 처음에는 작은 고리 하나와 바늘 몇 개, 노드를 찍을수록 넷까지 는다
  archer: { count: 24, vertex: /* glsl */ `
  float t = uv.x, v = uv.y, e = v * 2. - 1.;
  if (id < 3.5) {
    float k = clamp((uT - id * .05) / .6, 0., 1.), a = t * 6.2832, rad = (.18 + (1.1 + .3 * id + .6 * uReach) * mix(.24, 1., uVigor) * (1. - pow(1. - k, 3.)));
    vOn = id < .5 ? 1. : id < 1.5 ? ramp(.2, .5, uVigor) : ramp(.1, .4, max(uForce, uSpirit)) * uVigor; float w = mix(.03, .085, uVigor) * (1. - k) * (.4 + .6 * abs(sin(a * 2.5 + id * 1.7))) * vOn * step(.001, k);
    q = vec3(cos(a) * (rad - v * w), sin(a) * (rad - v * w), .15 - k * (1.2 + .8 * id));
  } else {
    float r = h31(vec3(id, 3., 8.)), k = clamp((uT - .1 * r) / .55, 0., 1.), a = id * 2.4;
    vOn = step(id, mix(7., 12., uVigor) + 12. * max(uForce, uSpirit)); float spread = .2 + .75 * r * k, along = -k * (3.4 + 3. * r) + t * 1.5 * k;
    vec3 d = normalize(vec3(cos(a) * spread, sin(a) * spread, -2.2));
    q = vec3(cos(a) * spread, sin(a) * spread, along); q += across(q, d) * e * .026 * sin(t * 3.14159) * (1. - k) * vOn;
  }`, fragment: /* glsl */ `
  float e = vId < 3.5 ? vUv.y : abs(vUv.y * 2. - 1.); vec3 col = mix(uHot, uWarm, soft(.4, e)); col = mix(col, uDeep, soft(.76, e)); gl_FragColor = vec4(col, 1.);` },
  // 지팡이 끝에서 터지는 불꽃의 꽃잎과 그 둘레의 불 고리: 처음에는 작은 고리 하나와 꽃잎 몇 장
  mage: { count: 20, vertex: /* glsl */ `
  float t = uv.x, v = uv.y, e = v * 2. - 1.;
  if (id < 2.5) {
    float k = clamp((uT - id * .08) / .6, 0., 1.), a = t * 6.2832 + id, rad = .25 + (1.35 + .4 * id + .5 * uReach) * mix(.55, 1., uVigor) * (1. - pow(1. - k, 3.));
    vOn = id < .5 ? 1. : id < 1.5 ? ramp(.2, .5, uVigor) : ramp(.1, .4, max(uForce, uSpirit)) * uVigor; float w = mix(.1, .22, uVigor) * (1. - k) * (.45 + .55 * n3(vec3(cos(a) * 3., sin(a) * 3., uTime * 6.))) * vOn * step(.001, k);
    q = vec3(cos(a) * (rad - v * w), sin(a) * (rad - v * w) * .92, .1 - .5 * k);
  } else {
    float r = h31(vec3(id, 3., 8.)), k = clamp((uT - .06 * r) / .62, 0., 1.), a = id * 2.4 + k * .9, grow = 1. - pow(1. - k, 3.);
    vOn = step(id, mix(8., 11., uVigor) + 9. * max(uForce, uSpirit)); float len = mix(.6, 1., uVigor) * (.8 + .8 * r + .6 * uForce) * grow;
    vec3 d = normalize(vec3(cos(a), sin(a) + .25, -.25 - .5 * r)); float bend = .4 * t * t * k;
    q = d * (.2 * grow + len * t) + vec3(-sin(a), cos(a), 0.) * bend; q += across(q, d) * e * (.26 + .12 * r) * pow(max(0., 1. - t), .7) * smoothstep(0., .18, t) * (1. - smoothstep(.55, 1., k)) * vOn;
  }`, fragment: /* glsl */ `
  float e = vId < 2.5 ? vUv.y : abs(vUv.y * 2. - 1.) * .8 + vUv.x * .5; vec3 col = mix(uHot, uWarm, soft(.36, e)); col = mix(col, uDeep, soft(.7, e)); col = mix(col, uInk, soft(1.02, e)); gl_FragColor = vec4(col, 1.);` },
};

export class SoloLaunch {
  private readonly group = new THREE.Group();
  private readonly gather = makeGather();
  private readonly bursts = Object.fromEntries((['sword', 'archer', 'mage'] as const).map((c) => [c,
    fxMesh(strips(BURST[c].count, 40, 2), flatMaterial(CLASS_COLORS[c], own(), BURST[c].vertex, BURST[c].fragment, HEADER, ACROSS), 7)])) as Record<'sword' | 'archer' | 'mage', Mesh>;
  private readonly pack = new BeastPack();
  private cls: ClassId | null = null;
  private open = false;
  private level = 1;
  private x = 0; private y = 0; private bearing = 0;
  private readonly tip = new THREE.Vector3();
  /** 발사한 뒤 흐른 실제 시간(초). 쉬는 동안 Infinity */
  t = Infinity;

  constructor(stage: Stage) {
    this.group.add(this.gather, ...Object.values(this.bursts), this.pack.group);
    this.group.visible = false;
    stage.origin.add(this.group);
  }

  get active(): boolean { return this.t < SOLO_SECONDS; }
  /** 셰이더를 미리 만들 때 보여 줄 것. */
  get parts(): THREE.Object3D[] { return [this.group, this.gather, ...Object.values(this.bursts)]; }

  /** 가득 모아 쏜 순간. spirit: 신수가 깨어 있으면 그 단계들. */
  begin(cls: ClassId, wx: number, wy: number, bearing: number, growth: ShotGrowth = SEED, levels?: SpiritLevels): void {
    this.cls = cls; this.t = 0; this.x = wx; this.y = wy; this.bearing = bearing;
    this.open = !!levels?.[cls] && this.pack.ready;
    this.level = levels?.[cls] ?? 1;
    if (this.open) this.pack.setMembers([cls], [cls], levels);
    const spirit = this.open ? this.level / 5 : 0;
    for (const m of [this.gather, ...Object.values(this.bursts)]) {
      const u = m.material.uniforms;
      u.uForce.value = growth.force; u.uReach.value = growth.reach; u.uStage.value = growth.stage; u.uSpirit.value = spirit; u.uVigor.value = zealOf(cls, growth, spirit);
      paintFx(m.material, this.open ? SPIRIT_COLORS[cls] : CLASS_COLORS[cls]);
    }
    this.group.visible = true;
  }

  /** tip: 지금 무기 끝의 세계 자리(없으면 지난 자리). */
  update(dt: number, clock: number, tip?: { wx: number; wy: number; h: number }): void {
    if (!this.cls) return;
    this.t += dt;
    if (!this.active) { this.reset(); return; }
    const t = this.t, cls = this.cls;
    simToWorld(this.x, this.y, this.group.position);
    this.group.rotation.y = yawOf(this.bearing);
    if (tip && t < SOLO_STRIKE + .02) simToWorld(tip.wx, tip.wy, this.tip, tip.h).sub(this.group.position).applyAxisAngle(UP, -this.group.rotation.y);
    const k = t / SOLO_STRIKE, since = (t - SOLO_STRIKE + .02) / .4;
    this.gather.visible = k < 1.02;
    this.gather.position.copy(this.tip);
    this.gather.material.uniforms.uT.value = clamp01(k);
    for (const [c, m] of Object.entries(this.bursts)) {
      m.visible = c === cls && since > 0 && since < 1;
      if (!m.visible) continue;
      // 불꽃은 영웅 앞에서 후광처럼 터져, 등 뒤 카메라에 영웅의 모습이 그대로 남는다
      m.position.copy(c === 'sword' ? ZERO : c === 'mage' ? HALO : this.tip);
      m.material.uniforms.uT.value = since;
    }
    // 신수: 곁의 땅에서 치솟아 같은 곳을 노려보고, 기술과 함께 앞으로 뛰쳐나간다
    const { rise, leap } = loomAt(t), pack = this.pack.group;
    pack.visible = this.open && rise > .01 && leap < 1;
    if (!pack.visible) return;
    const at = LOOM[cls], grown = .39 + .61 * (this.level - 1) / 4, s = at.size * (.74 + at.bulk * this.level / 5) / grown;
    const now = s * (.6 + .4 * rise) * (1 + .1 * leap);
    pack.scale.setScalar(now);
    // 자라면 몸이 커져도 얼굴은 늘 같은 자리에 온다: 머리 높이에서 거꾸로 발 자리를 구한다
    const [base, pivot, tall] = HEAD[cls], foot = at.y - at.sink * (this.level - 1) / 4 - now * (base + pivot * (1 - grown) + tall * grown) - 1.6 * (1 - rise);
    pack.position.set(at.x * (1 - leap), foot * (1 - leap) + .5 * leap, at.z - (at.z + 9) * leap);
    pack.rotation.set(at.pitch * (1 - leap), at.yaw * (1 - leap), 0);
    this.pack.flank(clock, Math.max(.02, Math.min(1, rise)), ease(.05, .4, t), 1, .8 * Math.exp(-(((t - .24) / .12) ** 2)) + .5 * leap, .55 + 1.2 * leap, 1 - ease(.02, .2, t));
  }

  reset(): void {
    this.cls = null; this.t = Infinity;
    this.group.visible = this.gather.visible = this.pack.group.visible = false;
    for (const m of Object.values(this.bursts)) m.visible = false;
  }
}
const UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3(), HALO = new THREE.Vector3(0, 1.45, -1.5);
/** 곁에 일어서는 신수: x·z는 자리(-z가 앞), y는 얼굴 높이(다 자라 머리가 커지면 sink만큼 낮춘다), bulk: 자라며 더 커 보이는 몫. 카메라가 등 뒤에 있으므로 영웅과 겨누는 곳을 가리지 않게 옆 앞쪽이나 머리 위로 비켜 세운다. */
export const LOOM: Record<ClassId, { x: number; y: number; z: number; size: number; pitch: number; yaw: number; sink: number; bulk: number }> = {
  sword: { x: -2.9, y: 2, z: -2.2, size: .95, pitch: 0, yaw: -.42, sink: 0, bulk: .22 },
  archer: { x: -2, y: 3.7, z: -3.4, size: .9, pitch: .04, yaw: -.3, sink: .2, bulk: .05 },
  mage: { x: 1.7, y: 4.3, z: -4.2, size: 1.15, pitch: .75, yaw: .2, sink: .2, bulk: .2 },
  priest: { x: 2, y: 1.8, z: -2.4, size: .95, pitch: 0, yaw: .3, sink: 0, bulk: .2 },
};
/** 크기 1인 신수의 얼굴 높이: 바닥 자리, 어린 몸이 줄어드는 중심, 다 자란 얼굴(beasts.ts의 VERTEX·flank와 같은 셈). */
export const HEAD: Record<ClassId, readonly [number, number, number]> = { sword: [-.24, 1.18, 2.1], archer: [.97, 0, .75], mage: [.97, 0, .75], priest: [.83, 1.18, .8] };
