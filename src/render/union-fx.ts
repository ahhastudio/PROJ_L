// 합동기의 큰 이펙트: 발동(솟구치는 기운·떠오르는 돌), 발사(앞으로 터지는 충격 고리). 명중의 폭발은 union-nova.ts.
// 모두 처음에 한 벌만 만들어 두고 다시 쓴다. 시간은 부르는 쪽이 실제 시간으로 정한다(sim이 멎은 동안에도 움직인다).
// 몸통은 반투명으로 겹치지 않고 색면을 오려 내어 깊이에 남긴다: 잉크선이 둘리고, 어두워지는 배경(stage-mood)에서 빛난다.
import * as THREE from 'three';
import type { Stage } from './scene';
import { simToWorld, yawOf } from './scene';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, shapeTexture, uniforms, type FxColors } from './toon-fx';

const c = (hot: number, warm: number, deep: number, ink: number): FxColors => ({ hot, warm, deep, ink });
/** 조합마다 다른 빛. 날아가는 기술 몸(union-bodies)의 주제색을 따른다. */
const PALETTES: Record<string, FxColors> = {
  sword_archer: c(0xf4fffb, 0x74f0cd, 0x178f92, 0x0b2347),
  sword_mage: c(0xfff6b8, 0xffa024, 0xe5331a, 0x430d1c),
  sword_priest: c(0xfffdea, 0xffcf55, 0xf2662e, 0x4d1636),
  archer_mage: c(0xfff3bd, 0xff8f33, 0xd42a55, 0x36103f),
  archer_priest: c(0xffffff, 0xa2ecff, 0x4b74ff, 0x17145a),
  mage_priest: c(0xfff8da, 0xffb84f, 0xb845d6, 0x2a0f4e),
  sword_archer_mage: c(0xfff6b8, 0xff8a1f, 0xd92b1d, 0x3e0c20),
  sword_archer_priest: c(0xfffde0, 0xffe04a, 0xff5f55, 0x47122f),
  sword_mage_priest: c(0xffffff, 0xffe45a, 0x7d55ff, 0x1d0f55),
  archer_mage_priest: c(0xffffff, 0xff9cc0, 0x5b67ff, 0x1c1056),
  sword_archer_mage_priest: c(0xffffff, 0xffdc6e, 0xf0458f, 0x1c0b4c),
};
export const unionPalette = (id: string): FxColors => PALETTES[id] ?? PALETTES.sword_mage;

export const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
export const ramp = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
export const out3 = (k: number): number => 1 - (1 - clamp01(k)) ** 3;
/** 발동하며 돌이 떠오르고 고리가 퍼진 정도 0..1(진행 k). 처음에 힘차게 치솟고 조금씩 느려지지만 끝까지 멈추지 않는다. */
export const auraRise = (k: number): number => { const t = clamp01(k); return t * (1.45 - .45 * t); };
/** 발동의 기운이 선 높이 0..1. since: 그 용사가 땅을 디딘 뒤 흐른 초. 디디기 전에는 없고, 디디는 순간 단숨에 다 솟은 뒤로는 자라지 않는다. */
export const auraTall = (since: number): number => out3(since / .2);
/** 기운이 저마다의 색에서 합쳐진 빛으로 물든 정도 0..1. 발치에서 불길 끝까지 한 번도 멎지 않고 고르게 차오른다. */
export const auraHeat = (k: number): number => { const t = clamp01((k - .06) / .86); return t * (.82 + .18 * t); };
/** 줄지어 나오는 고른 무작위(화면용, 판마다 같은 폭발이 되지 않게 seed를 더한다). */
export const rnd = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

const WHITE = new THREE.Color(1, 1, 1);
/** 용사 한 사람의 색으로만 타오르는 불길(밝은 심, 바탕, 그늘). 먹은 합동기의 것을 쓴다. dim: 어둡게 낮추는 배율 */
export function ownPalette(color: number, ink: number, dim = 1): FxColors {
  const warm = new THREE.Color(color).multiplyScalar(dim);
  return { hot: warm.clone().lerp(WHITE, .5 * dim).getHex(), warm: warm.getHex(), deep: warm.clone().multiplyScalar(.42).getHex(), ink };
}
/** 4인의 섬광과 불티: 어느 한 사람의 색도 아닌 흰빛 */
const PLAIN = { hot: 0xffffff, warm: 0xfff0c8, deep: 0xcfc3e6 };

type U = Record<string, THREE.IUniform>;
/** 실제 시간으로 도는 시계(초): 이펙트 시계(fxTime)는 컷인 동안 멎는다. */
export const clock = { value: 0 };
export interface Part { mesh: THREE.Mesh; u: U; }

export function part(geo: THREE.BufferGeometry, more: U, vertex: string, fragment: string, o: Partial<THREE.ShaderMaterialParameters> = {}): Part {
  const u = uniforms(PALETTES.sword_mage, { ...more, uTime: clock });
  const mat = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: `${VERT_HEAD}\n${vertex}`, fragmentShader: `${FRAG_HEAD}\n${fragment}`, side: THREE.DoubleSide, ...o,
  });
  mat.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, u };
}

export function paint(u: U, p: FxColors): void {
  (u.uHot.value as THREE.Color).setHex(p.hot);
  (u.uWarm.value as THREE.Color).setHex(p.warm);
  (u.uDeep.value as THREE.Color).setHex(p.deep);
  (u.uInk.value as THREE.Color).setHex(p.ink);
}

/** 카메라를 보는 판(크기는 mesh.scale). */
export const BILLBOARD = /* glsl */ `
void main() {
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  vec4 mv = modelViewMatrix * vec4(0.,0.,0.,1.);
  mv.xy += position.xy * length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

// ── 발동의 기운 ───────────────────────────────────────────────────

/** 깊이만 uBack(m)만큼 뒤로 미룬다. 곁에 붙어 선 동료의 얼굴을 옆 사람의 기운이 자르지 않는다. */
const SUNK_TAIL = VERT_TAIL.replace(/\}\s*$/, '#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\n  vFragDepth += uBack;\n#endif\n}');

/** 몸을 뒤에서 감싸 솟는 불꽃 기운. 뒷면만 그려 얼굴과 몸을 가리지 않는다. fine: 불길의 혀를 잘게 쪼개는 배율(크게 두를수록 크다). */
function makeAura(fine = 1): Part {
  return part(new THREE.CylinderGeometry(1, 1, 1, 40, 14, true).translate(0, .5, 0), { uRise: { value: 0 }, uSeed: { value: 0 }, uBack: { value: 0 }, uFine: { value: fine }, uHeat: { value: 1 }, uFlare: { value: 0 }, uPast: { value: [0, 1, 2].map(() => new THREE.Color()) } }, /* glsl */ `
uniform float uRise, uSeed, uTime, uBack;
void main() {
  float a = atan(position.x,position.z), y = uv.y;
  // 발치는 좁고 허리에서 부풀었다가 끝에서 모인다
  float girth = .74 + .42*sin(min(1.,y*1.25)*3.1416) - .3*y*y;
  float lick = n3(vec3(sin(a)*2.1,cos(a)*2.1,y*1.7-uTime*4.6)+uSeed);
  vec3 q = vec3(position.x*(girth+.34*(lick-.5)*y), position.y, position.z*(girth+.34*(lick-.5)*y));
${SUNK_TAIL}`, /* glsl */ `
uniform float uRise, uSeed, uFine, uHeat, uFlare;
uniform vec3 uPast[3];
void main() {
  float a = atan(vP.x,vP.z), y = vUv.y;
  float n = fbm(vec3(sin(a)*2.4*uFine,cos(a)*2.4*uFine,y*1.35*uFine-uTime*3.4)+uSeed);
  // 기운이 갈라져 오르는 혀: 위로 갈수록 가늘어진다
  float tongue = .5+.5*sin(a*7.*uFine+n*5.+uSeed);
  float body = (.35+.55*n+.22*tongue)*uRise - y*(.72+.12*(1.-tongue));
  if (body < 0.) discard;
  // 속을 한 색으로 채우지 않는다: 위로 달리는 붓결이 흰 심과 바탕색을 가른다
  float grain = n3(vec3(sin(a)*9.*uFine,cos(a)*9.*uFine,y*1.6*uFine-uTime*5.2)+uSeed);
  float core = body+.55*(grain-.5)+.3*uFlare;
  // 높이는 그대로 두고 색으로 차오른다: 제 색의 불길을 합쳐진 빛이 발치부터 물들이며 오르고, 그 경계가 하얗게 달아오른다
  float dyed = uHeat*1.52-.3-y+.34*(n-.5)+.13*(tongue-.5);
  core -= dyed > 0. ? .1-.08*smoothstep(.72,1.,uHeat) : .1;
  vec3 col = dyed > 0. ? (core > .62 ? uHot : core > .3 ? uWarm : core > .09 ? uDeep : uInk) : (core > .62 ? uPast[0] : core > .3 ? uPast[1] : core > .09 ? uPast[2] : uInk);
  if (abs(dyed-.02) < .032+.03*grain && core > .09) col = uHot;
  if (body < .04) col = uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`, { side: THREE.BackSide });
}

/** 땅에서 솟아 떠오르는 돌과 빛 조각(한 번에 그린다). */
const PEBBLES = 34;

/** 기운을 타고 휘돌며 치솟는 불티. 저마다 진행 방향으로 늘어난 작은 붓자국이다. */
const EMBERS = 46;
function makeEmbers(): Part {
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i < EMBERS; i++) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(x, y, i); uv.push((x + 1) / 2, (y + 1) / 2); }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(at.length), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return part(geo, { uSeed: { value: 0 }, uSpan: { value: 1 }, uPower: { value: 0 } }, /* glsl */ `
uniform float uTime, uSeed, uSpan, uPower;
varying float vHeat;
vec3 drift(float id, float u) {
  float a = h31(vec3(id,uSeed,1.))*6.2832 + u*(1.4+1.8*h31(vec3(id,uSeed,2.)));
  float r = (.55+.75*h31(vec3(id,uSeed,3.)))*(1.+.35*u);
  // 얼굴과 카메라 사이를 지나지 않게 등 뒤로만 돈다(앞은 -z)
  return vec3(sin(a)*(r+uSpan), 3.6*u*(.45+.75*h31(vec3(id,uSeed,4.))), .3+abs(cos(a))*r);
}
void main() {
  float id = position.z, u = fract(uTime*(.55+.75*h31(vec3(id,uSeed,5.)))+h31(vec3(id,uSeed,6.)));
  float life = sin(3.1416*pow(u,.6))*uPower;
  vec4 mv = modelViewMatrix*vec4(drift(id,u),1.);
  vec3 along = (modelViewMatrix*vec4(drift(id,u+.02),1.)).xyz-mv.xyz;
  vec2 dir = normalize(along.xy+vec2(1e-5,1e-4));
  float size = (.012+.026*h31(vec3(id,uSeed,7.)))*life;
  mv.xy += dir*position.y*size*3.6 + vec2(-dir.y,dir.x)*position.x*size;
  vHeat = u; vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
varying float vHeat;
void main() {
  vec2 p = abs(vUv*2.-1.);
  float d = p.x+p.y*p.y;
  if (d > 1.) discard;
  gl_FragColor = vec4(d < .5 ? uHot : vHeat < .6 ? uWarm : uDeep, 1.);
  ${FRAG_TAIL}`);
}

// ── 섬광 ──────────────────────────────────────────────────────────

/** 폭심 뒤로 뻗는 별 모양 섬광(카메라를 본다). */
export function makeRays(): Part {
  return part(new THREE.PlaneGeometry(2, 2), { uAge: { value: 0 }, uSeed: { value: 0 } }, BILLBOARD, /* glsl */ `
uniform float uAge, uSeed;
float spike(float a, float lanes, float seed) {
  float k = a*lanes, id = floor(k), h = h31(vec3(mod(id,lanes),seed,3.));
  float w = 1.-abs(fract(k)-.5)*2.;
  return pow(w,1.5)*(.28+.72*h);
}
void main() {
  vec2 p = vUv*2.-1.;
  float r = length(p), a = atan(p.y,p.x)/6.2831853+.5;
  float open = 1.-pow(1.-min(1.,uAge*3.2),3.), hollow = smoothstep(.3,1.,uAge);
  float reach = open*(.24+.76*max(spike(a,23.,uSeed),.72*spike(a+.013,41.,uSeed+4.)));
  if (r > reach || r < hollow*(.35+.65*reach)) discard;
  float k = r/reach;
  vec3 col = k < .46 ? uHot : k < .74 ? uWarm : k < .93 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 바닥에 눕힌 충격 고리의 모양과, 고리 한 장. */
export const flatRing = (): THREE.BufferGeometry => new THREE.RingGeometry(.6, 1, 64).rotateX(-Math.PI / 2);
export function ring(geo: THREE.BufferGeometry): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const r = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: shapeTexture('shock'), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  r.frustumCulled = false;
  return r;
}

export class UnionFx {
  private readonly flames: Part[] = [];
  /** 모두의 등 뒤에 하나로 선 큰 불길과, 기운이 한 번 더 터질 때의 섬광, 불티 */
  private readonly crown = makeAura(1.8);
  private readonly flare = makeRays();
  private readonly embers = makeEmbers();
  /** 땅을 훑는 고리: 뛰어내린 동료의 착지와 두 번째로 터지는 기운 */
  private readonly thuds: THREE.Mesh[] = [];
  private readonly auraRing: THREE.Mesh;
  private readonly pebbles: THREE.InstancedMesh;
  private readonly pebbleSeed = new Float32Array(PEBBLES * 4);
  private readonly ignition = new THREE.Group();
  private readonly muzzle = new THREE.Group();
  private readonly muzzleRays = makeRays();
  private readonly muzzleRings: THREE.Mesh[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();
  private seed = 1;
  private girth = 1;
  /** 합쳐진 빛에 물들지 않고 끝까지 저마다의 색으로 남는가 */
  private own = false;
  /** 기운마다 타오르기 시작하는 때(발동한 뒤 초)와, 보이는 기운의 수 */
  private readonly lit = [0, 0, 0, 0];
  private count = 0;

  constructor(private readonly stage: Stage) {
    for (let i = 0; i < 4; i++) {
      const a = makeAura();
      a.u.uSeed.value = i * 7.3;
      this.flames.push(a);
      this.ignition.add(a.mesh);
    }
    const ringGeo = flatRing();
    this.auraRing = ring(ringGeo);
    this.pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ fog: false }), PEBBLES);
    this.pebbles.frustumCulled = false;
    const grey = new THREE.Color();
    for (let i = 0; i < PEBBLES; i++) this.pebbles.setColorAt(i, grey.setHex(i % 3 ? 0x6a5a58 : 0x8d7a6a));
    this.ignition.add(this.auraRing, this.pebbles, this.crown.mesh, this.flare.mesh, this.embers.mesh);
    for (let i = 0; i < 4; i++) { const r = ring(ringGeo); r.position.y = .05 + i * .01; this.thuds.push(r); this.ignition.add(r); }

    const upright = new THREE.RingGeometry(.6, 1, 64);
    for (let i = 0; i < 3; i++) { const r = ring(upright); this.muzzleRings.push(r); this.muzzle.add(r); }
    this.muzzle.add(this.muzzleRays.mesh);

    this.ignition.visible = this.muzzle.visible = false;
    stage.origin.add(this.ignition, this.muzzle);
  }

  tick(dt: number): void { clock.value = (clock.value + dt) % 600; }

  // ── 발동 ──

  /** 기운을 켠다. (wx, wy): 주인공이 선 자리. 몸마다의 자리는 aura로 정한다. own: 저마다의 색을 끝까지 지킨다(뒤이어 저마다의 색으로 나뉜 컷이 오는 4인). */
  ignite(wx: number, wy: number, id: string, bearing: number, own = false): void {
    this.own = own;
    const pal = unionPalette(id);
    this.seed = Math.random() * 40;
    this.stage.place(this.ignition, wx, wy);
    for (const a of [...this.flames, this.crown]) paint(a.u, pal);
    for (const a of [this.flare, this.embers]) paint(a.u, own ? { ...pal, ...PLAIN } : pal);
    this.crown.u.uSeed.value = this.embers.u.uSeed.value = this.flare.u.uSeed.value = this.seed;
    this.before(this.crown, pal.deep, .5);
    (this.auraRing.material as THREE.MeshBasicMaterial).color.setHex(own ? PLAIN.warm : pal.warm);
    this.thuds.forEach((r) => { r.visible = false; (r.material as THREE.MeshBasicMaterial).color.setHex(own ? PLAIN.hot : pal.hot); });
    for (let i = 0; i < PEBBLES; i++) {
      const angle = rnd(i, this.seed) * Math.PI * 2, r = .5 + 2.7 * Math.sqrt(rnd(i, this.seed + 1));
      // 정면 카메라와 얼굴 사이에는 돌을 띄우지 않는다: 앞쪽에 놓인 돌은 대형 뒤로 넘긴다(화면 좌표의 앞 = sin, -cos)
      const fx = Math.sin(bearing), fz = -Math.cos(bearing), x = Math.cos(angle) * r, z = Math.sin(angle) * r, front = Math.max(0, x * fx + z * fz + .3);
      this.pebbleSeed.set([x - 2 * front * fx, z - 2 * front * fz, .5 + 1.5 * rnd(i, this.seed + 2), .025 + .075 * rnd(i, this.seed + 3) ** 2], i * 4);
    }
    this.ignition.visible = true;
  }

  /** i번째 기운을 주인공에게서 (dx, dy)m 떨어진 몸에 두른다(sim 방향). color: 합쳐지기 전 그 용사의 색, lit: 그 용사가 땅을 디디는 때(발동한 뒤 초). */
  aura(i: number, dx: number, dy: number, color: number, lit: number): void {
    const f = this.flames[i];
    if (!f) return;
    f.mesh.position.set(dx, 0, -dy);
    this.lit[i] = lit;
    this.before(f, color);
  }
  /** 합쳐진 빛에 물들기 전의 색(밝은 심, 바탕, 그늘). */
  private before(f: Part, color: number, dim = 1): void {
    const [hot, warm, deep] = f.u.uPast.value as THREE.Color[];
    const p = ownPalette(color, 0, dim);
    hot.setHex(p.hot); warm.setHex(p.warm); deep.setHex(p.deep);
  }
  /** 앞에서부터 n개만 보인다. */
  auras(n: number): void { this.count = n; }

  /** 대형 한가운데와 반폭(m): 하나로 솟는 불길과 불티가 모두를 감싼다. */
  gather(dx: number, dy: number, span: number, bearing: number): void {
    // 화면 좌표의 앞 = (sin, -cos): 큰 불길은 등 뒤에 선다
    this.crown.mesh.position.set(dx - Math.sin(bearing) * .5, 0, -dy + Math.cos(bearing) * .5);
    this.flare.mesh.position.set(dx - Math.sin(bearing) * 1.6, 1.1, -dy + Math.cos(bearing) * 1.6);
    this.embers.mesh.position.set(dx, 0, -dy);
    this.embers.mesh.rotation.y = -bearing;
    this.embers.u.uSpan.value = span * .6;
    this.girth = span + 1;
  }

  /** i번째 고리: 땅에 닿은 뒤 t초(아직이면 음수), reach: 퍼지는 거리(m). (dx, dy): 주인공에게서 떨어진 자리. */
  thud(i: number, dx: number, dy: number, t: number, reach: number): void {
    const r = this.thuds[i], k = t / .42;
    r.visible = k >= 0 && k < 1;
    if (!r.visible) return;
    r.position.x = dx; r.position.z = -dy;
    r.scale.setScalar(reach * (.15 + .85 * out3(k)));
    (r.material as THREE.MeshBasicMaterial).opacity = (1 - k) ** 1.4;
  }

  /** 기운을 몸들보다 d(m)만큼 뒤에 그린다. */
  sink(d: number): void { for (const f of this.flames) f.u.uBack.value = d; }

  /**
   * 발동 진행 k 0..1, t: 발동한 뒤 초. 기운은 용사가 저마다 땅을 디디는 순간 단숨에 솟아 끝까지 높이 서 있고, 2·3인은 저마다의 색이던 불길이 발치부터 합쳐진 빛으로 물들어 오른다.
   * burst: 한 번 더 터지는 때(k), since: 그 뒤 흐른 초(그 전에는 음수), shock: 그 충격 0..1(불길이 번쩍 밝아진다).
   */
  igniting(k: number, t: number, burst = .46, since = -1, shock = 0): void {
    // 돌과 고리, 불티는 첫 용사가 디딜 때부터, 모두를 감싸는 큰 불길은 마지막 용사가 디딜 때 솟는다
    const lit = this.lit.slice(0, Math.max(1, this.count)), first = t - Math.min(...lit), all = auraTall(t - Math.max(...lit)), begun = first > 0;
    const rise = begun ? auraRise(k) : 0, joint = clamp01((k - burst) / (1 - burst));
    for (const a of [...this.flames, this.crown]) { a.u.uHeat.value = this.own ? 0 : auraHeat(k); a.u.uFlare.value = this.own ? .4 * shock : shock; }
    this.flames.forEach((a, i) => {
      const tall = auraTall(t - this.lit[i]);
      a.u.uRise.value = .92;
      a.mesh.visible = i < this.count && tall > 0;
      a.mesh.scale.set(.86 * (.7 + .3 * tall), 4.3 * tall + .01, .86 * (.7 + .3 * tall));
    });
    this.crown.u.uRise.value = .84;
    this.crown.mesh.visible = !this.own && all > 0;
    this.crown.mesh.scale.set(this.girth * 1.12, 6.2 * all + .01, this.girth * .8);
    this.crown.mesh.rotation.y = this.embers.mesh.rotation.y;
    this.flare.mesh.visible = since > 0 && since < .5;
    this.flare.u.uAge.value = clamp01(since / .5);
    this.flare.mesh.scale.setScalar(2.2 + 3.6 * out3(since / .16));
    this.embers.u.uPower.value = clamp01(first / .4) * (.7 + .8 * shock + .3 * joint);
    this.auraRing.visible = begun;
    this.auraRing.position.y = .06;
    this.auraRing.scale.setScalar(.6 + 5.6 * rise);
    (this.auraRing.material as THREE.MeshBasicMaterial).opacity = .95 * (1 - clamp01(k)) ** 1.5;
    for (let i = 0; i < PEBBLES; i++) {
      const [x, z, up, size] = this.pebbleSeed.subarray(i * 4, i * 4 + 4);
      const lift = begun ? clamp01((k - .1 * rnd(i, 5)) * 1.11) * clamp01(first / .3) : 0;
      this.p.set(x, .03 + up * 1.75 * auraRise(lift), z);
      this.q.setFromEuler(this.e.set(lift * 5 * rnd(i, 6), i, lift * 4 * rnd(i, 7)));
      this.pebbles.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(size)));
    }
    this.pebbles.instanceMatrix.needsUpdate = true;
  }

  quench(): void { this.ignition.visible = false; }

  // ── 발사 ──

  /** 무기 앞에서 터지는 충격. h: 높이(m). */
  burst(wx: number, wy: number, h: number, bearing: number, id: string): void {
    const pal = unionPalette(id);
    this.stage.place(this.muzzle, wx, wy, h);
    this.muzzle.rotation.y = yawOf(bearing);
    paint(this.muzzleRays.u, pal);
    this.muzzleRays.u.uSeed.value = Math.random() * 30;
    this.muzzleRings.forEach((r, i) => (r.material as THREE.MeshBasicMaterial).color.setHex(i % 2 ? pal.hot : pal.warm));
    this.muzzle.visible = true;
  }

  /** 발사한 뒤 t초. */
  /** hush: 흑백 컷이 찍히는 동안에는 카메라 앞을 지나는 고리가 얼굴을 자르지 않게 감춘다. */
  bursting(t: number, hush = false): void {
    const k = t / .42;
    if (k >= 1) { this.muzzle.visible = false; return; }
    this.muzzleRays.u.uAge.value = k;
    this.muzzleRays.mesh.scale.setScalar(1.4 + 3.4 * out3(k * 2));
    this.muzzleRings.forEach((r, i) => {
      const e = clamp01((k - i * .09) * 1.25);
      r.visible = e > 0 && !hush;
      r.position.z = -(.3 + i * .5 + 1.6 * out3(e));
      r.scale.setScalar(.35 + (2.3 - i * .4) * out3(e));
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - e) ** 1.2;
    });
  }

  /** 폭심(화면 좌표, stage.origin 밖의 세계 기준). */
  center(wx: number, wy: number, h: number, out: THREE.Vector3): THREE.Vector3 {
    return simToWorld(wx, wy, out, h).add(this.stage.origin.position);
  }

  hide(): void { this.ignition.visible = this.muzzle.visible = false; }
}

