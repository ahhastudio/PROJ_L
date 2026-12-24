import { TIGER_GAIT, TORTOISE_GAIT, RUN_SCALE } from './guardian-gait';
// 합동기의 사방신: 검사 백호, 궁수 청룡, 마법사 주작, 성직자 현무. 몸은 public/assets/beasts.glb(tools/bake-beasts.py).
// 빛을 두르고 날아가며 나선의 자기 팔 자리로 모인다(박자는 src/beast-phase.ts). 앞은 -z.
import * as THREE from 'three';
import { CLASS_ORDER, type ClassId, type SpiritLevels } from '../sim/types';
import { guardianAngle, rushEye, type BeastPhase } from '../beast-phase';
import { RUSH_CORE, RUSH_HIT, guardianRush, rushFeet, rushScale } from '../team-rush';
import { dressElement, makeElement, makeGate, paintGate } from './guardian-burst';
import type { Part } from './union-fx';
import { bakedProp } from './prop-assets';
import { glowTexture } from './toon';
import { makeGuardianTrail, makeSpiritMantle } from './toon-fx';

// 공격할 때는 앞발을 내뻗고 활공한다. 개방 화면의 걸음은 별개다.
const FLIGHT_POSE: Record<ClassId, number> = { sword: .475, archer: .33, mage: .16, priest: .27 };

export type BeastKind = 'tiger' | 'dragon' | 'phoenix' | 'tortoise';
/** body 몸, accent 무늬·갈기, glow 테두리 빛, light 나선의 색, card 홀로 나올 때 뒤에 까는 만화 칸의 색, y 달리는 높이(기술 가운데 기준 m), move 꼭짓점 움직임(GLSL). */
interface BeastLook { kind: BeastKind; body: number; accent: number; glow: number; light: number; card: number; y: number; move: string; }

export const BEASTS: Record<ClassId, BeastLook> = {
  sword: {
    kind: 'tiger', body: 0xe9f1ff, accent: 0x1c2740, glow: 0xffffff, light: 0xe4f0ff, card: 0xe0352b, y: -1.9,
    move: TIGER_GAIT,
  },
  archer: {
    kind: 'dragon', body: 0x1064cf, accent: 0xb8f4ff, glow: 0x9fe4ff, light: 0x3aa0ff, card: 0xf2c531, y: 1.0,
    // 하늘을 헤엄치듯 위아래로 물결친다(옆으로도 조금): 머리는 곧고 꼬리로 갈수록 크게, 물결은 머리에서 꼬리로 흘러간다
    move: 'float w = smoothstep(-4.5, 0.5, q.z) * (0.45 + 0.11 * max(0.0, q.z + 1.0)); float ph = q.z * 0.5 - uTime * 5.5; q.y += sin(ph) * w * 1.25; q.x += sin(ph * 0.7 - 0.8) * w * 0.6;',
  },
  mage: {
    kind: 'phoenix', body: 0xff3d12, accent: 0xffd23a, glow: 0xffe08a, light: 0xff5a1e, card: 0x3b2fa0, y: 1.2,
    // 날갯짓: 내리칠 때 빠르고 올릴 때 느리다. 깃끝은 늦게 따라 휜다. 꼬리깃은 너울진다
    move: 'float ax = max(0.0, abs(q.x) - 0.67) * (1.0 - smoothstep(1.6, 2.8, q.z)); float fl = sin(uTime * 7.0 + 0.6 * sin(uTime * 7.0)); float tip = sin(uTime * 7.0 - 0.18 * ax + 0.6 * sin(uTime * 7.0)); q.y += (fl * 0.43 + 0.1) * ax + tip * 0.05 * ax * ax; float tl = max(0.0, q.z - 1.0); q.x += sin(q.z * 0.9 - uTime * 4.5) * 0.16 * tl; q.y += cos(q.z * 0.9 - uTime * 4.5) * 0.1 * tl;',
  },
  priest: {
    kind: 'tortoise', body: 0x24358f, accent: 0x2fd6bd, glow: 0x9fd0ff, light: 0x4a62e8, card: 0xf08a2c, y: -1.4,
    move: TORTOISE_GAIT,
  },
};

// Shorter plumes, a tighter coil, and a compact stride while still a spirit.
// Apply after the joint animation so the feet and tail stay attached.
const GROW: Record<BeastKind,string> = {
  tiger: 'q.z *= .74 + .26 * growth; q.y = mix(1.48,q.y,.85+.15*growth);',
  dragon: 'q.z *= .56 + .44*growth; q.x *= .83+.17*growth;',
  phoenix: 'q.x *= .59+.41*growth; q.z *= .59+.41*growth; q.y *= .8+.2*growth;',
  tortoise: 'q.y -= max(0.,q.y-2.)*.44*(1.-growth); q.z *= .76+.24*growth;',
};

// The exporter packs ten pigments per rank in the red channel.
const VERTEX = (move: string, kind: BeastKind) => `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 color;
uniform float uTime; uniform float uExpand; uniform float uLevel;
varying float vAccent; varying vec3 vN; varying vec3 vView; varying vec3 vP;
void main() {
  vec3 q = position;
  vP = position;
  float mark = floor(color.r * 50. + .5);
  vAccent = mod(mark,10.);
  float growth = (uLevel-1.)*.25;
  ${move}
  ${GROW[kind]}
  float width = vAccent == 5. ? .32 : vAccent == 4. ? .12 : 1.;
  q += normal * uExpand * width;
  float size = .39 + .61*growth;
  q = vec3(0.,${kind === 'tiger' || kind === 'tortoise' ? '1.4' : '0.'},0.)*(1.-size)+q*size;
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vN = normalMatrix * normal; vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  if (floor(mark/10.) >= uLevel) gl_Position = vec4(2.,2.,2.,1.);
  #include <logdepthbuf_vertex>
}`;
const FRAGMENT = `
#include <common>
#include <logdepthbuf_pars_fragment>
#ifdef BLESSING
uniform float uOpacity;
#endif
uniform float uFlight; uniform float uSweep; uniform float uLevel; uniform float uVivid; uniform vec3 uEye; uniform vec3 uBody; uniform vec3 uAccent; uniform vec3 uGlow; uniform float uLight; uniform float uTime; uniform float uHull;
varying float vAccent; varying vec3 vN; varying vec3 vView; varying vec3 vP;
float n3(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  #include <logdepthbuf_fragment>
  // 빛으로 풀릴 때 꼬리 쪽에서부터 알갱이로 흩어진다
  float grain = n3(vP * 7.0) * 0.55 + clamp(0.45 - vP.z * 0.06, 0.0, 0.45);
  if (grain < uLight * 1.05) discard;
  vec3 n = normalize(vN); vec3 v = normalize(vView);
  float facing = abs(dot(n, v));
  vec3 ink = vec3(.008,.005,.022);
  float pigment = floor(vAccent+.5);
  vec3 c = uBody;
  if (pigment == 1.) c = uAccent;
  if (pigment == 2.) c = ink;
  if (pigment == 3.) c = vec3(1.,.48,.039);
  if (pigment == 4.) c = uEye;
  if (pigment == 5.) c = vec3(1.,.935,.785);
  if (pigment == 6.) c = vec3(.079,.002,.016);
  if (pigment == 7.) c = vec3(.7,.028,.073);
  if (pigment == 8.) c = mix(ink,uBody,.24);
  if (pigment == 9.) c = uGlow;
  float lit = dot(n, normalize(vec3(.28,.82,.48)));
  // 기술에 깃들어 싸울 때(uVivid)는 어린 신수도 제 색이 또렷하다
  float spirit = (1.-smoothstep(1.,4.,uLevel)) * (1.-uVivid);
  vec3 ether = mix(uBody,uGlow,.32);
  float rim = pow(1. - facing, 2.4);
  c *= lit > .34 ? 1. : lit > -.12 ? .8 : .49;
  if (lit < -.12) c *= vec3(.85,.93,1.06);
  if (pigment != 2. && pigment != 6.) {
    c = mix(c,uGlow,.28*rim);
    c += uGlow*.36*smoothstep(.67,.76,rim);
    // A luminous spirit gradually takes on solid ink and local colour.
    c = mix(c,mix(c*.33,ether,.22) + ether*(.08+.86*rim),spirit);
  }
  if (pigment == 4. || pigment == 9.) c = mix(uEye,vec3(1.),.42)+uEye*.29;
  // 무늬를 남겨두고 풀려 나가는 가장자리부터 빛이 붙는다.
  float edge = (1.0 - smoothstep(0.0, 0.14, grain - uLight * 1.05)) * smoothstep(0.0, 0.18, uLight);
  c = mix(c, uGlow, min(1.0, uLight * 0.68 + edge));
  c = mix(c, vec3(1.0, 0.92, 0.69), edge * 0.68);
  c = mix(c, mix(ink,ether,.53*spirit), uHull);
  // 눈과 입은 선명하게 두고, 바깥 윤곽과 등 쪽으로만 빛을 두른다.
  if (uFlight > 0.) {
    float edgeLight = smoothstep(.2,.98,rim);
    float back = smoothstep(-1.,3.8,vP.z);
    float band = uHull > 0. ? .08+.43*back : .46*edgeLight+.24*back;
    // 발사와 합체 순간에만 머리부터 꼬리까지 빛이 훑고 지나간다.
    float crest = 1.-smoothstep(.12,1.42,abs(vP.z - mix(-7.,9.,uSweep)));
    if (pigment != 2. && pigment != 6.) {
      c += uGlow * (band + crest*(.28+.55*edgeLight)) * uFlight;
    }
  }
  gl_FragColor = vec4(c, 1.0);
  #ifdef BLESSING
    gl_FragColor.rgb += vec3(.04,.58,.49) * rim;
    gl_FragColor.a = uOpacity * (.78 + .22 * rim);
  #endif
  #include <colorspace_fragment>
}`;

/** 합동기와 같은 등껍질·걸음·성장 단계를 사용하는 축복의 환영. */
export function tortoiseSpirit() {
  const geometry = bakedProp('tortoise');
  if (!geometry) return null;
  const look = BEASTS.priest;
  const material = new THREE.ShaderMaterial({
    defines: { BLESSING: 1 }, transparent: true,
    vertexShader: VERTEX(look.move, look.kind), fragmentShader: FRAGMENT,
    uniforms: {
      uBody: { value: new THREE.Color(look.body) }, uAccent: { value: new THREE.Color(look.accent) },
      uGlow: { value: new THREE.Color(0x67ffeb) }, uEye: { value: new THREE.Color(0x19ffb4) },
      uLevel: { value: 5 }, uVivid: { value: 0 }, uOpacity: { value: 0 }, uFlight: { value: .85 }, uSweep: { value: 0 },
      uTime: { value: 0 }, uLight: { value: 0 }, uExpand: { value: 0 }, uHull: { value: 0 },
    },
  });
  const body = new THREE.Mesh(geometry, material);
  body.renderOrder = 3;
  return body;
}

/** 홀로 비출 때, 다 같이 달릴 때, 나선을 이끌 때의 몸 크기. */
const SOLO_SCALE = 1.5, FLY_SCALE = 0.62;
/** 만화 칸은 장면을 다 그린 뒤 덮어 그리고, 신수는 그 위에 그린다. */
const SPLASH_ORDER = 900;

/** 홀로 나온 신수 뒤의 만화 칸: 카메라를 보는 뾰족한 폭발 무늬가 뒤의 풍경을 가린다(가장자리로는 풍경이 보인다). */
function makeSplash(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uFit: { value: false }, uColor: { value: new THREE.Color() }, uPop: { value: 1 }, uTime: { value: 0 } },
    transparent: true, depthFunc: THREE.AlwaysDepth, depthWrite: true,
    vertexShader: `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vQ;
uniform float uPop; uniform bool uFit;
void main() {
  vQ = position.xy * 2.0;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xyz *= 1.0 + 7.0 / max(0.1, length(mv.xyz));
  mv.xy += position.xy * vec2(36.0, 24.0) * uPop;
  gl_Position = projectionMatrix * mv;
  if (uFit) {
    // 개방 때만 화면 안에 테두리를 맞추고, 아래 문장과 인장 자리를 비운다.
    float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
    vec2 span = vec2(min(.92,1.02/aspect), min(.66,.78*aspect));
    gl_Position.xy = (vec2(0.,.14) + vQ * span * uPop) * gl_Position.w;
  }
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vQ;
uniform vec3 uColor; uniform float uTime;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float r = length(vQ), a = atan(vQ.y, vQ.x) / 6.2831853 + 0.5, beat = floor(uTime * 12.0);
  // 들쭉날쭉한 뾰족 테두리
  float c = a * 26.0, cell = floor(c), f = abs(fract(c) - 0.5) * 2.0;
  float rim = 0.68 + 0.3 * (1.0 - f) * (0.45 + 0.55 * h1(cell + floor(beat / 4.0) * 7.0));
  if (r > rim) discard;
  // 가운데로 모이는 먹 쐐기
  float w = a * 84.0, wc = floor(w), from = 0.36 + 0.3 * h1(wc + beat);
  float wedge = step(abs(fract(w) - 0.5), clamp((r - from) * 1.6, 0.0, 0.42)) * step(0.35, h1(wc * 3.1 + beat));
  vec3 col = mix(uColor * 1.25 + 0.08, uColor * 0.62, smoothstep(0.1, 0.75, r));
  // 컷인의 망점을 신수 등장 컷까지 잇는다. 축소될 때는 무늬를 지운다.
  vec2 grid = vec2(vQ.x * 1.5, vQ.y) * 42.0;
  grid.x += 0.5 * mod(floor(grid.y), 2.0);
  float dots = length(fract(grid) - 0.5);
  float coverage = 1.0 - smoothstep(0.15, 0.45, fwidth(vQ.y) * 42.0);
  col *= 1.0 - 0.36 * coverage * (1.0 - smoothstep(0.15, 0.25, dots)) * smoothstep(0.2, 0.62, r);
  col = mix(col, vec3(1.0, 0.97, 0.88), (1.0 - smoothstep(0.0, 0.34, r)) * 0.8);
  col = mix(col, vec3(0.055, 0.035, 0.05), wedge);
  col = mix(col, vec3(0.055, 0.035, 0.05), step(rim - 0.022, r));
  gl_FragColor = vec4(col, 1.0);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
  }));
  m.renderOrder = SPLASH_ORDER;
  m.frustumCulled = false;
  m.visible = false;
  return m;
}

// 몸에서 중심으로 감겨 들어가는 색 띠. 열린 동안에만 꼭짓점을 갱신한다.
const SECTIONS = 20;
const EDGES = [-1, -.8, -.28, 0, .28, .8, 1];

function makeArc(color: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1, SECTIONS, EDGES.length - 1);
  (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const colors: number[] = [];
  for (const edge of EDGES) {
    const c = new THREE.Color(Math.abs(edge) === 1 ? 0x271536 : edge === 0 ? 0xffffeb : color);
    if (Math.abs(edge) < .5) c.lerp(new THREE.Color(0xffffeb), .68);
    for (let i = 0; i <= SECTIONS; i++) colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, fog: false, vertexColors: true,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

function drawArc(mesh: THREE.Mesh, x: number, y: number, z: number, p: BeastPhase): void {
  const start = THREE.MathUtils.smoothstep(p.twist, .35, 1);
  const end = THREE.MathUtils.smoothstep(p.light, 0, .69);
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i <= SECTIONS; i++) {
    const f = i / SECTIONS, u = start + (end - start) * f;
    const bend = 1.85 * u * (1 - u), slope = 1.85 * (1 - 2 * u);
    const dx = -x - slope * y, dy = -y + slope * x;
    const w = .44 * (end - start) * Math.sin(Math.PI * f) / Math.max(.01, Math.hypot(dx, dy));
    for (let row = 0; row < EDGES.length; row++) {
      const offset = EDGES[row] * w;
      pos.setXYZ(row * (SECTIONS + 1) + i, x * (1 - u) - y * bend - dy * offset,
        y * (1 - u) + x * bend + dx * offset, z * (1 - u) + 3 * bend);
    }
  }
  pos.needsUpdate = true;
}

interface Beast {
  arc?: THREE.Mesh;
  trail?: THREE.Mesh;
  mantle?: ReturnType<typeof makeSpiritMantle>;
  element?: Part;
  level: number;
  look: BeastLook; holder: THREE.Group; body: THREE.Mesh; aura: THREE.Sprite; uniforms: Record<string, THREE.IUniform>[];
}

/** 몸 전체의 움직임: y 들썩임(m), pitch·yaw·roll 기울기(라디안), drift 옆으로 일렁임(m), surge 앞뒤로 일렁임(m). 꼭짓점 움직임(move)과 박자를 맞춘다. */
function bodyMotion(kind: BeastKind, t: number, i: number): { y: number; pitch: number; yaw: number; roll: number; drift: number; surge: number } {
  const lane = Math.sin(t * 0.9 + i * 2.1), lag = Math.sin(t * 0.7 + i * 1.3);
  switch (kind) {
    case 'tiger': {
      // 척추와 어깨의 상하 운동은 접지한 발과 함께 셰이더에서 처리한다.
      return { y: 0, pitch: 0, yaw: lane * .027, roll: 0, drift: lane * .5, surge: lag * .6 };
    }
    case 'dragon': {
      // 물결을 따라 몸이 기울고, 높이가 천천히 오르내린다
      const w = t * 5.5;
      return { y: Math.sin(t * 1.6 + i) * 0.45, pitch: Math.sin(t * 1.6 + i + 1.2) * 0.06, yaw: Math.sin(w - 0.4) * 0.07, roll: Math.sin(w) * 0.12, drift: lane * 0.9, surge: lag * 0.5 };
    }
    case 'phoenix': {
      // 내리칠 때 몸이 솟고 올릴 때 가라앉는다(날갯짓과 반대), 바람을 타고 크게 기운다
      const f = t * 7 + 0.6 * Math.sin(t * 7);
      return { y: -Math.sin(f) * 0.35 + Math.sin(t * 1.1 + i) * 0.4, pitch: -Math.cos(f) * 0.05, yaw: lane * 0.06, roll: Math.sin(t * 1.3 + i) * 0.16, drift: lane * 1.1, surge: lag * 0.7 };
    }
    default: {
      // 발을 땅에 둔 채 등딱지만 기울인다.
      return { y: 0, pitch: 0, yaw: lane * .024, roll: 0, drift: lane * .4, surge: lag * .3 };
    }
  }
}

// 정면에서는 날개를 펼 공간을 두고, 옆에서는 지상과 공중 두 쌍이 각각 앞뒤로 엇갈리게 한다.
const SQUAD_LANE: Record<ClassId, readonly [number, number]> = {
  sword: [-10, -3], archer: [-5, -4], mage: [5, 3], priest: [10, 3],
};

/** 튀어나오는 길의 자세를 함께 달리는 자세에 섞을 때 쓰는 그릇. */
const RUSH_TURN = new THREE.Euler(0, 0, 0, 'YXZ'), RUSH_FACE = new THREE.Quaternion(), RUSH_AT = new THREE.Vector3();

/** 회오리가 시작될 때의 축 높이(m, 묶음 가운데에서). */
const COIL_AXIS = 2.2;

const ORIGIN = new THREE.Vector3(), STRIKE_AT = new THREE.Vector3(), STRIKE_TURN = new THREE.Quaternion(), STRIKE_LOOK = new THREE.Matrix4();
/** 들이받으러 나선 신수가 달리고 날갯짓하는 빠르기 */
const STRIKE_PACE = 1.6;

export class BeastPack {
  readonly group = new THREE.Group();
  private readonly beasts = new Map<ClassId, Beast>();
  private members: readonly ClassId[] = [];
  private open: readonly ClassId[] = [];
  private readonly splash = makeSplash();
  private gate?: Part;

  constructor(fitSplash = false) {
    this.splash.material.uniforms.uFit.value = fitSplash;
    this.group.add(this.splash);
    for (const cls of CLASS_ORDER) {
      const look = BEASTS[cls];
      const geo = bakedProp(look.kind);
      if (!geo) continue;
      const holder = new THREE.Group();
      const body = new THREE.Mesh(geo);
      const uniforms: Record<string, THREE.IUniform>[] = [];
      const mat = (expand: number, hull: number) => {
        const u = {
          uBody: { value: new THREE.Color(look.body) }, uAccent: { value: new THREE.Color(look.accent) }, uGlow: { value: new THREE.Color(look.glow) },
          uLevel: { value: 5 }, uEye: { value: new THREE.Color({ sword: 0x28daff, archer: 0xffbc20, mage: 0xffc229, priest: 0x19ffb4 }[cls]) },
          uVivid: { value: 0 }, uFlight: { value: 0 }, uSweep: { value: 1 }, uLight: { value: 0 }, uTime: { value: 0 }, uExpand: { value: expand }, uHull: { value: hull },
        };
        uniforms.push(u);
        return new THREE.ShaderMaterial({
          uniforms: u, vertexShader: VERTEX(look.move,look.kind), fragmentShader: FRAGMENT, side: hull ? THREE.BackSide : THREE.FrontSide,
          transparent: true,       // 만화 칸(SPLASH_ORDER) 위에 그려지게 투명한 것들과 함께 줄 세운다
        });
      };
      body.material = mat(0, 0);
      body.frustumCulled = false;
      const hull = new THREE.Mesh(geo, mat(0.039, 1));
      body.renderOrder = SPLASH_ORDER + 2;
      hull.renderOrder = SPLASH_ORDER + 1;
      hull.frustumCulled = false;
      body.add(hull);
      const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: look.light, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
      aura.renderOrder = SPLASH_ORDER + 3;
      holder.add(body, aura);
      this.group.add(holder);
      this.beasts.set(cls, { look, holder, body, aura, uniforms, level: 5 });
    }
  }

  /** 신수 몸을 불러왔는가(못 불러왔으면 처음부터 나선만). */
  get ready(): boolean { return this.beasts.size === CLASS_ORDER.length; }

  bodyOf(cls: ClassId) { return this.beasts.get(cls)?.body; }

  /** members: 합동기 참여자, open: 그중 신수가 열린 영웅(나머지는 빛 구슬로 함께 난다). */
  setMembers(members: readonly ClassId[], open: readonly ClassId[], levels?: SpiritLevels): void {
    this.members = members;
    this.open = open;
    for (const [cls, b] of this.beasts) {
      b.holder.visible = members.includes(cls);
      const level = levels?.[cls] ?? 5;
      if (b.holder.visible && level !== b.level) {
        b.level = level;
        for (const u of b.uniforms) u.uLevel.value = level;
      }
      if (b.arc) b.arc.visible = false;
      if (b.trail) b.trail.visible = false;
      if (b.mantle) b.mantle.visible = false;
      if (b.element) b.element.mesh.visible = false;
    }
    if (this.gate) this.gate.mesh.visible = false;
  }

  /** 몸을 감싸는 획과 잔광, 감겨 드는 띠를 미리 만들어 둔다: 나오는 순간에 만들면 화면이 멈칫한다. */
  prepare(): this {
    for (const [cls, b] of this.beasts) { this.wrap(b, cls); this.band(b).visible = false; }
    return this;
  }

  /** 중심으로 감겨 드는 띠(한 번만 만든다). */
  private band(b: Beast): THREE.Mesh {
    if (!b.arc) this.group.add(b.arc = makeArc(b.look.light));
    return b.arc;
  }

  private wrap(b: Beast, cls: ClassId): asserts b is Beast & Required<Pick<Beast, 'trail' | 'mantle'>> {
    if (b.trail) return;
    b.trail = makeGuardianTrail(b.look.light);
    b.trail.renderOrder = SPLASH_ORDER + 3;
    b.mantle = makeSpiritMantle(cls, SPLASH_ORDER + 4);
    b.trail.visible = b.mantle.visible = false;
    b.body.add(b.trail, b.mantle);
  }

  /** 몸에 붙인 획과 잔광은 성장 단계, 발사, 합체에 따라 같이 펴지고 접힌다. */
  private stream(b: Beast, cls: ClassId, flight: number, length: number, intensity: number): void {
    this.wrap(b, cls);
    const size = (.39 + .61 * (b.level - 1) / 4) * flight;
    const y = cls === 'sword' || cls === 'priest' ? 1.48 : 0;
    b.trail.visible = b.mantle.visible = size > .02;
    b.trail.position.set(0, y, -.55 * size);
    b.trail.scale.set(size*.83, size*.83, size*length);
    b.mantle.position.set(0, y, 0);
    b.mantle.scale.set(size, size, size*(.55+.45*length));
    b.mantle.material.uniforms.uEnergy.value = intensity;
  }

  /**
   * 혼자 쏘는 공격을 따르는 자세. 자리와 크기는 부르는 쪽(SpiritFusion·SoloLaunch·SoloFinish)이 정한다.
   * alive: 활공 자세에서 벗어나 달리고 날갯짓하는 빠르기(0이면 자세를 붙잡는다), melt: 빛으로 풀린 정도 0..1.
   */
  flank(time: number, amount: number, sweep = 1, energy = 1, surge = 0, alive = 0, melt = 1 - amount): void {
    this.splash.visible = false;
    this.group.visible = this.open.length > 0;
    if (!this.group.visible) return;
    for (const [cls, b] of this.beasts) {
      b.holder.visible = amount > .005 && this.open.includes(cls);
      if (!b.holder.visible) continue;
      const air = cls === 'mage' || cls === 'archer';
      // 비행 축은 흔들지 않고 광채와 잔상으로 가속을 표현한다.
      const size = (air ? .65 : .84) * amount;
      const baseline = cls === 'priest' ? .83 : air ? .97 : -.24;
      const pose = alive > 0 ? FLIGHT_POSE[cls] + time * alive : FLIGHT_POSE[cls] + (air ? .057 * Math.sin(time * 5.2) : 0);
      b.holder.position.set(0, baseline * amount, -.62 * amount);
      b.holder.rotation.set(0, 0, 0);
      b.body.visible = true;
      b.body.scale.setScalar(size);
      b.aura.visible = true;
      b.aura.position.y = air ? 0 : size * 1.4;
      b.aura.scale.setScalar(size * (5.3 + 2*surge));
      // 기술에 깃들어 달리는 동안에는 몸이 빛에 묻히지 않게 뒤광을 줄인다
      b.aura.material.opacity = (.23 + .15*energy + .24*surge) * amount * (alive > 0 ? .34 : 1);
      for (const u of b.uniforms) {
        u.uVivid.value = alive > 0 ? .8 : 0;
        u.uFlight.value = (.42 + .31*energy + .27*surge) * (alive > 0 ? (cls === 'sword' ? .3 : .55) : 1);
        u.uLight.value = .94 * melt;
        u.uSweep.value = sweep;
        u.uTime.value = pose;
      }
      this.stream(b, cls, amount, .48 + .16*surge, .48 + .36*energy + .16*surge);
      // 살아 움직이는 몸은 획을 두르지 않는다: 크게 확대하면 띠가 화면을 덮는다
      if (alive > 0) b.mantle!.visible = b.trail!.visible = false;
    }
  }

  /** 분할 칸과 전투의 첫 프레임은 같은 자세를 쓴다. */
  portrait(cls: ClassId, levels?: SpiritLevels, live?: BeastPack): void {
    this.setMembers([cls], [cls], levels);
    this.update({ solo: 0, shot: .5, grow: 1, light: 0, twist: 0 }, FLIGHT_POSE[cls], 0, 0, false);
    this.splash.visible = false;
    // 네 칸이 열리는 동안에는 전투 몸체를 숨기므로 그 프레임의 잔광과 자세도 이어받는다.
    const src = live?.beasts.get(cls), dst = this.beasts.get(cls);
    if (!src || !dst || !src.mantle?.visible) return;
    const current = src.uniforms[0];
    for (const u of dst.uniforms) {
      u.uFlight.value = current.uFlight.value;
      u.uTime.value = current.uTime.value;
      u.uSweep.value = current.uSweep.value;
    }
    dst.aura.visible = true;
    const scale = dst.body.scale.y / src.body.scale.y;
    dst.aura.position.copy(src.aura.position).multiplyScalar(scale);
    dst.aura.scale.copy(src.aura.scale).multiplyScalar(scale);
    dst.aura.material.opacity = src.aura.material.opacity;
    this.stream(dst, cls, current.uFlight.value, 1, src.mantle.material.uniforms.uEnergy.value);
  }

  /**
   * 네 신수의 회오리: 달리던 자리에서 축을 감고 한 바퀴 넘게 돌며 광선의 네 팔 자리로 조여든다. 네 마리가 같은 방향으로 돌아 서로 엇갈리지 않는다.
   * x0, y0: 달리던 자리.
   */
  private coil(b: Beast, p: BeastPhase, x0: number, y0: number, laneAngle: number, spin: number, radius: number, floor: number, air: boolean): void {
    const at = b.holder.position, k = p.light, leap = p.leap ?? 0, race = p.race ?? 0;
    if (k < 1) {
      at.x += x0 * .1 * leap;
      at.y += (air ? -.9 : 1.1) * leap;
      at.z -= 4 * leap + 3.5 * race * (1 - k);
      b.holder.rotation.x += (air ? .1 : -.12) * leap;
    }
    if (k <= 0) return;
    const h = y0 - COIL_AXIS, from = Math.atan2(h, x0), turn = Math.atan2(Math.sin(laneAngle - from), Math.cos(laneAngle - from)) + Math.PI * 2;
    const a = from + turn * k + spin, r = THREE.MathUtils.lerp(Math.hypot(x0, h), radius, 1 - (1 - k) ** 1.8);
    // 넓게 돌 때는 축을 들어 올려 아래로 돌아도 땅에 묻히지 않는다
    const lift = .75 * Math.max(0, r + 1.2 - floor) * THREE.MathUtils.smoothstep(k, 0, .3) * (1 - THREE.MathUtils.smoothstep(k, .72, 1));
    at.x = Math.cos(a) * r;
    at.y = Math.max(.9 - floor, Math.sin(a) * r + COIL_AXIS * (1 - k) + lift);
    b.holder.rotation.z = (a - Math.PI / 2) * k;
  }

  /**
   * 둘·셋의 등장: 빛에서 튀어나와 렌즈를 덮치고 스쳐 지나, 함께 달리는 제 줄로 들어선다(길은 team-rush.ts). 줄에 선 자리와 자세는 이미 정해져 있다.
   * open: 함께 나오는 신수들.
   */
  private rush(b: Beast, cls: ClassId, open: readonly ClassId[], seconds: number, floor: number, light: number): void {
    const at = guardianRush(cls, seconds, open, rushEye(seconds, open, 1.2), b.level), u = seconds;
    if (b.element) b.element.mesh.visible = at.energy > .02;
    if (at.hold > 0) {
      RUSH_FACE.setFromEuler(RUSH_TURN.set(at.pitch, at.yaw, at.roll));
      b.holder.position.lerp(RUSH_AT.set(at.x, Math.max(at.y, (cls === 'sword' || cls === 'priest' ? .05 - rushFeet(cls, b.level) : 1.6) - floor), at.z), at.hold);
      b.holder.quaternion.slerp(RUSH_FACE, at.hold);
    }
    const s = b.body.scale.x * at.size;
    b.body.scale.set(s, s, s * at.stretch);
    // 웅크렸다 뻗으며 튀어나온다. 렌즈 앞에서도 멎지 않고 조금씩 움직인다.
    const pose = FLIGHT_POSE[cls] - .4 * (1 - THREE.MathUtils.clamp(u / .42, 0, 1)) ** 2 + .1 * Math.max(0, u - .3) * at.hold;
    for (const m of b.uniforms) {
      m.uTime.value = pose;
      m.uLight.value = Math.max(m.uLight.value, .9 * at.melt);
      m.uSweep.value = THREE.MathUtils.clamp(u / .5, 0, 1);
      m.uFlight.value = Math.max(at.energy * .8, .45);
    }
    // 모여들며 빛줄기로 풀릴 때 기운도 함께 걷힌다
    if (b.element) dressElement(b.element, cls, b.level, at.energy * (1 - THREE.MathUtils.smoothstep(light, .1, .7)));
    // 얼굴이 화면을 채우는 동안 둥근 뒤광과 획이 얼굴을 덮지 않는다
    b.aura.material.opacity *= 1 - .8 * at.hold;
    if (b.mantle) b.mantle.visible &&= at.hold < .02;
    if (b.trail) b.trail.visible &&= at.hold < .02;
  }

  /** 둘·셋의 등장에 쓰는 기운과 빛을 미리 만들어 둔다: 신수가 튀어나오는 순간에 만들면 화면이 멈칫한다. */
  prepareRush(): this {
    for (const [cls, b] of this.beasts) {
      b.element = makeElement(cls);
      b.element.mesh.renderOrder = SPLASH_ORDER;
      b.element.mesh.visible = false;
      b.body.add(b.element.mesh);
    }
    this.gate = makeGate();
    this.gate.mesh.renderOrder = SPLASH_ORDER - 1;
    this.gate.mesh.visible = false;
    this.group.add(this.gate.mesh);
    return this.prepare();
  }

  /** 신수들이 뚫고 나오는 빛. */
  private openGate(seconds: number, open: readonly ClassId[]): void {
    const k = seconds / (RUSH_HIT * 2);
    if (!this.gate || !open.length) return;
    this.gate.mesh.visible = k >= 0 && k < 1;
    if (!this.gate.mesh.visible) return;
    const { mesh, u } = this.gate;
    mesh.position.set(RUSH_CORE.x, RUSH_CORE.y + 1.2, RUSH_CORE.z);
    mesh.scale.setScalar(10.5 + .9 * Math.max(...open.map((c) => this.beasts.get(c)?.level ?? 5)));
    paintGate(this.gate, open);
    u.uK.value = k;
  }

  /** 그 직업의 신수(열리지 않았으면 그 빛)가 지금 있는 자리(묶음 기준). */
  at(cls: ClassId): THREE.Vector3 | undefined { return this.beasts.get(cls)?.holder.position; }

  /**
   * update로 놓은 신수 하나를 무리에서 떼어 at(묶음 기준)으로 보내고 dir을 보게 한다. k: 떨어져 나간 정도 0..1, grow: 다 나갔을 때 몸이 커지는 배율, age: 나선 뒤 흐른 초.
   * 크게 보이는 몸이 뒤광과 빛띠에 묻히지 않게 걷고, 굳은 활공 자세 대신 달리고 날갯짓한다.
   */
  strike(cls: ClassId, at: THREE.Vector3, dir: THREE.Vector3, k: number, grow: number, age: number): void {
    const b = this.beasts.get(cls);
    if (!b) return;
    for (const u of b.uniforms) u.uVivid.value = .8 * k;
    if (k <= 0) return;
    const size = b.body.scale.x * (1 + (grow - 1) * k);
    b.body.scale.setScalar(size);
    // 땅의 신수는 발밑이 원점이다: 몸통이 at에 오게 내린다
    const ground = cls === 'sword' || cls === 'priest';
    STRIKE_AT.copy(at); if (ground) STRIKE_AT.y -= 1.5 * size;
    b.holder.position.lerp(STRIKE_AT, k);
    b.holder.quaternion.slerp(STRIKE_TURN.setFromRotationMatrix(STRIKE_LOOK.lookAt(ORIGIN, dir, THREE.Object3D.DEFAULT_UP)), k);
    b.aura.position.y = ground ? 1.55 * size : 0;
    b.aura.material.opacity *= 1 - .82 * k;
    if (k > .25) { if (b.trail) b.trail.visible = false; if (b.mantle) b.mantle.visible = false; }
    for (const u of b.uniforms) { u.uFlight.value *= 1 - .6 * k; u.uTime.value = FLIGHT_POSE[cls] + age * STRIKE_PACE; }
  }

  /** spin: 나선이 지금 돈 각도, radius: 나선 반지름(m), flies: 꼬인 뒤에도 나선을 이끌고 난다. floor: 네 명일 때 묶음 가운데에서 땅까지(m). */
  update(p: BeastPhase, time: number, spin: number, radius: number, flies: boolean, bodyHeight?: number, floor = 0): void {
    this.group.visible = p.light < 1 || p.twist < 1 || flies;
    this.splash.visible = p.solo >= 0;
    if (!this.group.visible) return;
    const open = this.members.filter((c) => this.open.includes(c)), star = open[p.solo];
    const n = this.members.length, orbit = bodyHeight !== undefined, seconds = p.rush;
    // 카메라가 오른쪽 뒤로 돌아선다: 땅을 달리는 신수를 가까운 오른쪽에, 나는 신수를 그 위 건너편에 두면 서로 가리지 않는다.
    const rank = (c: ClassId): number => (c === 'archer' || c === 'mage' ? 0 : 10) + this.members.indexOf(c);
    const lanes = seconds === undefined ? this.members : [...this.members].sort((a, b) => rank(a) - rank(b));
    const rushing = seconds !== undefined;
    if (seconds !== undefined) this.openGate(seconds, open);
    this.members.forEach((cls, i) => {
      const b = this.beasts.get(cls);
      if (!b) return;
      const mine = this.open.includes(cls);
      // 홀로 튀어나올 때는 크게 한 번 내딛고(날개를 치고) 그 힘으로 비행 자세에 들어간다.
      const pose = flies ? FLIGHT_POSE[cls] - (cls === star ? .42 * (1 - p.shot) ** 2.2 : 0) : time;
      const m = bodyMotion(b.look.kind, pose, flies ? 0 : i);
      const young = b.level < 5;
      const hop = m.y + (young ? .16*Math.sin(pose*4+i) : 0);
      // 합체 후에도 신수는 사라지지 않는다. 다리는 고정하고 빛과 꼬리깃만 뒤로 흐른다.
      const flight = mine && flies ? (star ? p.grow : orbit ? 1 : THREE.MathUtils.smoothstep(p.dash ?? 1, 0, .76)) : 0;
      const ground = cls === 'sword' || cls === 'priest';
      const sweep = star ? p.shot : p.light > 0 ? p.light : p.dash ?? p.grow;
      if (b.arc) b.arc.visible = false;
      if (b.trail) b.trail.visible = false;
      if (b.mantle) b.mantle.visible = false;
      if (b.element) b.element.mesh.visible = false;
      for (const u of b.uniforms) {
        u.uLight.value = flies ? 0 : p.light;
        u.uFlight.value = flight;
        u.uSweep.value = sweep;
        u.uTime.value = pose + (!ground && flies ? flight * .038 * Math.sin(time * 6 + i) : 0);
      }
      b.holder.visible = star === undefined || cls === star;
      b.holder.rotation.set(m.pitch, m.yaw, m.roll);
      if (flight > 0 && b.holder.visible) {
        const surge = Math.sin(Math.PI * sweep);
        this.stream(b, cls, flight, 1 - .58*p.twist, .71 + .25*surge - .24*p.twist);
      }
      if (cls === star) {
        // 홀로: 뒤에서 덮쳐들어 화면 가운데를 천천히 앞지른다
        const s = SOLO_SCALE * p.grow * (1 + 0.25 * Math.max(0, 1 - p.shot * 5));
        b.holder.position.set(0, b.look.y * 0.8 + hop, (1 - p.grow) * 9 + 1 - 2.6 * (1 - (1 - p.shot) ** 2));
        b.body.visible = mine;
        b.body.scale.setScalar(s);
        b.aura.visible = young || flies;
        if (b.aura.visible) {
          b.aura.position.y = cls === 'sword' || cls === 'priest' ? 1.95 : 0;
          b.aura.scale.setScalar((5+b.level)*p.grow);
          b.aura.material.opacity = .65+.06*Math.cos(time*5);
        }
        this.splash.position.set(0, b.look.y * 0.8 + 1.6, 0);
        const u = this.splash.material.uniforms;
        u.uColor.value.setHex(b.look.card);
        u.uPop.value = 0.75 + 0.25 * p.grow + 0.06 * p.shot;
        u.uTime.value = time;
        return;
      }
      // 속성별 빛줄기가 합체하는 나선의 자리로 모인다.
      // 둘·셋은 바싹 붙어 달린다: 뒤로 돌아선 카메라에 모두 크게 담긴다.
      const gap = rushing ? (n > 2 ? 5 : 5.6) : n > 2 ? 6.8 : 6;
      const lift = b.look.kind === 'phoenix' ? (rushing ? 4.2 : 6.6) : b.look.kind === 'dragon' ? (rushing ? 3.7 : 5.2) : 0;
      // 측면에서 주작의 날개가 청룡의 얼굴을 덮지 않게 위아래로 갈라진다.
      const pair = n < 4 && open.includes('mage') && open.includes('archer');
      const spread = pair ? (cls === 'archer' ? -1 : cls === 'mage' ? 1 : 0) : 0;
      const lane = n === 4 ? SQUAD_LANE[cls] : undefined;
      const dash = lane ? p.dash ?? 1 : 1;
      const bound = Math.sin(Math.PI * dash);
      const air = b.look.kind === 'dragon' || b.look.kind === 'phoenix';
      const leapY = air ? -.82 * bound : .86 * bound + flight * 1.4;
      const side = (lane ? lane[0] * (1 - .19 * bound) : (lanes.indexOf(cls) - (n - 1) / 2) * gap) + m.drift;
      // 측면에서 가까운 신수를 앞세워 사선으로 돌아설 때도 서로 가리지 않는다.
      const stagger = pair && cls === 'sword' ? 4.5 : 0;
      const depth = lane ? lane[1] : (rushing ? -3.5 : -1.5) - (i - (n - 1) / 2) * (rushing ? 3.6 : n === 2 ? 6 : 4.8) + stagger;
      // 고유 합동기는 빛줄기가 몸체를 둘러싸고 돈다. 아래로 돌 때도 지면 위에 남도록 궤도를 올린다.
      const laneAngle = guardianAngle(i, n);
      const a = spin + laneAngle;
      const rise = orbit ? Math.max(0, radius + 1.55 - bodyHeight) : 0;
      const k = p.light, leap = orbit ? Math.sin(Math.PI * k) : 0;
      b.holder.position.set(
        side * (1 - k) + Math.cos(a) * radius * k * (orbit ? 1 + .47 * p.twist : 1),
        ((mine ? b.look.y + lift + spread : 0) + hop + leapY) * (1 - k) + (Math.sin(a) * radius + rise) * k + leap,
        (1 - p.grow) * 6 + (depth + m.surge + 4 * (1 - dash) - 1.25 * bound) * (1 - k) + (orbit ? 1.55 : flies ? -1.2 : 0) * p.twist - 1.65 * leap,
      );
      // 합체 시 빛줄기의 진행축과 나선의 축을 맞춘다.
      const pitch = air ? -.11 * bound : .09 * Math.sin(2 * Math.PI * dash) * bound;
      b.holder.rotation.set((m.pitch + pitch) * (1 - k), m.yaw * (1 - k),
        (m.roll + (air ? .2 * bound * Math.sign(side) : 0)) * (1 - k));
      if (flies) {
        // 처음부터 회전각을 더하면 합쳐지는 첫 프레임에 몸이 뒤집힌다.
        b.holder.rotation.z += (a - Math.PI / 2) * k;
      }
      if (lane && flies) this.coil(b, p, side, (mine ? b.look.y + lift + spread : 0) + hop + leapY, laneAngle, spin, radius, floor, air);
      const s = p.grow * (rushing ? rushScale(b.level) : RUN_SCALE);
      // 둘·셋은 다 꼬일 때까지 큰 몸을 지킨다
      if (flies) b.body.scale.setScalar(s + ((orbit ? .5 : FLY_SCALE) - s) * (rushing ? p.twist : k));
      else b.body.scale.set(s * (1 - 0.75 * k), s * (1 - 0.75 * k), s * (1 + 0.3 * k));
      b.body.visible = mine;
      b.aura.visible = flight > 0 || p.twist < 1;
      b.aura.position.y = ground && mine ? 1.55*b.body.scale.y : 0;
      b.aura.scale.setScalar(mine ? (5+b.level)*b.body.scale.y : p.grow*(2.2 + 1.5*k)*(1-p.twist));
      b.aura.material.opacity = mine ? flight*(.51+.055*Math.sin(time*12+i)) : .6*(1-p.twist);
      if (orbit && k > 0 && p.twist < 1) {
        const { x, y, z } = b.holder.position, arc = this.band(b);
        arc.visible = true;
        drawArc(arc, x, y + b.aura.position.y, z, p);
      }
      if (rushing && mine && k < 1) this.rush(b, cls, open, seconds, floor, k);
    });
  }
}
