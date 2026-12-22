// 합동기의 큰 이펙트: 발동(솟구치는 기운·떠오르는 돌), 발사(앞으로 터지는 충격 고리), 명중(다층 폭발).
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

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const ramp = (a: number, b: number, v: number): number => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const out3 = (k: number): number => 1 - (1 - clamp01(k)) ** 3;
/** 발동의 기운이 솟은 높이 0..1(진행 k). 처음에 힘차게 치솟고 조금씩 느려지지만 끝까지 멈추지 않는다. */
export const auraRise = (k: number): number => { const t = clamp01(k); return t * (1.45 - .45 * t); };
/** 줄지어 나오는 고른 무작위(화면용, 판마다 같은 폭발이 되지 않게 seed를 더한다). */
const rnd = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

type U = Record<string, THREE.IUniform>;
/** 실제 시간으로 도는 시계(초): 이펙트 시계(fxTime)는 컷인 동안 멎는다. */
const clock = { value: 0 };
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
  return part(new THREE.CylinderGeometry(1, 1, 1, 40, 14, true).translate(0, .5, 0), { uRise: { value: 0 }, uSeed: { value: 0 }, uBack: { value: 0 }, uFine: { value: fine } }, /* glsl */ `
uniform float uRise, uSeed, uTime, uBack;
void main() {
  float a = atan(position.x,position.z), y = uv.y;
  // 발치는 좁고 허리에서 부풀었다가 끝에서 모인다
  float girth = .74 + .42*sin(min(1.,y*1.25)*3.1416) - .3*y*y;
  float lick = n3(vec3(sin(a)*2.1,cos(a)*2.1,y*1.7-uTime*4.6)+uSeed);
  vec3 q = vec3(position.x*(girth+.34*(lick-.5)*y), position.y, position.z*(girth+.34*(lick-.5)*y));
${SUNK_TAIL}`, /* glsl */ `
uniform float uRise, uSeed, uFine;
void main() {
  float a = atan(vP.x,vP.z), y = vUv.y;
  float n = fbm(vec3(sin(a)*2.4*uFine,cos(a)*2.4*uFine,y*1.35*uFine-uTime*3.4)+uSeed);
  // 기운이 갈라져 오르는 혀: 위로 갈수록 가늘어진다
  float tongue = .5+.5*sin(a*7.*uFine+n*5.+uSeed);
  float body = (.35+.55*n+.22*tongue)*uRise - y*(.72+.12*(1.-tongue));
  if (body < 0.) discard;
  // 속을 한 색으로 채우지 않는다: 위로 달리는 붓결이 흰 심과 바탕색을 가른다
  float grain = n3(vec3(sin(a)*9.*uFine,cos(a)*9.*uFine,y*1.6*uFine-uTime*5.2)+uSeed);
  float core = body+.55*(grain-.5);
  vec3 col = core > .62 ? uHot : core > .3 ? uWarm : core > .09 ? uDeep : uInk;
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

// ── 명중의 폭발 ───────────────────────────────────────────────────

const LUMPS = 104;

/** 불덩이가 식어 연기가 되는 뭉게구름. 덩이마다 aData = 씨앗, 나이(0 불 → 1 재), 폭심의 빛. */
function makeLumps(): { mesh: THREE.InstancedMesh; u: U; data: THREE.InstancedBufferAttribute } {
  const geo = new THREE.IcosahedronGeometry(1, 5);
  const data = new THREE.InstancedBufferAttribute(new Float32Array(LUMPS * 3), 3);
  data.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aData', data);
  const u = uniforms(PALETTES.sword_mage, { uTime: clock, uLit: { value: new THREE.Color(0xd9c3c4) }, uShade: { value: new THREE.Color(0x4a3a5c) } });
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `${VERT_HEAD}
attribute vec3 aData;
varying vec3 vData, vWorldN;
varying float vBump;
void main() {
  vec3 d = normalize(position);
  vec3 at = d*1.75 + aData.x*19. + vec3(0.,-aData.y*1.1,0.);
  // 둥근 봉우리들이 날카로운 골로 맞닿는 뭉게구름
  float b = min(1.,abs(n3(at)*2.-1.)*2.1);
  float s = min(1.,abs(n3(at*2.2+5.)*2.-1.)*1.9);
  vBump = .66*sqrt(b)+.34*sqrt(s);
  vec3 q = d*(.7+.24*sqrt(b)+.12*sqrt(s));
  vData = aData; vP = d; vUv = uv;
  mat3 turn = mat3(instanceMatrix);
  vWorldN = normalize(mat3(modelMatrix)*turn*d);
  vN = normalize(mat3(viewMatrix)*vWorldN);
  vec4 mv = modelViewMatrix*instanceMatrix*vec4(q,1.);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
varying vec3 vData, vWorldN;
varying float vBump;
uniform vec3 uLit, uShade;
void main() {
  float age = vData.y;
  float tear = n3(vP*3.3+vData.x*31.);
  if (tear < (age-.8)*4.) discard;
  // 골이 뜨겁고 봉우리가 먼저 식는다. 위에서 내리는 빛과 폭심의 빛
  float sun = dot(vWorldN,normalize(vec3(-.35,.82,.4)));
  float heat = 1.1-age*2.25+(.66-vBump)*1.15+vData.z*(.42-.36*vWorldN.y);
  float grain = n3(vP*8.+vData.x*11.)-.5;
  float tone = sun*.75+(vBump-.5)*1.1+grain*.13;
  vec3 smoke = tone > .5 ? uLit : tone > .12 ? mix(uLit,uShade,.45) : uShade;
  vec3 col = heat > .98 ? uHot : heat > .6 ? uWarm : heat > .3 ? uDeep : heat > .19 ? uInk : smoke;
  float face = dot(normalize(vN),normalize(vV));
  if ((face < .17 || vBump < .3) && heat <= .6) col = uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, LUMPS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return { mesh, u, data };
}

/** 폭심에서 부푸는 빛의 껍질: 테두리와 갈라진 번개만 남기고 가운데를 비운다. */
function makeShell(): Part {
  return part(new THREE.IcosahedronGeometry(1, 7), { uAge: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  vec3 d = normalize(position);
  vec3 q = d*(1.+.09*(n3(d*3.+uSeed+vec3(0.,uAge*3.,0.))-.5));
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  vec3 d = normalize(vP);
  float rim = 1.-abs(dot(normalize(vN),normalize(vV)));
  float beat = floor(uTime*17.);
  float bolt = abs(fbm(d*3.6+uSeed+beat*2.7)-.5);
  float vein = abs(n3(d*9.+uSeed-beat*1.9)-.5);
  float n = fbm(d*2.6+uSeed+vec3(0.,-uAge*2.4,0.));
  float gone = smoothstep(.2,1.,uAge);
  float band = rim+.3*(n-.5)-gone*.62;
  bool arc = bolt < .017*(1.-gone) || (vein < .02 && bolt < .06);
  // 껍질은 붓으로 그은 둥근 테두리, 안쪽에는 흐르는 획만 듬성듬성
  float swirl = fract(n*4.5+d.y*1.6-uAge*1.7);
  bool stroke = swirl < .13*(1.-gone) && rim > .34;
  if (band < .7 && !arc && !stroke) discard;
  vec3 col = arc || band > .9 ? uHot : band > .77 || stroke ? uWarm : uDeep;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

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

/** 하늘로 꽂히는 빛기둥(세로 축만 고정하고 카메라를 본다). scale = 반폭, 높이. */
function makePillar(): Part {
  return part(new THREE.PlaneGeometry(2, 1, 1, 24).translate(0, .5, 0), { uAge: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed, uTime;
void main() {
  vec4 foot = modelViewMatrix*vec4(0.,position.y,0.,1.);
  vec3 up = normalize(modelViewMatrix[1].xyz);
  vec3 side = normalize(cross(up,-foot.xyz));
  float flare = 1.+1.5*exp(-uv.y*13.);
  foot.xyz += side*position.x*length(modelMatrix[0].xyz)*flare;
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*foot;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  float x = abs(vUv.x*2.-1.), y = vUv.y;
  float n = fbm(vec3(vUv.x*5.,y*9.-uTime*7.,uSeed));
  float thin = smoothstep(.45,1.,uAge);
  float w = 1.-x-.34*(n-.32)-thin*(.62+.5*n)-smoothstep(.75,1.,y)*.6;
  if (w < 0.) discard;
  float flow = fract(vUv.x*9.+n*2.5);
  vec3 col = w > .3 ? uHot : w > .14 ? uWarm : uDeep;
  if (w > .3 && flow < .1) col = uWarm;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 땅을 훑고 퍼지는 충격파의 벽. */
function makeSkirt(): Part {
  return part(new THREE.CylinderGeometry(1, .93, 1, 96, 5, true).translate(0, .5, 0), { uAge: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  float a = atan(position.x,position.z);
  float curl = n3(vec3(sin(a)*9.,cos(a)*9.,uSeed+uAge*2.));
  vec3 q = vec3(position.x*(1.+.13*uv.y*curl),position.y*(.55+.75*curl),position.z*(1.+.13*uv.y*curl));
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  float a = atan(vP.x,vP.z), y = vUv.y;
  float n = fbm(vec3(sin(a)*13.,cos(a)*13.,y*1.1+uSeed-uAge*3.));
  float fang = pow(abs(fract(a*9.5+n*1.6)-.5)*2.,1.6);
  float body = .12+.62*n+.42*fang-y*.95-uAge*uAge*1.05;
  if (body < 0.) discard;
  vec3 col = body > .46 ? uHot : body > .27 ? uWarm : body > .07 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 폭심에서 땅이 갈라지며 새어 나오는 빛. */
function makeCracks(): Part {
  return part(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), { uAge: { value: 0 }, uSeed: { value: 0 }, uGrow: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  vec3 q = position;
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uSeed, uGrow;
void main() {
  vec2 p = vP.xz;
  float r = length(p), a = atan(p.y,p.x);
  float bend = (n3(vec3(p*5.,uSeed))-.5)*1.1+(n3(vec3(p*13.,uSeed+3.))-.5)*.35;
  float k = (a/6.2831853+.5)*17., id = mod(floor(k+bend),17.);
  float off = abs(fract(k+bend)-.5)*r*.37;
  float len = uGrow*(.42+.58*h31(vec3(id,uSeed,1.)));
  float w = .017*(1.-r/max(.01,len));
  float fork = abs(n3(vec3(p*6.5,uSeed+9.))-.5)*.12;
  bool hot = off < w || (fork < w*.32 && r < len*.8);
  bool rim = off < w*2.2+.003 && r < len;
  float soot = r-uGrow*(.42+.13*n3(vec3(a*3.,uSeed,2.)));
  if (!hot && !rim && soot > 0.) discard;
  float cool = uAge;
  vec3 col = hot ? (cool < .45 ? uHot : cool < .75 ? uWarm : uDeep) : uInk;
  gl_FragColor = vec4(col, hot ? 1.-smoothstep(.85,1.,cool) : (rim ? .9 : .62*smoothstep(0.,.1,-soot))*(1.-smoothstep(.8,1.,cool)));
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
}

/** 명중 연출 전체 길이(실제 초). */
export const NOVA_SECONDS = 3;

export class UnionFx {
  private readonly flames: Part[] = [];
  /** 기운이 한 번 더 터질 때 모두의 등 뒤에서 하나로 솟는 큰 불길과 그 섬광, 불티 */
  private readonly crown = makeAura(1.8);
  private readonly flare = makeRays();
  private readonly embers = makeEmbers();
  /** 땅을 훑는 고리: 뛰어내린 동료의 착지와 두 번째로 터지는 기운 */
  private readonly thuds: THREE.Mesh[] = [];
  private readonly auraRing: THREE.Mesh;
  private readonly pebbles: THREE.InstancedMesh;
  private readonly pebbleSeed = new Float32Array(PEBBLES * 4);
  private readonly ignition = new THREE.Group();
  private readonly nova = new THREE.Group();
  private readonly lumps = makeLumps();
  private readonly shell = makeShell();
  private readonly shell2 = makeShell();
  private readonly rays = makeRays();
  private readonly pillar = makePillar();
  private readonly skirts = [makeSkirt(), makeSkirt()];
  private readonly cracks = makeCracks();
  private readonly rings: THREE.Mesh[] = [];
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
  private radius = 15;
  private air = false;

  constructor(private readonly stage: Stage) {
    for (let i = 0; i < 4; i++) {
      const a = makeAura();
      a.u.uSeed.value = i * 7.3;
      this.flames.push(a);
      this.ignition.add(a.mesh);
    }
    const ringGeo = new THREE.RingGeometry(.6, 1, 64).rotateX(-Math.PI / 2);
    const ring = (geo: THREE.BufferGeometry): THREE.Mesh => {
      const r = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: shapeTexture('shock'), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      r.frustumCulled = false;
      return r;
    };
    this.auraRing = ring(ringGeo);
    this.pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ fog: false }), PEBBLES);
    this.pebbles.frustumCulled = false;
    const grey = new THREE.Color();
    for (let i = 0; i < PEBBLES; i++) this.pebbles.setColorAt(i, grey.setHex(i % 3 ? 0x6a5a58 : 0x8d7a6a));
    this.ignition.add(this.auraRing, this.pebbles, this.crown.mesh, this.flare.mesh, this.embers.mesh);
    for (let i = 0; i < 4; i++) { const r = ring(ringGeo); r.position.y = .05 + i * .01; this.thuds.push(r); this.ignition.add(r); }

    for (let i = 0; i < 3; i++) { const r = ring(ringGeo); this.rings.push(r); this.nova.add(r); }
    this.cracks.mesh.renderOrder = -1;
    this.nova.add(this.lumps.mesh, this.shell.mesh, this.shell2.mesh, this.rays.mesh, this.pillar.mesh, this.cracks.mesh, ...this.skirts.map((x) => x.mesh));

    const upright = new THREE.RingGeometry(.6, 1, 64);
    for (let i = 0; i < 3; i++) { const r = ring(upright); this.muzzleRings.push(r); this.muzzle.add(r); }
    this.muzzle.add(this.muzzleRays.mesh);

    this.ignition.visible = this.nova.visible = this.muzzle.visible = false;
    stage.origin.add(this.ignition, this.nova, this.muzzle);
  }

  tick(dt: number): void { clock.value = (clock.value + dt) % 600; }

  // ── 발동 ──

  /** 기운을 켠다. (wx, wy): 주인공이 선 자리. 몸마다의 자리는 aura로 정한다. */
  ignite(wx: number, wy: number, id: string, bearing: number): void {
    const pal = unionPalette(id);
    this.seed = Math.random() * 40;
    this.stage.place(this.ignition, wx, wy);
    for (const a of [...this.flames, this.crown, this.flare, this.embers]) { paint(a.u, pal); }
    this.crown.u.uSeed.value = this.embers.u.uSeed.value = this.flare.u.uSeed.value = this.seed;
    (this.auraRing.material as THREE.MeshBasicMaterial).color.setHex(pal.warm);
    this.thuds.forEach((r) => { r.visible = false; (r.material as THREE.MeshBasicMaterial).color.setHex(pal.hot); });
    for (let i = 0; i < PEBBLES; i++) {
      const angle = rnd(i, this.seed) * Math.PI * 2, r = .5 + 2.7 * Math.sqrt(rnd(i, this.seed + 1));
      // 정면 카메라와 얼굴 사이에는 돌을 띄우지 않는다: 앞쪽에 놓인 돌은 대형 뒤로 넘긴다(화면 좌표의 앞 = sin, -cos)
      const fx = Math.sin(bearing), fz = -Math.cos(bearing), x = Math.cos(angle) * r, z = Math.sin(angle) * r, front = Math.max(0, x * fx + z * fz + .3);
      this.pebbleSeed.set([x - 2 * front * fx, z - 2 * front * fz, .5 + 1.5 * rnd(i, this.seed + 2), .025 + .075 * rnd(i, this.seed + 3) ** 2], i * 4);
    }
    this.ignition.visible = true;
  }

  /** i번째 기운을 주인공에게서 (dx, dy)m 떨어진 몸에 두른다(sim 방향). */
  aura(i: number, dx: number, dy: number): void { this.flames[i]?.mesh.position.set(dx, 0, -dy); }
  /** 앞에서부터 n개만 보인다. */
  auras(n: number): void { this.flames.forEach((a, i) => { a.mesh.visible = i < n; }); }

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
   * 발동 진행 k 0..1. 기운은 중간에 멎지 않고 끝까지 한 번에 솟는다. burst: 한 번 더 터지는 때(k), since: 그 뒤 흐른 초(그 전에는 음수), shock: 그 충격 0..1.
   * 터질 때 몸마다의 기운은 옆으로 왈칵 부풀고, 모두의 등 뒤에서 큰 불길 하나가 솟아 이어 붙는다.
   */
  igniting(k: number, burst = .46, since = -1, shock = 0): void {
    const rise = auraRise(k);
    for (const a of this.flames) {
      const wide = .66 + .2 * rise + .26 * shock;
      a.u.uRise.value = .4 + .52 * rise + .2 * shock;
      a.mesh.scale.set(wide, 4.3 * rise + .01, wide);
    }
    const joint = clamp01((k - burst) / (1 - burst)), swell = joint * (1.7 - .7 * joint);
    this.crown.mesh.visible = joint > 0;
    this.crown.u.uRise.value = .34 + .5 * swell;
    this.crown.mesh.scale.set(this.girth * (.82 + .3 * swell), 6.2 * swell + .01, this.girth * (.6 + .2 * swell));
    this.crown.mesh.rotation.y = this.embers.mesh.rotation.y;
    this.flare.mesh.visible = since > 0 && since < .5;
    this.flare.u.uAge.value = clamp01(since / .5);
    this.flare.mesh.scale.setScalar(2.2 + 3.6 * out3(since / .16));
    this.embers.u.uPower.value = Math.min(1, k * 3) * (.7 + .8 * shock + .3 * joint);
    this.auraRing.position.y = .06;
    this.auraRing.scale.setScalar(.6 + 5.6 * rise);
    (this.auraRing.material as THREE.MeshBasicMaterial).opacity = .95 * (1 - clamp01(k)) ** 1.5;
    for (let i = 0; i < PEBBLES; i++) {
      const [x, z, up, size] = this.pebbleSeed.subarray(i * 4, i * 4 + 4);
      const lift = clamp01((k - .1 * rnd(i, 5)) * 1.11);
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

  // ── 명중 ──

  /** 폭발을 놓는다. h: 터진 높이(m), radius: 보이는 반지름(m). */
  detonate(wx: number, wy: number, h: number, radius: number, id: string): void {
    const pal = unionPalette(id);
    this.seed = Math.random() * 40;
    this.radius = radius;
    this.air = h > radius * .8;
    this.stage.place(this.nova, wx, wy, this.air ? h : 0);
    for (const x of [this.lumps, this.shell, this.shell2, this.rays, this.pillar, this.cracks, ...this.skirts]) paint(x.u, pal);
    for (const x of [this.shell, this.shell2, this.rays, this.pillar, this.cracks, ...this.skirts]) x.u.uSeed.value = this.seed;
    this.shell2.u.uSeed.value = this.seed + 11;
    this.skirts[1].u.uSeed.value = this.seed + 5;
    (this.lumps.u.uShade.value as THREE.Color).setHex(pal.ink).lerp(new THREE.Color(0x63506f), .72);
    (this.lumps.u.uLit.value as THREE.Color).setHex(pal.warm).lerp(new THREE.Color(0xc9b4bf), .88);
    this.rings.forEach((r, i) => (r.material as THREE.MeshBasicMaterial).color.setHex([pal.hot, pal.warm, pal.deep][i]));
    this.nova.visible = true;
    this.novaAt(0);
  }

  get exploding(): boolean { return this.nova.visible; }

  /** 명중한 뒤 t초(실제 시간), freeze: 멎어 있는 시간. */
  novaAt(t: number, freeze = 0): void {
    if (!this.nova.visible) return;
    if (t >= NOVA_SECONDS) { this.nova.visible = false; return; }
    const R = this.radius, s = Math.max(0, t - freeze), ground = !this.air;
    const y0 = ground ? R * .1 : 0;

    // 빛의 껍질: 멎은 동안 응축했다가 터진다
    const grow = 1 - Math.exp(-s / .13), a1 = clamp01(s / .72), a2 = clamp01((s - .1) / .85);
    this.shell.mesh.visible = a1 < 1;
    this.shell.mesh.position.y = y0;
    this.shell.mesh.scale.setScalar(R * (.16 + .2 * clamp01(t / Math.max(.01, freeze)) + .78 * grow));
    this.shell.u.uAge.value = a1;
    this.shell2.mesh.visible = a2 > 0 && a2 < 1;
    this.shell2.mesh.position.y = y0;
    this.shell2.mesh.scale.setScalar(R * (.3 + 1.25 * out3(a2)));
    this.shell2.u.uAge.value = a2;

    const ray = clamp01(t / (freeze + .5));
    this.rays.mesh.visible = ray < 1;
    this.rays.mesh.position.y = R * .3;
    this.rays.mesh.scale.setScalar(R * (1.5 + 1.1 * grow));
    this.rays.u.uAge.value = ray;

    const beam = clamp01((s - .03) / 1.05);
    this.pillar.mesh.visible = ground && beam > 0 && beam < 1;
    this.pillar.mesh.scale.set(R * (.13 + .22 * out3(beam * 5) - .12 * beam), R * 7 * out3(beam * 6) + .01, 1);
    this.pillar.u.uAge.value = beam;

    this.skirts.forEach((x, i) => {
      const k = clamp01((s - i * .12) / (.7 + .2 * i));
      x.mesh.visible = ground && k > 0 && k < 1;
      const r = R * (.35 + (1.15 + .35 * i) * out3(k));
      x.mesh.scale.set(r, R * (.34 - .1 * i) * (1 - .4 * k), r);
      x.u.uAge.value = k;
    });
    this.rings.forEach((x, i) => {
      const k = clamp01((s - i * .07) / (.6 + i * .15));
      x.visible = k > 0 && k < 1;
      x.position.y = ground ? .14 + i * .05 : 0;
      x.scale.setScalar(R * (.3 + (2.1 + i * .55) * out3(k)));
      (x.material as THREE.MeshBasicMaterial).opacity = (1 - k) ** 1.3;
    });
    this.cracks.mesh.visible = ground;
    this.cracks.mesh.position.y = .1;
    this.cracks.mesh.scale.setScalar(R * 1.45);
    this.cracks.u.uGrow.value = .25 + .75 * out3(s / .35);
    this.cracks.u.uAge.value = clamp01(t / NOVA_SECONDS);

    this.lumpsAt(s, R);
  }

  /** 뭉게구름의 자리: 바닥을 구르는 고리(40) → 폭심 덩이(20) → 솟는 기둥(18) → 버섯 갓(26). */
  private lumpsAt(s: number, R: number): void {
    const d = this.lumps.data, seed = this.seed;
    for (let i = 0; i < LUMPS; i++) {
      const j = rnd(i, seed), k = rnd(i, seed + 1), l = rnd(i, seed + 2);
      let life: number, size: number, x = 0, y = 0, z = 0, glow = 0;
      if (i < 40) {
        const born = .02 + .14 * j, t = s - born, big = i % 4 === 0;
        life = t / (.95 + .75 * k);
        const a = (i / 40) * Math.PI * 2 + j * .6, r = R * (.25 + (.62 + .62 * k) * out3(t / 1.15));
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        y = R * (.04 + (big ? .16 : .09) * (.4 + l) * out3(t / .8));
        size = R * (big ? .13 + .07 * l : .06 + .08 * l) * (.35 + .65 * out3(t / .45));
        glow = .6 * (1 - out3(t / 1.1));
        if (this.air) y += (j - .5) * R;
      } else if (i < 60) {
        const born = .1 * j, t = s - born, a = j * 40 + i, r = R * .4 * Math.sqrt(k) * out3(t / .3);
        life = t / (1.45 + .7 * l);
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        y = R * (.1 + (.12 + .45 * l) * out3(t / .55));
        size = R * (.15 + .17 * k) * (.25 + .75 * out3(t / .28));
        glow = 1 - out3(t / 1.25);
      } else if (i < 78) {
        const n = (i - 60) / 18, born = .1 + .28 * n, t = s - born, a = i * 2.4 + t * 1.2, r = R * (.07 + .12 * k);
        life = t / (1.8 + .55 * l);
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        y = R * (.2 + (.25 + .85 * n) * out3(t / 1.3));
        size = R * (.1 + .1 * j) * (.3 + .7 * out3(t / .4));
        glow = .9 * (1 - out3(t / 1.35));
      } else {
        const born = .14 + .14 * j, t = s - born, a = ((i - 78) / 26) * Math.PI * 4 + k, r = R * (.1 + .5 * out3((t - .1) / 1.3)) * (.35 + .65 * l);
        life = t / (2 + .5 * k);
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        y = R * (.35 + (.95 + .28 * j) * out3(t / 1.15) - .2 * l * l);
        size = R * (.13 + .13 * j) * (.3 + .7 * out3(t / .6));
        glow = 1 - out3(t / 1.5);
      }
      const on = life > 0 && life < 1;
      this.p.set(x, y, z);
      this.q.setFromEuler(this.e.set(j * 6 + s * (.5 - k), k * 6, l * 6 + s * .4 * (.5 - j)));
      this.lumps.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(on ? size * (1 - .75 * ramp(.6, 1, life)) : 0)));
      d.setXYZ(i, j, clamp01(life), glow * ramp(1, .5, life));
    }
    d.needsUpdate = true;
    this.lumps.mesh.instanceMatrix.needsUpdate = true;
  }

  /** 폭심(화면 좌표, stage.origin 밖의 세계 기준). */
  center(wx: number, wy: number, h: number, out: THREE.Vector3): THREE.Vector3 {
    return simToWorld(wx, wy, out, h).add(this.stage.origin.position);
  }

  hide(): void { this.ignition.visible = this.nova.visible = this.muzzle.visible = false; }
}

