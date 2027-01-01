// 네 신수의 합동기가 낮게 날며 땅을 가르는 자국: 앞서 내달리는 금, 에너지파 밑에서 쩍 벌어지는 틈, 박자마다 앞으로 뻗는 가지 금과 솟는 바위판.
// 비행은 한 프레임에 수십 미터를 지나가므로 땅에 그대로 붙이면 무늬가 번쩍이기만 한다. 눈이 따라갈 수 있는 빠르기(FLOW)로 뒤로 흘린다.
// 원점은 에너지파의 머리 바로 아래 땅, 앞은 -z.
import * as THREE from 'three';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, uniforms, type FxColors } from './toon-fx';
import { simToWorld, yawOf } from './scene';

const RIFT: FxColors = { hot: 0xfffbe0, warm: 0xffc83a, deep: 0xf06a1c, ink: 0x1a1030 };
/** 무늬가 뒤로 흐르는 빠르기의 상한(m/s). 60프레임에서 한 프레임에 1.6m라 가지(7.5m)와 바위판(한쪽 4.2m) 간격보다 충분히 짧다. */
const FLOW = 96;
/** 금이 머리보다 앞서 나가는 거리와 뒤로 남는 거리, 가지가 닿는 옆 거리(m). */
const LEAD = 15, TAIL = 48, SIDE = 19;
const SLABS = 32, SLAB_GAP = 2.1;
/** 기술이 떠난 뒤 식어 닫히는 시간(초). */
const CLOSE = .55;
const BEATS = 3;

/** 틈과 바위판이 함께 쓰는 모양. s: 진행 거리(m), back: 머리에서 뒤로 잰 거리(m). */
const SHAPE = /* glsl */ `
uniform float uD, uFrom, uShut, uBeat[${BEATS}];
float H(float n, float k) { return h31(vec3(n, k * 5.3 + 1.7, k + 9.1)); }
float jag(float s, float k) { float i = floor(s); return mix(H(i, k), H(i + 1., k), s - i) * 2. - 1.; }
float centre(float s) { return 1.5 * jag(s * .19, 1.) + .6 * jag(s * .41, 2.); }
float gape(float s, float back) {
  float tip = smoothstep(-${LEAD}.0, -1., back), burst = smoothstep(-2., 3., back), heal = 1. - smoothstep(20., ${TAIL}.0, back);
  return (.16 * tip + .42 * tip * tip + 1.45 * burst) * heal * (.8 + .35 * jag(s * .47, 3.)) * uShut * step(uFrom, s);
}
/** 박자에 터진 자리 0..1과, 그 터짐이 퍼진 정도 */
float quake(float s, out float spread) {
  float k = 0.; spread = 0.;
  for (int i = 0; i < ${BEATS}; i++) {
    float near = 1. - smoothstep(3., 8.5, abs(s - uBeat[i])), g = clamp((uD - uBeat[i]) / 11., 0., 1.);
    if (near * g > k) { k = near * g; spread = g; }
  }
  return k;
}`;

const FLOOR_VERTEX = /* glsl */ `${VERT_HEAD}
void main() {
  vP = position; vUv = uv; vN = normal; vV = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  #include <logdepthbuf_vertex>
}`;
const FLOOR_FRAGMENT = /* glsl */ `${FRAG_HEAD}
${SHAPE}
uniform vec3 uDye[4];
void main() {
  float back = vP.z, s = uD - back, mid = centre(s), x = vP.x - mid;
  float wide = gape(s, back), best = (abs(x) - wide) * .86, room = max(.2, wide), lie = x / room;
  vec3 dye = uWarm;
  // 가지: 틈에서 앞쪽 비스듬히 내달린다
  float side = x < 0. ? 0. : 1., u = abs(x), gap = 7.5, base = floor((s - u * 1.05) / gap);
  for (float j = -1.; j < 2.5; j++) {
    float id = base + j, r = H(id, 11. + side), at = (id + .5 * r) * gap, spread;
    if (at < uFrom) continue;
    float q = quake(at, spread), run = smoothstep(-1., 7., uD - at);
    float reach = max((2.6 + 3.2 * H(id, 13. + side)) * run, ${SIDE}.0 * q * (.72 + .28 * r));
    float along = 1. - u / max(.01, reach);
    if (along <= 0.) continue;
    float lean = .9 + .3 * H(id, 15. + side);
    float w = (.26 + 1.05 * q) * pow(along, .7) * (.8 + .3 * jag(u * .9, 17.)) * (1. - smoothstep(16., ${TAIL}.0, uD - at)) * uShut;
    float off = (s - at - u * lean - 1.15 * jag(u * .42 + id * 7., 19.) * min(1., u * .4)) / 1.45, d = abs(off) - w;
    if (d < best) { best = d; room = max(.12, w); lie = -off / room; dye = q > .3 ? uDye[int(mod(id, 4.))] : uWarm; }
  }
  float heat = (1. - smoothstep(4., 34., back)) * uShut, flick = n3(vec3(s * .9, vP.x * .9, uTime * 7.));
  if (best > .24) {
    // 틈에서 새어 나온 빛이 땅을 물들인다
    float halo = exp(-(best - .24) * .55) * heat * .5 * smoothstep(-6., 2., back) * (1. - smoothstep(9., 19., abs(vP.x)));
    if (halo < .03) discard;
    gl_FragColor = vec4(mix(uWarm, uHot, .25), halo);
  } else {
    // 카메라 맞은편 벽이 보이고, 빛은 그 아래 바닥에서 올라온다
    float at = lie + (flick - .5) * .5, core = abs(at - .3);
    vec3 c = best > -.03 ? uInk : at < -.45 ? mix(vec3(.24, .13, .1), uDeep, .35 * heat) : core < .2 * heat ? mix(dye, uHot, .8) : core < .46 * heat + .06 ? dye : mix(uInk, uDeep, .5 * heat);
    gl_FragColor = vec4(mix(uInk, c, .25 + .75 * smoothstep(0., .3, heat)), 1.);
  }
  ${FRAG_TAIL}`;

/** 바위판: 땅거죽이 깨져 바깥으로 젖혀진 뾰족한 조각. hull이면 먹선 껍데기. */
const slabVertex = (hull: boolean): string => /* glsl */ `${VERT_HEAD}
attribute float lot;
varying float vTall;
${SHAPE}
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void main() {
  float span = ${(SLABS * SLAB_GAP).toFixed(2)}, raw = uD + 6. - lot * ${SLAB_GAP}, turn = floor(raw / span);
  float back = raw - turn * span - 6., s = uD - back, id = lot + turn * ${SLABS}.;
  float side = mod(lot, 2.) < .5 ? -1. : 1., r1 = H(id, 21.), r2 = H(id, 22.), r3 = H(id, 23.), spread;
  float q = quake(s, spread), k = clamp((back + 1.5) / 4., 0., 1.);
  float out_ = q * r3 * 11. * spread;
  float up = smoothstep(0., .7, k) * (1. + .3 * sin(3.1416 * k)) * (1. - smoothstep(24., 44., back)) * uShut * step(uFrom, s);
  float size = (.85 + 1.15 * r1 + q * (1.3 - .5 * r3)) * up;
  // 렌즈 앞의 바위판: 가장자리로 스치는 것은 그대로 두고, 가운데(에너지파의 머리)를 가리는 것과 렌즈를 삼키는 것만 줄인다
  vec3 eye = (modelViewMatrix * vec4(centre(s) + side * (1.5 + .9 * r2 + out_), size * .7, back - out_ * .9, 1.)).xyz;
  float off = (length(eye.xy) - size) / max(.1, -eye.z) * abs(projectionMatrix[1][1]);
  size *= max(smoothstep(3.5 * size, 6. * size, length(eye)), smoothstep(.35, .75, off)) * smoothstep(1.3 * size, 2. * size, length(eye));
  mat3 turnM = rz(-side * (.12 + .42 * r2 + .12 * q)) * ry(r3 * 6.28) * rx((r1 - .5) * .5);
  vec3 p = position;
  ${hull ? 'p += normalize(position - vec3(0., .45, 0.)) * .075 / max(.35, size);' : ''}
  p = turnM * (p * vec3(.95, 1.3, .8) * size);
  p += vec3(centre(s) + side * (1.5 + .9 * r2 + out_), -.25 * size, back - out_ * .9);
  vP = p; vUv = uv; vN = turnM * normal; vV = vec3(0.); vTall = position.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(size > .01 ? p : vec3(0., -9., 0.), 1.);
  #include <logdepthbuf_vertex>
}`;
const SLAB_FRAGMENT = /* glsl */ `${FRAG_HEAD}
varying float vTall;
void main() {
  float lit = dot(normalize(vN), normalize(vec3(-.3, .75, .12))) + (n3(vP * 1.3) - .5) * .25;
  vec3 c = lit > .5 ? vec3(.62, .44, .25) : lit > .12 ? vec3(.36, .22, .13) : vec3(.15, .085, .09);
  // 결을 따라 금이 간 바위
  if (abs(fract(vTall * 2.3 + .35 * n3(vP * 2.1)) - .5) < .045) c *= .45;
  // 밑동은 틈에서 올라온 빛을 받는다
  float glow = 1. - smoothstep(.1, .62, vTall);
  if (glow > .35 && lit < .5) c = glow > .75 ? uWarm : uDeep;
  gl_FragColor = vec4(c, 1.);
  ${FRAG_TAIL}`;
const HULL_FRAGMENT = /* glsl */ `${FRAG_HEAD}
void main() { gl_FragColor = vec4(uInk, 1.);
  ${FRAG_TAIL}`;

function slabGeometry(): THREE.InstancedBufferGeometry {
  const rock = new THREE.CylinderGeometry(.2, .6, 1.4, 5, 1).translate(0, .5, 0);
  const at = rock.getAttribute('position');
  for (let i = 0; i < at.count; i++) if (at.getY(i) > .5) at.setY(i, at.getY(i) + at.getX(i) * 1.6);
  const flat = rock.toNonIndexed();
  flat.computeVertexNormals();
  const g = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, flat.getAttribute(name));
  g.setAttribute('lot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SLABS }, (_, i) => i), 1));
  g.instanceCount = SLABS;
  return g;
}

export class GroundRift {
  readonly group = new THREE.Group();
  private readonly shape = {
    uD: { value: 0 }, uFrom: { value: 0 }, uShut: { value: 1 }, uBeat: { value: new Array<number>(BEATS).fill(-1e4) },
  };
  private turn = 0;
  private driven = false;

  constructor(parent: THREE.Object3D, dyes: readonly number[]) {
    const floor = new THREE.PlaneGeometry(SIDE * 2 + 4, LEAD + TAIL).rotateX(-Math.PI / 2).translate(0, 0, (TAIL - LEAD) / 2);
    const crack = new THREE.Mesh(floor, new THREE.ShaderMaterial({
      uniforms: uniforms(RIFT, { ...this.shape, uDye: { value: dyes.map((c) => new THREE.Color(c)) } }),
      vertexShader: FLOOR_VERTEX, fragmentShader: FLOOR_FRAGMENT, transparent: true, depthWrite: false,
    }));
    crack.position.y = .1;
    const rock = slabGeometry(), shared = uniforms(RIFT, this.shape);
    const slabs = new THREE.Mesh(rock, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: slabVertex(false), fragmentShader: SLAB_FRAGMENT }));
    const hull = new THREE.Mesh(rock, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: slabVertex(true), fragmentShader: HULL_FRAGMENT, side: THREE.BackSide }));
    for (const m of [crack, slabs, hull]) { m.frustumCulled = false; this.group.add(m); }
    this.group.visible = false;
    parent.add(this.group);
  }

  /** 새로 가르기 시작한다. */
  start(): void {
    const u = this.shape;
    u.uD.value = 0;
    u.uFrom.value = -4;
    u.uShut.value = 1;
    u.uBeat.value.fill(-1e4);
    this.beat();
  }

  /** 땅이 크게 터지는 박자. */
  beat(): void {
    this.shape.uBeat.value[this.turn++ % BEATS] = this.shape.uD.value + 2;
  }

  /** 기술의 머리가 (wx, wy)에서 speed(m/s)로 땅을 가른다. 매 프레임 부르고, 부르지 않으면 그 자리에서 닫힌다. */
  drive(wx: number, wy: number, bearing: number, speed: number, dt: number): void {
    simToWorld(wx, wy, this.group.position);
    this.group.rotation.y = yawOf(bearing);
    this.shape.uD.value += Math.min(speed, FLOW) * dt;
    this.shape.uShut.value = 1;
    this.group.visible = this.driven = true;
  }

  update(dt: number): void {
    if (!this.group.visible || dt <= 0) return;
    if (!this.driven) {
      const left = this.shape.uShut.value -= dt / CLOSE;
      if (left <= 0) this.group.visible = false;
    }
    this.driven = false;
  }
}
